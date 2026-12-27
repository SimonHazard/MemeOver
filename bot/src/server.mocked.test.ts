import { afterAll, afterEach, beforeAll, expect, mock, spyOn, test } from "bun:test";
import { JOIN_ACK_ERRORS } from "@memeover/shared";
import { Layer, ManagedRuntime, Redacted } from "effect";
import { TestClock } from "effect/testing";
import pino from "pino";
import { Heartbeats } from "./services/heartbeats";
import { notices } from "./test-utils/overlay-notices";
import { connect, joinGuild, startServer, type TestClient } from "./test-utils/ws-harness";

mock.module("./utils/config", () => ({
	config: {
		discordToken: Redacted.make("x"),
		discordClientId: "123456789012345678",
		wsPort: 0,
		publicWsUrl: "wss://test.example/ws",
		logtailToken: undefined,
		metricsToken: Redacted.make("test-metrics-token"),
	},
}));
mock.module("./utils/logger", () => ({ logger: pino({ level: "silent" }) }));
const { BotRuntime } = await import("./runtime");
const heartbeatRuntime = ManagedRuntime.make(
	Heartbeats.layer.pipe(Layer.provideMerge(TestClock.layer())),
);
const advanceHeartbeat = (ms: number) => heartbeatRuntime.runPromise(TestClock.adjust(ms));
const { guildRegistry } = await import("./utils/registry");
const { createServer, broadcastToGuild, evictGuild } = await import("./server");
const { applyGuildPause } = await import("./utils/guild-pause-timers");
const { markShardLost, markShardReady } = await import("./utils/discord-gateway");
const { store } = await import("./utils/store");
const { stats } = await import("./utils/stats");
let server: ReturnType<typeof startServer>;
const clients: TestClient[] = [];
const guildId = "123456789012345678";
let token: string;
beforeAll(() => {
	token = guildRegistry.register(guildId, null);
	server = startServer(() => createServer(heartbeatRuntime));
});
afterEach(async () => {
	for (const client of clients) client.close();
	await Promise.all(clients.map((c) => c.closed));
	clients.length = 0;
});
afterAll(async () => {
	await server.stop();
	await heartbeatRuntime.dispose();
	await BotRuntime.dispose();
	guildRegistry.unregister(guildId);
});
async function client() {
	const c = await connect(server.wsUrl);
	clients.push(c);
	return c;
}
async function joined() {
	const c = await client();
	expect(await joinGuild(c, guildId, token)).toMatchObject({
		success: true,
		features: ["guild_state", "skip_current"],
	});
	expect(await c.next()).toMatchObject({ type: "MEMBER_COUNT_UPDATE", count: 1 });
	return c;
}
/** Live list of the member counts a socket receives, in order. */
function countsReceived(c: TestClient): number[] {
	const counts: number[] = [];
	c.socket.addEventListener("message", (event) => {
		const message = JSON.parse(String(event.data));
		if (message.type === "MEMBER_COUNT_UPDATE") counts.push(message.count);
	});
	return counts;
}
/** Waits until every list ends with `count` and one more window has passed without a change. */
async function waitForCount(received: number[][], count: number) {
	const deadline = Date.now() + 3000;
	while (received.some((counts) => counts[counts.length - 1] !== count)) {
		if (Date.now() > deadline) throw new Error(`Counts never settled: ${JSON.stringify(received)}`);
		await Bun.sleep(10);
	}
	await Bun.sleep(300);
}
test("health", async () => {
	const response = await fetch(`${server.baseUrl}/health`);
	expect(response.status).toBe(200);
	const body = await response.json();
	expect(body.status).toBe("ok");
});
test("health fails while Discord has closed the gateway for good", async () => {
	markShardLost(0, 4014);
	try {
		const response = await fetch(`${server.baseUrl}/health`);
		expect(response.status).toBe(503);
		expect((await response.json()).status).toBe("discord_unavailable");
	} finally {
		markShardReady(0);
	}
	expect((await fetch(`${server.baseUrl}/health`)).status).toBe(200);
});
for (const auth of [undefined, "Bearer wrong", "Bearer test-metrics-token"])
	test(`metrics ${auth}`, async () => {
		const response = await fetch(`${server.baseUrl}/metrics`, {
			headers: auth ? { authorization: auth } : {},
		});
		expect(response.status).toBe(auth === "Bearer test-metrics-token" ? 200 : 401);
		const body = await response.json();
		if (response.status === 200)
			expect(Object.keys(body).sort()).toEqual([
				"connections",
				"errors",
				"guilds",
				"joins",
				"messages",
				"startedAt",
				"uptime",
			]);
	});
test("metrics rejects multi-byte UTF-8 bearer token with same string length", async () => {
	const multiByteToken = "é".repeat("test-metrics-token".length);
	const response = await fetch(`${server.baseUrl}/metrics`, {
		headers: { authorization: `Bearer ${multiByteToken}` },
	});
	expect(response.status).toBe(401);
	expect(await response.json()).toEqual({ error: "Unauthorized" });
});
test("unknown guild rejects JOIN and leaves socket open", async () => {
	const c = await client();
	expect(await joinGuild(c, "999999999999999999", token)).toMatchObject({
		success: false,
		error: "Unknown guild — run /memeover setup in your Discord server first",
	});
	c.send("not json");
	expect(await c.next()).toMatchObject({ code: "PARSE_ERROR" });
});
test("multi-byte UTF-8 token with same length rejects JOIN cleanly", async () => {
	const c = await client();
	const multiByteToken = "é".repeat(token.length);
	expect(multiByteToken.length).toBe(token.length);
	expect(await joinGuild(c, guildId, multiByteToken)).toMatchObject({
		success: false,
		error: JOIN_ACK_ERRORS.invalidToken,
	});
});
test("a failed client activity write still lets a client join", async () => {
	const c = await client();
	const activity = spyOn(guildRegistry, "recordClientActivity").mockImplementation(() => {
		throw new Error("Fixture disk failure");
	});
	try {
		c.send({ type: "JOIN", guild_id: guildId, token, client_id: "install-disk-fail" });
		expect(await c.next((m) => m.type === "JOIN_ACK")).toMatchObject({
			success: true,
			features: ["guild_state", "skip_current"],
		});
		expect(await c.next((m) => m.type === "GUILD_STATE")).toMatchObject({
			type: "GUILD_STATE",
			guild_id: guildId,
			paused_until: null,
		});
		expect(await c.next((m) => m.type === "MEMBER_COUNT_UPDATE")).toMatchObject({
			type: "MEMBER_COUNT_UPDATE",
			guild_id: guildId,
			count: 1,
		});
		expect(store.getGuildMembers(guildId).size).toBe(1);
		expect(activity.mock.calls).toEqual([[guildId, "install-disk-fail"]]);
	} finally {
		activity.mockRestore();
	}
});
for (const failedMessage of ["JOIN_ACK", "GUILD_STATE"] as const) {
	test(`dropped ${failedMessage} during JOIN cleans up the session without leaving a ghost member`, async () => {
		const staying = await joined();
		const stayingId = [...store.getGuildMembers(guildId)][0];
		if (!stayingId) throw new Error("Missing staying client");
		const joining = await client();
		const joiningSession = store.getAllClients().find((entry) => entry.ws_id !== stayingId);
		if (!joiningSession) throw new Error("Missing joining client");
		const joinsBefore = stats.snapshot().joins.success;
		const originalSend = joiningSession.ws_ref.send;
		const send = spyOn(joiningSession.ws_ref, "send").mockImplementation((payload) => {
			if (typeof payload === "string" && payload.includes(`"type":"${failedMessage}"`)) {
				return 0;
			}
			return originalSend(payload);
		});
		try {
			joining.send({ type: "JOIN", guild_id: guildId, token });
			await joining.closed;
			expect(store.getClient(joiningSession.ws_id)).toBeUndefined();
			expect(store.getGuildMembers(guildId)).toEqual(new Set([stayingId]));
			expect(stats.snapshot().joins.success).toBe(joinsBefore);
			await expect(staying.next(undefined, 50)).rejects.toThrow("Timed out");
		} finally {
			send.mockRestore();
		}
	});
}
test("JOIN is idempotent", async () => {
	const c = await joined();
	expect(await joinGuild(c, guildId, token)).toMatchObject({
		success: true,
		features: ["guild_state", "skip_current"],
	});
	c.send("not json");
	expect(await c.next()).toMatchObject({ code: "PARSE_ERROR" });
});
test("pause reaches two sockets, repeated JOIN and reconnect, then resumes", async () => {
	const first = await joined(),
		second = await client();
	await joinGuild(second, guildId, token);
	const until = Number.MAX_SAFE_INTEGER;
	try {
		applyGuildPause(guildId, until);
		for (const c of [first, second])
			expect(await c.next((m) => m.type === "GUILD_STATE")).toEqual({
				type: "GUILD_STATE",
				guild_id: guildId,
				paused_until: until,
			});
		// Inspect the handshake explicitly; joinGuild normally consumes GUILD_STATE.
		for (const c of [first, await client()]) {
			c.send({ type: "JOIN", guild_id: guildId, token });
			expect(await c.next((m) => m.type === "JOIN_ACK")).toMatchObject({ success: true });
			expect(await c.next((m) => m.type === "GUILD_STATE")).toMatchObject({ paused_until: until });
		}
		applyGuildPause(guildId, null);
		for (const c of [first, second])
			expect(await c.next((m) => m.type === "GUILD_STATE")).toMatchObject({ paused_until: null });
	} finally {
		applyGuildPause(guildId, null);
	}
});
test("a failed activity write still removes the disconnected client", async () => {
	const staying = await joined();
	const leaving = await client();
	await joinGuild(leaving, guildId, token);
	expect(await staying.next()).toMatchObject({ type: "MEMBER_COUNT_UPDATE", count: 2 });
	const activity = spyOn(guildRegistry, "recordGuildActivity").mockImplementation(() => {
		throw new Error("Fixture disk failure");
	});
	try {
		leaving.close();
		await leaving.closed;
		expect(await staying.next()).toMatchObject({ type: "MEMBER_COUNT_UPDATE", count: 1 });
		expect(store.getGuildMembers(guildId).size).toBe(1);
		expect(activity.mock.calls).toEqual([[guildId]]);
	} finally {
		activity.mockRestore();
	}
});
test("a failed activity write still lets a joined client leave", async () => {
	const staying = await joined();
	const leaving = await client();
	await joinGuild(leaving, guildId, token);
	await staying.next();
	await leaving.next();
	const activity = spyOn(guildRegistry, "recordGuildActivity").mockImplementation(() => {
		throw new Error("Fixture disk failure");
	});
	try {
		leaving.send({ type: "LEAVE", guild_id: guildId });
		expect(await staying.next()).toMatchObject({ type: "MEMBER_COUNT_UPDATE", count: 1 });
		expect(store.getGuildMembers(guildId).size).toBe(1);
		expect(activity.mock.calls).toEqual([[guildId]]);
		leaving.send("not json");
		expect(await leaving.next()).toMatchObject({ code: "PARSE_ERROR" });
	} finally {
		activity.mockRestore();
	}
});
test("LEAVE from a socket that never joined leaves the guild untouched", async () => {
	const member = await joined();
	const outsider = await client();
	const activity = spyOn(guildRegistry, "recordGuildActivity");
	try {
		outsider.send({ type: "LEAVE", guild_id: guildId });
		outsider.send("not json");
		expect(await outsider.next()).toMatchObject({ code: "PARSE_ERROR" });
		expect(activity).not.toHaveBeenCalled();
		member.send({ type: "LEAVE", guild_id: guildId });
		member.send("not json");
		expect(await member.next()).toMatchObject({ code: "PARSE_ERROR" });
		expect(activity).toHaveBeenCalledTimes(1);
		expect(activity).toHaveBeenCalledWith(guildId);
	} finally {
		activity.mockRestore();
	}
});
test("a reconnecting install keeps the member count while its stale socket lingers", async () => {
	const first = await joined();
	const install = "install-reconnecting";
	const stale = await client(),
		replacement = await client();
	for (const socket of [stale, replacement]) {
		socket.send({ type: "JOIN", guild_id: guildId, token, client_id: install });
		expect(await socket.next((m) => m.type === "JOIN_ACK")).toMatchObject({ success: true });
		expect(await first.next((m) => m.type === "MEMBER_COUNT_UPDATE")).toMatchObject({ count: 2 });
	}
	stale.close();
	await stale.closed;
	expect(await first.next((m) => m.type === "MEMBER_COUNT_UPDATE")).toMatchObject({ count: 2 });
	replacement.close();
	await replacement.closed;
	expect(await first.next((m) => m.type === "MEMBER_COUNT_UPDATE")).toMatchObject({ count: 1 });
});
test("an unknown message type fails validation", async () => {
	const c = await client();
	c.send({ type: "NOPE" });
	expect(await c.next()).toMatchObject({ type: "ERROR", code: "VALIDATION_ERROR" });
});
test("a burst of joins sends each overlay a few counts, not one per join", async () => {
	const sockets = await Promise.all(Array.from({ length: 20 }, client));
	const received = sockets.map(countsReceived);
	await Promise.all(sockets.map((socket) => joinGuild(socket, guildId, token)));
	await waitForCount(received, 20);
	// One count per join would be 1 + 2 + … + 20 = 210. The burst may straddle two windows.
	expect(received.flat().length).toBeLessThanOrEqual(60);
});
test("an arrival during the same window as a departure is still announced, only to others", async () => {
	const staying = await client();
	const leaving = await client();
	const received = [staying, leaving].map(countsReceived);
	for (const socket of [staying, leaving]) await joinGuild(socket, guildId, token);
	await waitForCount(received, 2);
	received[0].length = 0;

	const passing = await client();
	await joinGuild(passing, guildId, token);
	const newcomer = await client();
	const newcomerCounts = countsReceived(newcomer);
	leaving.close();
	passing.close();
	await Promise.all([leaving.closed, passing.closed]);
	await joinGuild(newcomer, guildId, token);
	await waitForCount([received[0], newcomerCounts], 2);

	// Both arrivals: the visitor who left again, then the newcomer.
	expect(notices([2, ...received[0]]).reduce((sum, n) => sum + n, 0)).toBe(2);
	expect(notices(newcomerCounts)).toEqual([]);
});
test("six messages exceed the fixed socket quota", async () => {
	const c = await client();
	for (let i = 0; i < 6; i++) c.send({ type: "PONG" });
	expect(await c.next()).toEqual({
		type: "ERROR",
		code: "RATE_LIMITED",
		message: "Too many messages — max 5 per second",
	});
	await expect(c.next(undefined, 50)).rejects.toThrow("Timed out");
});
test("a burst preserves JOIN and LEAVE order and applies the socket quota", async () => {
	const c = await client();
	c.send({ type: "JOIN", guild_id: guildId, token });
	c.send({ type: "LEAVE", guild_id: guildId });
	for (let i = 0; i < 298; i++) c.send({ type: "PONG" });

	expect(await c.next()).toMatchObject({ type: "JOIN_ACK", success: true });
	expect(await c.next()).toMatchObject({ type: "GUILD_STATE" });
	expect(await c.next()).toMatchObject({ type: "MEMBER_COUNT_UPDATE", count: 1 });
	for (let i = 0; i < 295; i++) {
		expect(await c.next()).toMatchObject({ type: "ERROR", code: "RATE_LIMITED" });
	}
	expect(store.getGuildMembers(guildId).size).toBe(0);
	expect(c.socket.readyState).toBe(WebSocket.OPEN);
});
test("rejects a payload over 4 KiB before the protocol parser sees it", async () => {
	const c = await client();
	const parseErrors = stats.snapshot().errors.parseError;
	c.send("x".repeat(4 * 1024 + 1));
	expect((await c.closed).code).toBe(1009);
	expect(stats.snapshot().errors.parseError).toBe(parseErrors);
});
test("graceful server stop delivers the notice and closes the socket normally", async () => {
	const running = startServer(() => createServer(heartbeatRuntime));
	try {
		const c = await connect(running.wsUrl);
		clients.push(c);
		const [session] = store.getAllClients();
		if (!session) throw new Error("Missing connected socket");
		const notice = {
			type: "ERROR",
			code: "SERVER_SHUTDOWN",
			message: "Server is shutting down",
		};
		session.ws_ref.send(JSON.stringify(notice));
		session.ws_ref.close();
		await running.app.stop();

		expect(await c.next()).toEqual(notice);
		expect(await c.closed).toEqual({ code: 1000, reason: "" });
		expect(store.getClient(session.ws_id)).toBeUndefined();
	} finally {
		if (running.app.server) await running.stop();
	}
});
test("a missed PONG removes membership and records timeout and close metrics only once", async () => {
	const staying = await joined();
	const stayingId = [...store.getGuildMembers(guildId)][0];
	const missing = await client();
	await joinGuild(missing, guildId, token);
	await staying.next();
	await missing.next();
	const before = stats.snapshot();
	const activity = spyOn(guildRegistry, "recordGuildActivity");
	try {
		await advanceHeartbeat(30_000);
		expect(await staying.next()).toEqual({ type: "PING" });
		expect(await missing.next()).toEqual({ type: "PING" });
		staying.send({ type: "PONG" });
		staying.send("not json");
		expect(await staying.next()).toMatchObject({ code: "PARSE_ERROR" });
		await advanceHeartbeat(10_000);
		await missing.closed;
		expect(store.getGuildMembers(guildId)).toEqual(new Set([stayingId]));
		expect(await staying.next()).toMatchObject({ type: "MEMBER_COUNT_UPDATE", count: 1 });
		expect(activity.mock.calls).toEqual([[guildId]]);
		expect(stats.snapshot().connections.active).toBe(before.connections.active - 1);
		expect(stats.snapshot().errors.heartbeatTimeout).toBe(before.errors.heartbeatTimeout + 1);
		await expect(staying.next(undefined, 50)).rejects.toThrow("Timed out");
		expect(activity.mock.calls).toEqual([[guildId]]);
	} finally {
		activity.mockRestore();
	}
});
test("broadcast reaches only joined clients", async () => {
	const first = await joined(),
		unjoined = await client();
	const event = {
		type: "MEDIA",
		guild_id: guildId,
		channel_id: "c",
		message_id: "m",
		author_id: "a",
		author_username: "A",
		author_avatar_url: "",
		media_url: "https://cdn.discordapp.com/a.png",
		media_type: "image",
		timestamp: 1,
	} as const;
	expect(broadcastToGuild(guildId, event)).toBe(1);
	expect(await first.next()).toEqual(event);
	await expect(unjoined.next(undefined, 50)).rejects.toThrow("Timed out");
});

test("the meme total counts one per meme that reached an overlay, and nothing else", async () => {
	const media = {
		type: "MEDIA",
		guild_id: guildId,
		channel_id: "channel",
		message_id: "message",
		author_id: "author",
		author_username: "A",
		author_avatar_url: "",
		media_url: "https://cdn.discordapp.com/a.png",
		media_type: "image",
		timestamp: 1,
	} as const;
	const before = guildRegistry.getMemeCount();
	broadcastToGuild(guildId, media);
	expect(guildRegistry.getMemeCount()).toBe(before);

	await joined();
	await joinGuild(await client(), guildId, token);
	broadcastToGuild(guildId, media);
	broadcastToGuild(guildId, { type: "SKIP_CURRENT", guild_id: guildId, timestamp: 1 });
	expect(guildRegistry.getMemeCount()).toBe(before + 1);

	const failure = spyOn(guildRegistry, "recordMeme").mockImplementation(() => {
		throw new Error("Fixture disk full");
	});
	try {
		expect(broadcastToGuild(guildId, media)).toBe(2);
	} finally {
		failure.mockRestore();
	}
});

for (const failure of ["broadcast", "heartbeat"] as const) {
	for (const shape of ["returns 0", "throws"] as const) {
		if (failure === "heartbeat" && shape === "throws") continue;
		test(`${failure} send that ${shape} removes membership once and closes the socket`, async () => {
			const first = await joined();
			const firstId = [...store.getGuildMembers(guildId)][0];
			const second = await client();
			await joinGuild(second, guildId, token);
			await first.next((message) => message.type === "MEMBER_COUNT_UPDATE");
			await second.next((message) => message.type === "MEMBER_COUNT_UPDATE");
			const failedId = [...store.getGuildMembers(guildId)].find((id) => id !== firstId);
			const failedClient = failedId ? store.getClient(failedId) : undefined;
			if (!failedClient) throw new Error("Missing joined socket");
			const connections = async () =>
				(await (await fetch(`${server.baseUrl}/health`)).json()).connections.active as number;
			const activeBefore = await connections();
			const timeoutBefore = stats.snapshot().errors.heartbeatTimeout;
			const activity = spyOn(guildRegistry, "recordGuildActivity");
			const send = spyOn(failedClient.ws_ref, "send").mockImplementation(() => {
				if (shape === "throws") throw new Error("Socket send failed");
				return 0;
			});
			try {
				if (failure === "broadcast") {
					const accepted = broadcastToGuild(guildId, {
						type: "GUILD_STATE",
						guild_id: guildId,
						paused_until: null,
					});
					expect(accepted).toBe(1);
					await first.next((message) => message.type === "GUILD_STATE");
				} else {
					await advanceHeartbeat(30_000);
					expect(await first.next()).toEqual({ type: "PING" });
					first.send({ type: "PONG" });
					first.send("not json");
					expect(await first.next((message) => message.type === "ERROR")).toMatchObject({
						code: "PARSE_ERROR",
					});
				}
				expect(store.getClient(failedClient.ws_id)).toBeUndefined();
				expect(store.getGuildMembers(guildId)).toEqual(new Set([firstId]));
				expect(await first.next()).toMatchObject({ type: "MEMBER_COUNT_UPDATE", count: 1 });
				expect(activity.mock.calls).toEqual([[guildId]]);
				await second.closed;
				expect(await connections()).toBe(activeBefore - 1);
				expect(stats.snapshot().errors.heartbeatTimeout).toBe(timeoutBefore);
				expect(activity.mock.calls).toEqual([[guildId]]);
				await expect(first.next(undefined, 50)).rejects.toThrow("Timed out");
			} finally {
				send.mockRestore();
				activity.mockRestore();
			}
		});
	}
}

test("a heartbeat queued under backpressure accepts PONG and keeps the client", async () => {
	const c = await joined();
	const wsId = [...store.getGuildMembers(guildId)][0];
	const target = wsId ? store.getClient(wsId) : undefined;
	if (!target) throw new Error("Missing joined socket");
	const send = spyOn(target.ws_ref, "send").mockImplementation(() => -1);
	try {
		await advanceHeartbeat(30_000);
		expect(send).toHaveBeenCalledWith(JSON.stringify({ type: "PING" }));
	} finally {
		send.mockRestore();
	}
	c.send({ type: "PONG" });
	c.send("not json");
	expect(await c.next()).toMatchObject({ code: "PARSE_ERROR" });
	await advanceHeartbeat(10_000);
	expect(store.getGuildMembers(guildId)).toEqual(new Set([wsId]));
	expect(c.socket.readyState).toBe(WebSocket.OPEN);
});

test("rotation evicts immediately and only new credentials can rejoin", async () => {
	const g = "123456789012345679",
		old = guildRegistry.register(g, null),
		a = await client(),
		unjoined = await client();
	try {
		expect(await joinGuild(a, g, old)).toMatchObject({ success: true });
		await a.next();
		const next = guildRegistry.rotateToken(g);
		expect(evictGuild(g, "TOKEN_ROTATED", "msg", "Token rotated")).toBe(1);
		expect(await a.next()).toEqual({ type: "ERROR", code: "TOKEN_ROTATED", message: "msg" });
		expect((await a.closed).code).toBe(1008);
		broadcastToGuild(g, {
			type: "TEXT",
			guild_id: g,
			channel_id: "c",
			message_id: "m",
			author_id: "a",
			author_username: "A",
			author_avatar_url: "",
			text: "after revocation",
			timestamp: 1,
		});
		const b = await client();
		expect(await joinGuild(b, g, old)).toMatchObject({ success: false, error: "Invalid token" });
		expect(await joinGuild(b, g, next ?? "")).toMatchObject({ success: true });
		expect(await b.next()).toMatchObject({ count: 1 });
		unjoined.send("not json");
		expect(await unjoined.next()).toMatchObject({ code: "PARSE_ERROR" });
	} finally {
		guildRegistry.unregister(g);
	}
});
test("no count about a revoked guild follows its revocation notice", async () => {
	const g = "123456789012345682";
	const multi = await joined();
	const other = await client();
	const counts = countsReceived(multi);
	try {
		const old = guildRegistry.register(g, null);
		// The second join leaves a count pending when the guild is evicted.
		for (const socket of [multi, other]) await joinGuild(socket, g, old);
		const next = guildRegistry.rotateToken(g);
		evictGuild(g, "TOKEN_ROTATED", "msg");
		expect(await multi.next((m) => m.type === "ERROR")).toMatchObject({ code: "TOKEN_ROTATED" });
		// This socket stays open for its other guild, so a late count would reach it.
		const countsAtRevocation = counts.length;
		// A guild rejoined with its new token starts over: revoked overlays must not be counted.
		const newcomer = await client();
		const newcomerCounts = countsReceived(newcomer);
		await joinGuild(newcomer, g, next ?? "");
		await Bun.sleep(350);
		expect(counts).toHaveLength(countsAtRevocation);
		expect(newcomerCounts).toEqual([1]);
	} finally {
		guildRegistry.unregister(g);
	}
});
test("removal evicts and rejects later joins", async () => {
	const g = "123456789012345680",
		secret = guildRegistry.register(g, null),
		a = await client();
	expect(await joinGuild(a, g, secret)).toMatchObject({ success: true });
	await a.next();
	guildRegistry.unregister(g);
	expect(evictGuild(g, "GUILD_UNREGISTERED", "removed")).toBe(1);
	expect(await a.next()).toMatchObject({ code: "GUILD_UNREGISTERED" });
	expect((await a.closed).code).toBe(1008);
	expect(await joinGuild(await client(), g, secret)).toMatchObject({
		success: false,
		error: "Unknown guild — run /memeover setup in your Discord server first",
	});
});
test("multi-guild socket retains other authorized room", async () => {
	const g = "123456789012345681",
		secret = guildRegistry.register(g, null),
		a = await joined();
	try {
		expect(await joinGuild(a, g, secret)).toMatchObject({ success: true });
		await a.next();
		expect(evictGuild(g, "TOKEN_ROTATED", "msg")).toBe(1);
		expect(await a.next()).toMatchObject({ code: "TOKEN_ROTATED" });
		broadcastToGuild(guildId, {
			type: "TEXT",
			guild_id: guildId,
			channel_id: "c",
			message_id: "m",
			author_id: "a",
			author_username: "A",
			author_avatar_url: "",
			text: "still joined",
			timestamp: 1,
		});
		expect(await a.next()).toMatchObject({ text: "still joined" });
	} finally {
		guildRegistry.unregister(g);
	}
});
