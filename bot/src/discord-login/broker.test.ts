import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Redacted } from "effect";
import { createServer } from "../server";
import { createDiscordLoginBroker, DISCORD_LOGIN_BASE_PATH } from "./broker";
import { loadDiscordLoginConfig } from "./config";
import { createDiscordLoginProvider } from "./discord";
import { openSessionStore, SESSION_IDLE_MS } from "./session-store";

const ORIGIN = "https://bot.example.invalid";
const CALLBACK = `${ORIGIN}${DISCORD_LOGIN_BASE_PATH}/callback`;
const WS_URL = "wss://bot.example.invalid/ws";
const ACCOUNT_ID = "100";
const READY_GUILD = "101";
const UNCONFIGURED_GUILD = "102";
const FOREIGN_GUILD = "103";
const ACCOUNT = { id: ACCOUNT_ID, name: "Simulated account" };
const DISCORD_CODE = "simulated-discord-oauth-code";
const DISCORD_ACCESS_TOKEN = "simulated-discord-access-token";
const DISCORD_REFRESH_TOKEN = "simulated-discord-refresh-token";
const GUILD_TOKEN = "simulated-overlay-token";
const CLIENT_SECRET = "simulated-oauth-client-secret";
const BOT_TOKEN = "simulated-discord-bot-token";
const oauth = {
	clientId: "1000",
	clientSecret: Redacted.make(CLIENT_SECRET),
	botToken: Redacted.make(BOT_TOKEN),
	redirectUri: CALLBACK,
};

type Server = ReturnType<typeof createServer>;
const cleanups: (() => void)[] = [];

afterEach(() => {
	for (const cleanup of cleanups.splice(0).reverse()) cleanup();
});

function send(server: Server, route: string, init?: RequestInit): Promise<Response> {
	return server.handle(new Request(`${ORIGIN}${DISCORD_LOGIN_BASE_PATH}${route}`, init));
}

function post(body: object): RequestInit {
	return {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	};
}

function bearer(token: string): HeadersInit {
	return { authorization: `Bearer ${token}` };
}

function fixture() {
	const dir = mkdtempSync(join(tmpdir(), "memeover-discord-login-"));
	const dbPath = join(dir, "sessions.db");
	cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
	const guilds = new Map([
		[READY_GUILD, "Ready guild"],
		[UNCONFIGURED_GUILD, "Unconfigured guild"],
	]);
	const connections = new Map([[READY_GUILD, GUILD_TOKEN]]);
	const events: string[] = [];
	const time = { now: 1_800_000_000_000 };
	let membership: () => Response | Promise<Response> = () => Response.json({ user: ACCOUNT });
	let calls = 0;
	let membershipCalls = 0;

	function boot() {
		const broker = createDiscordLoginBroker({
			provider: createDiscordLoginProvider(oauth, async (url, init) => {
				const path = new URL(url).pathname;
				const auth = new Headers(init.headers).get("authorization");
				expect(new URL(url).origin).toBe("https://discord.com");
				expect(init.redirect).toBe("error");
				switch (path) {
					case "/api/v10/oauth2/token": {
						calls++;
						expect(init.method).toBe("POST");
						expect(init.body).toBeInstanceOf(URLSearchParams);
						const form = init.body as URLSearchParams;
						expect(form.get("code")).toBe(DISCORD_CODE);
						expect(form.get("client_id")).toBe(oauth.clientId);
						expect(form.get("client_secret")).toBe(CLIENT_SECRET);
						expect(form.get("redirect_uri")).toBe(CALLBACK);
						return Response.json({
							access_token: DISCORD_ACCESS_TOKEN,
							refresh_token: DISCORD_REFRESH_TOKEN,
						});
					}
					case "/api/v10/users/@me":
						expect(auth).toBe(`Bearer ${DISCORD_ACCESS_TOKEN}`);
						return Response.json({
							id: ACCOUNT_ID,
							username: "simulated",
							global_name: ACCOUNT.name,
						});
					case "/api/v10/users/@me/guilds":
						expect(auth).toBe(`Bearer ${DISCORD_ACCESS_TOKEN}`);
						return Response.json([
							{ id: READY_GUILD, permissions: "0" },
							{ id: UNCONFIGURED_GUILD, permissions: "32" },
							{ id: FOREIGN_GUILD, permissions: "8" },
						]);
					case `/api/v10/guilds/${READY_GUILD}/members/${ACCOUNT_ID}`:
					case `/api/v10/guilds/${UNCONFIGURED_GUILD}/members/${ACCOUNT_ID}`:
						expect(auth).toBe(`Bot ${BOT_TOKEN}`);
						membershipCalls++;
						return membership();
					default:
						throw new Error("Unexpected simulated Discord request");
				}
			}),
			sessions: openSessionStore(dbPath),
			publicWsUrl: WS_URL,
			isReady: () => true,
			guildName: (id) => guilds.get(id),
			connectionToken: (id) => connections.get(id),
			people: { identify: () => true, forget() {}, send: () => true, isPaused: () => false },
			reportFailure: (event, refusal) => events.push(JSON.stringify({ event, ...refusal })),
			now: () => time.now,
		});
		let closed = false;
		const close = () => {
			if (closed) return;
			closed = true;
			broker.close();
		};
		cleanups.push(close);
		return { server: createServer(undefined, broker), broker, close };
	}
	return {
		boot,
		events,
		time,
		dbPath,
		guilds,
		connections,
		calls: () => calls,
		membershipCalls: () => membershipCalls,
		setMembership: (response: typeof membership) => {
			membership = response;
		},
	};
}

async function expectError(response: Response, status: number, error: string) {
	expect(response.status).toBe(status);
	expect(response.headers.get("cache-control")).toBe("no-store");
	expect(await response.json()).toEqual({ error });
}

async function begin(server: Server, port = 49152) {
	const verifier = randomBytes(32).toString("hex");
	const challenge = createHash("sha256").update(verifier).digest("hex");
	const response = await send(server, "/start", post({ port, challenge }));
	expect(response.status).toBe(200);
	const { authorizationUrl } = await response.json();
	const url = new URL(authorizationUrl);
	expect(url.origin).toBe("https://discord.com");
	expect(url.pathname).toBe("/oauth2/authorize");
	expect(url.searchParams.get("scope")).toBe("identify guilds");
	expect(url.searchParams.get("redirect_uri")).toBe(CALLBACK);
	const state = url.searchParams.get("state");
	expect(state).toMatch(/^[a-f0-9]{64}$/);
	return { verifier, state };
}

async function returnCode(server: Server, state: string | null, denied = false) {
	const query = new URLSearchParams({ state: state ?? "" });
	query.set(denied ? "error" : "code", denied ? "access_denied" : DISCORD_CODE);
	const response = await send(server, `/callback?${query}`);
	expect(response.status).toBe(303);
	expect(response.headers.get("referrer-policy")).toBe("no-referrer");
	expect(response.headers.get("cache-control")).toBe("no-store");
	const url = new URL(response.headers.get("location") ?? "");
	expect(url.origin).toBe("http://127.0.0.1:49152");
	expect(url.pathname).toBe("/discord-login/callback");
	expect([...url.searchParams.keys()]).toEqual(["code"]);
	expect(url.href).not.toContain(DISCORD_CODE);
	const code = url.searchParams.get("code");
	expect(code).toMatch(/^[a-f0-9]{64}$/);
	return code;
}

async function login(server: Server) {
	const { verifier, state } = await begin(server);
	const code = await returnCode(server, state);
	const response = await send(server, "/exchange", post({ code, verifier }));
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toBe("no-store");
	const { account, token } = await response.json();
	expect(account).toEqual(ACCOUNT);
	expect(token).toMatch(/^[a-f0-9]{64}$/);
	return token as string;
}

function list(server: Server, token: string) {
	return send(server, "/guilds", { headers: bearer(token) });
}

function connection(server: Server, token: string, guildId = READY_GUILD) {
	return send(server, `/guilds/${guildId}/connection`, { method: "POST", headers: bearer(token) });
}

function revoke(server: Server, token: string) {
	return send(server, "/session", { method: "DELETE", headers: bearer(token) });
}

describe("official Discord login HTTP broker", () => {
	test("is disabled by default and validates the official HTTPS callback", async () => {
		const server = createServer();
		const bot = {
			discordClientId: oauth.clientId,
			discordToken: oauth.botToken,
			publicWsUrl: WS_URL,
		};
		expect(loadDiscordLoginConfig(bot, {})).toBeUndefined();
		const env = {
			DISCORD_LOGIN_ENABLED: "true",
			DISCORD_OAUTH_CLIENT_SECRET: CLIENT_SECRET,
			DISCORD_OAUTH_REDIRECT_URI: CALLBACK,
		};
		expect(loadDiscordLoginConfig(bot, env)?.redirectUri).toBe(CALLBACK);
		expect(() =>
			loadDiscordLoginConfig(bot, { ...env, DISCORD_OAUTH_REDIRECT_URI: "http://localhost" }),
		).toThrow("HTTPS");
		expect(() =>
			loadDiscordLoginConfig(bot, {
				...env,
				DISCORD_OAUTH_REDIRECT_URI: CALLBACK.replace("bot.", "other."),
			}),
		).toThrow("public bot host");
		expect(() =>
			loadDiscordLoginConfig(bot, {
				...env,
				DISCORD_OAUTH_REDIRECT_URI: `${CALLBACK}?code=unexpected`,
			}),
		).toThrow("HTTPS");
		expect(() => loadDiscordLoginConfig(bot, { ...env, DISCORD_OAUTH_CLIENT_SECRET: "" })).toThrow(
			"required",
		);
		expect(await (await send(server, "/capability")).json()).toEqual({ enabled: false });
		await expectError(await send(server, "/start", { method: "POST" }), 503, "disabled");
	});

	test("lists mutual guilds, reflects registry changes and verifies the current token", async () => {
		const f = fixture();
		const { server } = f.boot();
		expect(await (await send(server, "/capability")).json()).toEqual({ enabled: true });
		const token = await login(server);
		expect(await (await list(server, token)).json()).toEqual({
			account: ACCOUNT,
			guilds: [
				{ id: READY_GUILD, name: "Ready guild", status: "ready", canManage: false },
				{
					id: UNCONFIGURED_GUILD,
					name: "Unconfigured guild",
					status: "needs_setup",
					canManage: true,
				},
			],
		});
		await expectError(await connection(server, token, FOREIGN_GUILD), 403, "not_member");
		await expectError(await connection(server, token, UNCONFIGURED_GUILD), 409, "needs_setup");
		f.connections.set(READY_GUILD, "simulated-rotated-overlay-token");
		expect(await (await connection(server, token)).json()).toEqual({
			guildId: READY_GUILD,
			token: "simulated-rotated-overlay-token",
			wsUrl: WS_URL,
		});
		f.connections.delete(READY_GUILD);
		expect((await (await list(server, token)).json()).guilds[0].status).toBe("needs_setup");
		expect(f.membershipCalls()).toBe(2);
		expect(f.events).toEqual([]);
	});

	test("returns a denial through the verified one-time handoff", async () => {
		const f = fixture();
		const { server } = f.boot();
		const { state, verifier } = await begin(server);
		const code = await returnCode(server, state, true);
		await expectError(
			await send(server, "/exchange", post({ code, verifier })),
			403,
			"access_denied",
		);
		await expectError(
			await send(server, "/exchange", post({ code, verifier })),
			400,
			"invalid_return",
		);
		expect(f.calls()).toBe(0);
	});

	test("binds the handoff to the initiating app and consumes both stages only once", async () => {
		const f = fixture();
		const { server } = f.boot();
		const { state, verifier } = await begin(server);
		const code = await returnCode(server, state);
		const retry = await send(server, `/callback?state=${state}&code=${DISCORD_CODE}`);
		await expectError(retry, 400, "invalid_return");
		expect(retry.headers.get("location")).toBeNull();
		await expectError(
			await send(server, "/exchange", post({ code, verifier: randomBytes(32).toString("hex") })),
			400,
			"invalid_return",
		);
		const exchanges = await Promise.all([
			send(server, "/exchange", post({ code, verifier })),
			send(server, "/exchange", post({ code, verifier })),
		]);
		expect(exchanges.map(({ status }) => status).sort()).toEqual([200, 400]);
		expect(f.calls()).toBe(1);
	});

	test("rejects untrusted loopback ports, malformed and oversized JSON", async () => {
		const { server } = fixture().boot();
		for (const port of [0, 80, 65536, "49152", "49152@elsewhere.invalid"]) {
			await expectError(
				await send(server, "/start", post({ port, challenge: "a".repeat(64) })),
				400,
				"invalid_request",
			);
		}
		await expectError(
			await send(server, "/start", post({ padding: "a".repeat(600) })),
			400,
			"invalid_request",
		);
		await expectError(
			await send(server, "/start", { ...post({}), body: "{broken" }),
			400,
			"invalid_request",
		);
	});

	test("expires the OAuth state, handoff and idle session on their respective boundaries", async () => {
		const f = fixture();
		const { server, broker } = f.boot();
		const expiredState = await begin(server);
		f.time.now += 5 * 60 * 1000;
		await expectError(
			await send(server, `/callback?state=${expiredState.state}&code=${DISCORD_CODE}`),
			400,
			"invalid_return",
		);
		const { state, verifier } = await begin(server);
		const code = await returnCode(server, state);
		f.time.now += 60 * 1000;
		await expectError(
			await send(server, "/exchange", post({ code, verifier })),
			400,
			"invalid_return",
		);
		const token = await login(server);
		f.time.now += SESSION_IDLE_MS - 1;
		expect((await list(server, token)).status).toBe(200);
		f.time.now += SESSION_IDLE_MS;
		broker.purge();
		await expectError(await list(server, token), 401, "session_expired");
		expect((await revoke(server, token)).status).toBe(204);
	});

	test("keeps five recently used sessions and persists revocation across a restart", async () => {
		const f = fixture();
		const a = f.boot();
		const tokens = [];
		for (let i = 0; i < 6; i++) {
			f.time.now += 1000;
			tokens.push(await login(a.server));
		}
		await expectError(await list(a.server, tokens[0]), 401, "session_expired");
		const attempt = await begin(a.server);
		const code = await returnCode(a.server, attempt.state);
		expect((await revoke(a.server, tokens[2])).status).toBe(204);
		a.close();

		const b = f.boot();
		expect((await list(b.server, tokens[1])).status).toBe(200);
		await expectError(await list(b.server, tokens[2]), 401, "session_expired");
		await expectError(
			await send(b.server, "/exchange", post({ code, verifier: attempt.verifier })),
			400,
			"invalid_return",
		);
		const disk = new Database(f.dbPath, { readonly: true });
		try {
			const rows = disk.query<{ guilds: string }, []>("SELECT * FROM discord_sessions").all();
			for (const row of rows) {
				expect(JSON.parse(row.guilds).map(({ id }: { id: string }) => id)).not.toContain(
					FOREIGN_GUILD,
				);
			}
			const contents = JSON.stringify(rows);
			expect(contents).toContain(createHash("sha256").update(tokens[1]).digest("hex"));
			for (const secret of [
				...tokens,
				code,
				attempt.verifier,
				DISCORD_CODE,
				DISCORD_ACCESS_TOKEN,
				DISCORD_REFRESH_TOKEN,
				BOT_TOKEN,
				CLIENT_SECRET,
				GUILD_TOKEN,
			]) {
				expect(contents).not.toContain(secret as string);
			}
		} finally {
			disk.close();
		}
	});

	test("fails closed when a member leaves or Discord is unavailable and allows retry", async () => {
		const f = fixture();
		const { server } = f.boot();
		const token = await login(server);
		f.setMembership(() => Response.json({ message: DISCORD_ACCESS_TOKEN }, { status: 503 }));
		await expectError(await connection(server, token), 503, "discord_unavailable");
		expect(f.events).toEqual([
			'{"event":"discord_login_discord_unavailable","step":"member","status":503}',
		]);
		f.setMembership(() => Response.json({ user: ACCOUNT }));
		expect((await connection(server, token)).status).toBe(200);
		f.setMembership(() => Response.json({ code: 10007 }, { status: 404 }));
		await expectError(await connection(server, token), 403, "not_member");
		f.setMembership(() => Response.json({ user: ACCOUNT, pending: true }));
		await expectError(await connection(server, token), 403, "not_member");
	});

	test("limits Discord operation bursts and permits a later retry", async () => {
		const f = fixture();
		const { server } = f.boot();
		const token = await login(server);
		for (let request = 0; request < 9; request++) {
			expect((await connection(server, token)).status).toBe(200);
		}
		const limited = await connection(server, token);
		await expectError(limited, 429, "rate_limited");
		expect(limited.headers.get("retry-after")).toBe("1");
		expect(f.membershipCalls()).toBe(9);
		f.time.now += 1000;
		expect((await connection(server, token)).status).toBe(200);
	});

	test("does not disclose a token when the session is revoked during a Discord membership check", async () => {
		const f = fixture();
		const { server } = f.boot();
		const token = await login(server);
		const entered = Promise.withResolvers<void>();
		const release = Promise.withResolvers<Response>();
		f.setMembership(() => {
			entered.resolve();
			return release.promise;
		});
		const pendingConnection = connection(server, token);
		await entered.promise;
		expect((await revoke(server, token)).status).toBe(204);
		release.resolve(Response.json({ user: ACCOUNT }));
		await expectError(await pendingConnection, 401, "session_expired");
	});

	test("renders a branded HTML error page for browser navigations on callback failures", async () => {
		const disabledServer = createServer();
		const disabledHtml = await send(disabledServer, "/callback?state=invalid&code=abc", {
			headers: { accept: "text/html,application/xhtml+xml", "accept-language": "fr-FR,fr;q=0.9" },
		});
		expect(disabledHtml.status).toBe(503);
		expect(disabledHtml.headers.get("content-type")).toBe("text/html; charset=utf-8");
		expect(disabledHtml.headers.get("cache-control")).toBe("no-store");
		expect(disabledHtml.headers.get("referrer-policy")).toBe("no-referrer");
		expect(disabledHtml.headers.get("content-security-policy")).toContain("default-src 'none'");
		const disabledBody = await disabledHtml.text();
		expect(disabledBody).toContain('lang="fr"');
		expect(disabledBody).toContain("Connexion Discord indisponible");
		expect(disabledBody.toLowerCase()).not.toContain("<script");

		const f = fixture();
		const { server } = f.boot();
		const { state } = await begin(server);
		f.time.now += 5 * 60 * 1000;
		const expiredHtml = await send(server, `/callback?state=${state}&code=${DISCORD_CODE}`, {
			headers: {
				accept: "text/html,application/xhtml+xml",
				"accept-language": "en-US,en;q=0.9,fr;q=0.8",
			},
		});
		expect(expiredHtml.status).toBe(400);
		expect(expiredHtml.headers.get("content-type")).toBe("text/html; charset=utf-8");
		expect(expiredHtml.headers.get("location")).toBeNull();
		const expiredBody = await expiredHtml.text();
		expect(expiredBody).toContain('lang="en"');
		expect(expiredBody).toContain("This sign-in link is no longer valid");
		expect(expiredBody).not.toContain(DISCORD_CODE);
		expect(expiredBody).not.toContain(state ?? "");
	});
});

test("a member is named and pictured as their Discord server shows them", async () => {
	async function member(body: object, status = 200) {
		const provider = createDiscordLoginProvider(oauth, async () => Response.json(body, { status }));
		return provider.member("223456789012345678", ACCOUNT_ID);
	}
	const user = { id: ACCOUNT_ID, username: "simulated", global_name: "Global", avatar: "a_face" };
	expect(await member({ user, nick: "Nick", avatar: "a_guild" })).toEqual({
		id: ACCOUNT_ID,
		name: "Nick",
		avatar_url: `https://cdn.discordapp.com/guilds/223456789012345678/users/${ACCOUNT_ID}/avatars/a_guild.webp?size=64`,
	});
	expect(await member({ user, nick: null, avatar: null })).toEqual({
		id: ACCOUNT_ID,
		name: "Global",
		avatar_url: `https://cdn.discordapp.com/avatars/${ACCOUNT_ID}/a_face.webp?size=64`,
	});
	const plain = await member({ user: { id: ACCOUNT_ID, username: "simulated" } });
	expect(plain?.name).toBe("simulated");
	expect(plain?.avatar_url).toMatch(/^https:\/\/cdn\.discordapp\.com\/embed\/avatars\/\d\.png$/);
	expect(await member({ user, pending: true })).toBeUndefined();
	expect(await member({ code: 10007 }, 404)).toBeUndefined();
});
