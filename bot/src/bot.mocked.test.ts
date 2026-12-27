import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import type { ServerWebSocket } from "bun";
import { Client, DefaultRestOptions, Events } from "discord.js";
import * as cleanup from "./utils/cleanup";
import { guildRegistry } from "./utils/registry";
import { store } from "./utils/store";

// Real bot.ts and discord.js, connected to a loopback Discord.
const HOUR = 60 * 60 * 1000;
const HEALTHY = "200000000000000001";
const LATE = "200000000000000002";
const ABANDONED = "200000000000000003";

const requests: string[] = [];
const posted: unknown[] = [];
let gateway: ServerWebSocket<unknown>;
let sequence = 0;
const dispatch = (t: string, d: object) =>
	gateway.send(JSON.stringify({ op: 0, s: ++sequence, t, d }));
const sendGuild = (id: string) =>
	dispatch("GUILD_CREATE", {
		id,
		name: `Server ${id}`,
		unavailable: false,
		preferred_locale: "en-US",
		roles: [],
		emojis: [],
		members: [],
		channels: [{ id: `${id}9`, type: 0, name: "memes", permission_overwrites: [] }],
	});
const sendMessage = (guildId: string, content: string) =>
	dispatch("MESSAGE_CREATE", {
		id: `30000000000000000${sequence}`,
		type: 0,
		guild_id: guildId,
		channel_id: `${guildId}9`,
		content,
		timestamp: new Date().toISOString(),
		author: { id: "400000000000000001", username: "author", discriminator: "0", avatar: null },
		attachments: [],
		embeds: [],
		mentions: [],
		mention_roles: [],
	});

const discord = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request, server) {
		if (server.upgrade(request)) return;
		const { pathname } = new URL(request.url);
		requests.push(`${request.method} ${pathname}`);
		if (request.method === "POST") {
			posted.push(await request.json());
			return Response.json({ id: "500000000000000001", channel_id: pathname.split("/")[4] });
		}
		if (!pathname.endsWith("/gateway/bot")) return Response.json([]);
		return Response.json({
			url: `ws://127.0.0.1:${server.port}`,
			shards: 1,
			session_start_limit: { total: 1, remaining: 1, reset_after: 1, max_concurrency: 1 },
		});
	},
	websocket: {
		open(socket) {
			gateway = socket;
			socket.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 45_000 } }));
		},
		message(_socket, raw) {
			if (JSON.parse(String(raw)).op !== 2) return;
			dispatch("READY", {
				v: 10,
				user: { id: "100000000000000001", username: "bot", discriminator: "0", bot: true },
				guilds: [HEALTHY, LATE, ABANDONED].map((id) => ({ id, unavailable: true })),
				session_id: "session",
				resume_gateway_url: `ws://127.0.0.1:${discord.port}`,
				application: { id: "100000000000000001", flags: 0 },
			});
			sendGuild(HEALTHY);
			sendMessage(HEALTHY, "sent while connecting");
		},
	},
});
(DefaultRestOptions as { api: string }).api = `http://127.0.0.1:${discord.port}/api`;

const received = new Map<string, string[]>();
function connectOverlay(guildId: string) {
	const texts: string[] = [];
	received.set(guildId, texts);
	store.addClient(guildId, {
		send: (raw: string) => {
			const event = JSON.parse(raw);
			if (event.type === "TEXT") texts.push(event.text);
		},
		close: () => {},
	} as never);
	store.joinGuild(guildId, guildId);
}
async function until(condition: () => boolean) {
	while (!condition()) await Bun.sleep(5);
}

const scheduleCleanup = spyOn(cleanup, "startGuildCleanupScheduler");
const { destroyDiscordClient, discordLoginGuilds, startBot } = await import("./bot");
let client: Client<true>;
let readyAfter: number;
let runDelayedCleanupStart: () => void;

beforeAll(async () => {
	// Every server is old enough, with one known installation, to be cleaned up when nobody is connected.
	const clock = spyOn(Date, "now").mockReturnValue(Date.now() - 49 * HOUR);
	for (const id of [HEALTHY, LATE, ABANDONED]) {
		guildRegistry.register(id, null);
		guildRegistry.recordClientActivity(id, "only");
	}
	clock.mockRestore();
	connectOverlay(HEALTHY);

	const timers = spyOn(globalThis, "setTimeout");
	const login = spyOn(Client.prototype, "login");
	const startedAt = performance.now();
	await startBot();
	client = login.mock.contexts[0] as Client<true>;
	if (!client.isReady()) await new Promise((resolve) => client.once(Events.ClientReady, resolve));
	readyAfter = performance.now() - startedAt;
	const cleanupTimer = timers.mock.calls.find(([, delay]) => delay === 60_000);
	runDelayedCleanupStart = cleanupTimer?.[0] as () => void;
	timers.mockRestore();
	login.mockRestore();
});
afterAll(async () => {
	await destroyDiscordClient();
	await discord.stop(true);
});

test("one silent server delays the others by two seconds, not fifteen", async () => {
	await until(() => received.get(HEALTHY)?.length === 1);
	expect(readyAfter).toBeGreaterThan(1_900);
	expect(readyAfter).toBeLessThan(4_000);
	expect(received.get(HEALTHY)).toEqual(["sent while connecting"]);
});

test("being ready before a server arrives leaves its registration and channels alone", async () => {
	const token = guildRegistry.getConfig(LATE)?.token;
	expect(token).toBeString();
	await Bun.sleep(50);
	expect(guildRegistry.getConfig(LATE)?.token).toBe(token as string);
	expect(guildRegistry.getConfig(ABANDONED)).toBeDefined();
	expect(scheduleCleanup).not.toHaveBeenCalled();
	expect(new Set(requests)).toEqual(new Set(["GET /api/v10/gateway/bot"]));

	// Sign-in saves the servers it can name: it must wait for the late one or for the same 15 s.
	expect(discordLoginGuilds.name(LATE)).toBeUndefined();
	expect(discordLoginGuilds.isReady()).toBe(false);

	// The overlay comes back, then the server: the delayed first cleanup spares it.
	connectOverlay(LATE);
	sendGuild(LATE);
	sendMessage(LATE, "sent after the late arrival");
	await until(() => received.get(LATE)?.length === 1);
	expect(discordLoginGuilds.name(LATE)).toBe(`Server ${LATE}`);
	expect(discordLoginGuilds.isReady()).toBe(false);
	runDelayedCleanupStart();
	expect(scheduleCleanup).toHaveBeenCalledTimes(1);
	while (guildRegistry.getConfig(ABANDONED)) {
		await cleanup.runGuildCleanup(client);
		await Bun.sleep(5);
	}
	expect(guildRegistry.getConfig(LATE)?.token).toBe(token as string);
	expect(requests.filter((request) => request.includes(LATE))).toEqual([]);

	sendGuild(ABANDONED);
	await until(discordLoginGuilds.isReady);
});

test("only a server that adds the bot is welcomed, not those already there at login", async () => {
	expect(posted).toEqual([]);
	const added = "200000000000000004";
	sendGuild(added);
	await until(() => posted.length === 1);
	expect(requests[requests.length - 1]).toBe(`POST /api/v10/channels/${added}9/messages`);
	expect(JSON.stringify(posted[0])).toContain("memeover:setup");
});
