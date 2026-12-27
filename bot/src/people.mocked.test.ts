import { afterAll, afterEach, beforeAll, expect, mock, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DirectMeme, Person } from "@memeover/shared";
import { Redacted } from "effect";
import pino from "pino";
import { connect, startServer, type TestClient } from "./test-utils/ws-harness";

mock.module("./utils/config", () => ({
	config: {
		discordToken: Redacted.make("x"),
		discordClientId: "123456789012345678",
		wsPort: 0,
		publicWsUrl: "wss://test.example/ws",
		logtailToken: undefined,
		metricsToken: undefined,
	},
}));
mock.module("./utils/logger", () => ({ logger: pino({ level: "silent" }) }));
const { BotRuntime } = await import("./runtime");
const { guildRegistry } = await import("./utils/registry");
const { createServer, forgetDiscordSession, identifyConnection, sendToPerson } = await import(
	"./server"
);
const { createDiscordLoginBroker, DISCORD_LOGIN_BASE_PATH } = await import(
	"./discord-login/broker"
);
const { openSessionStore } = await import("./discord-login/session-store");

const guildId = "223456789012345678";
const otherGuild = "323456789012345678";
const IMAGE = "https://media.tenor.com/meme.gif";
let token: string;
let server: ReturnType<typeof startServer>;
let sessions: ReturnType<typeof openSessionStore>;
let broker: ReturnType<typeof createDiscordLoginBroker>;
let paused = false;
let lookups = 0;
let now = Date.now();
const members = new Map<string, Person>();
const clients: TestClient[] = [];
const dir = mkdtempSync(join(tmpdir(), "memeover-people-"));

beforeAll(() => {
	token = guildRegistry.register(guildId, null);
	sessions = openSessionStore(join(dir, "sessions.db"));
	broker = createDiscordLoginBroker({
		provider: {
			authorize: () => "",
			identity: () => Promise.reject(new Error("unused")),
			member: async (guild, id) => {
				lookups++;
				return guild === guildId ? members.get(id) : undefined;
			},
		},
		sessions,
		publicWsUrl: "wss://test.example/ws",
		isReady: () => true,
		guildName: (id) => (id === guildId || id === otherGuild ? "Guild" : undefined),
		connectionToken: (id) => guildRegistry.getConfig(id)?.token,
		people: {
			identify: identifyConnection,
			forget: forgetDiscordSession,
			send: sendToPerson,
			isPaused: () => paused,
		},
		reportFailure() {},
		now: () => now,
	});
	server = startServer(() => createServer(BotRuntime, broker));
});
afterEach(async () => {
	for (const client of clients) client.close();
	await Promise.all(clients.map((client) => client.closed));
	clients.length = 0;
	members.clear();
	paused = false;
	lookups = 0;
	// The next test starts with empty rate limits and forgotten members.
	now += 60 * 60 * 1000;
	broker.purge();
});
afterAll(async () => {
	await server.stop();
	broker.close();
	await BotRuntime.dispose();
	guildRegistry.unregister(guildId);
	rmSync(dir, { recursive: true, force: true });
});

function signIn(id: string, name: string): string {
	members.set(id, { id, name, avatar_url: `https://cdn.discordapp.com/avatars/${id}/a.webp` });
	const session = createHash("sha256").update(`${id}${now}`).digest("hex");
	sessions.insert(
		createHash("sha256").update(session).digest("hex"),
		{
			account: { id, name },
			guilds: [
				{ id: guildId, canManage: false },
				{ id: otherGuild, canManage: false },
			],
		},
		now,
	);
	return session;
}
async function overlay(clientId?: string) {
	const client = await connect(server.wsUrl);
	clients.push(client);
	client.send({ type: "JOIN", guild_id: guildId, token, client_id: clientId });
	const ack = await client.next((message) => message.type === "JOIN_ACK");
	expect(ack.features).toContain("people");
	return { ...client, connectionId: String(ack.connection_id) };
}
function call(session: string, route: string, body: object, method = "POST") {
	return fetch(`${server.baseUrl}${DISCORD_LOGIN_BASE_PATH}${route}`, {
		method,
		headers: { authorization: `Bearer ${session}`, "content-type": "application/json" },
		body: method === "POST" ? JSON.stringify(body) : undefined,
	});
}
const identify = (session: string, connectionId: string, guild = guildId) =>
	call(session, `/guilds/${guild}/presence`, { connectionId });
const send = (session: string, meme: DirectMeme | object) =>
	call(session, `/guilds/${guildId}/send`, meme);
const people = (client: TestClient, names: string[]) =>
	client.next(
		(message) =>
			message.type === "PEOPLE_UPDATE" &&
			JSON.stringify((message.people as Person[]).map(({ name }) => name)) ===
				JSON.stringify(names),
		3000,
	);
/** Media and text a client has received so far, after letting pending messages arrive. */
async function received(client: TestClient) {
	await Bun.sleep(50);
	return client
		.next((message) => message.type === "MEDIA" || message.type === "TEXT", 1)
		.catch(() => null);
}
async function signedIn(id: string, name: string, install?: string) {
	const session = signIn(id, name);
	const client = await overlay(install);
	expect((await identify(session, client.connectionId)).status).toBe(200);
	return { session, client };
}

test("signed-in people see each other live, and signing out removes the name", async () => {
	const guest = await overlay();
	const ana = await signedIn("100", "Ana");
	expect(await people(ana.client, ["Ana"])).toMatchObject({ guests: 1 });
	const bo = await signedIn("200", "Bo");
	expect(await people(ana.client, ["Ana", "Bo"])).toMatchObject({
		guild_id: guildId,
		guests: 1,
		people: [{ id: "100" }, { id: "200", avatar_url: expect.stringContaining("/avatars/200/") }],
	});

	expect((await call(bo.session, "/session", {}, "DELETE")).status).toBe(204);
	expect(await people(ana.client, ["Ana"])).toMatchObject({ guests: 2 });
	// The overlay itself stays connected, without the list.
	expect(bo.client.socket.readyState).toBe(WebSocket.OPEN);
	await expect(guest.next((m) => m.type === "PEOPLE_UPDATE", 1)).rejects.toThrow();
});

test("a meme reaches its recipient alone, signed by the sender", async () => {
	const ana = await signedIn("100", "Ana");
	const bo = await signedIn("200", "Bo", "bo-install");
	const boSource = await overlay("bo-install");
	const guest = await overlay();
	const forged = { author_id: "999", author_username: "Someone else", anonymous: true };
	const response = await send(ana.session, {
		type: "MEDIA",
		recipient: "200",
		media_url: IMAGE,
		media_type: "gif",
		text: "  look  ",
		...forged,
	});
	expect(response.status).toBe(204);
	for (const client of [bo.client, boSource]) {
		const event = await client.next((message) => message.type === "MEDIA");
		expect(event).toMatchObject({
			author_id: "100",
			author_username: "Ana",
			media_url: IMAGE,
			text: "look",
			direct: true,
		});
		expect(event).not.toHaveProperty("anonymous");
	}
	expect(await received(ana.client)).toBeNull();
	expect(await received(guest)).toBeNull();

	expect((await send(ana.session, { type: "TEXT", recipient: "200", text: "hi" })).status).toBe(
		204,
	);
	expect(await bo.client.next((m) => m.type === "TEXT")).toMatchObject({
		text: "hi",
		direct: true,
	});
});

test("refuses other hosts, empty texts, absent people, pauses and bursts", async () => {
	const ana = await signedIn("100", "Ana");
	await signedIn("200", "Bo");
	const meme = { type: "MEDIA", recipient: "200", media_url: IMAGE, media_type: "gif" };
	const refused = async (body: object, status: number, error: string) => {
		const response = await send(ana.session, body);
		expect([response.status, await response.json()]).toEqual([status, { error }]);
	};
	await refused({ ...meme, media_url: "https://evil.example/a.gif" }, 422, "media_unavailable");
	await refused({ ...meme, media_type: "script" }, 400, "invalid_request");
	await refused({ type: "TEXT", recipient: "200", text: " " }, 400, "invalid_request");
	paused = true;
	await refused(meme, 409, "paused");
	paused = false;
	await refused({ ...meme, recipient: "300" }, 404, "recipient_offline");
	for (let i = 0; i < 9; i++) expect((await send(ana.session, meme)).status).toBe(204);
	await refused(meme, 429, "rate_limited");
	now += 10_000;
	expect((await send(ana.session, meme)).status).toBe(204);
});

test("a name needs a valid session, membership and the socket's own secret", async () => {
	const session = signIn("100", "Ana");
	const client = await overlay();
	expect((await identify("0".repeat(64), client.connectionId)).status).toBe(401);
	expect((await identify(session, crypto.randomUUID())).status).toBe(409);
	expect((await identify(session, client.connectionId, otherGuild)).status).toBe(403);
	expect((await identify(session, client.connectionId)).status).toBe(200);
	expect(await people(client, ["Ana"])).toBeDefined();
});

test("someone who left the Discord server loses the name and the sends", async () => {
	const ana = await signedIn("100", "Ana");
	const bo = await signedIn("200", "Bo");
	await people(bo.client, ["Ana", "Bo"]);
	const before = lookups;
	const meme = { type: "TEXT", recipient: "200", text: "hi" };
	expect((await send(ana.session, meme)).status).toBe(204);
	expect(lookups).toBe(before);
	members.delete("100");
	now += 11 * 60 * 1000;
	expect((await send(ana.session, meme)).status).toBe(403);
	expect(await people(bo.client, ["Bo"])).toMatchObject({ guests: 1 });
});
