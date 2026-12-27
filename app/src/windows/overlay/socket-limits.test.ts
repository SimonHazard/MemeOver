import { expect, test } from "bun:test";
import { connectLimit, SILENCE_LIMIT_MS } from "./socket-limits";

const PING_INTERVAL_MS = 30_000;
const PONG_TIMEOUT_MS = 10_000;

test("the silence limit outlasts the slowest heartbeat a bot accepts", () => {
	expect(SILENCE_LIMIT_MS).toBeGreaterThan(PING_INTERVAL_MS + PONG_TIMEOUT_MS);
});

test("a network the bot tolerates always gets enough time to connect in the end", () => {
	// DNS, TCP, TLS and the WebSocket upgrade.
	const slowestOpening = 4 * PONG_TIMEOUT_MS;
	expect(connectLimit(0)).toBeLessThan(slowestOpening);
	expect(connectLimit(1)).toBeLessThan(slowestOpening);
	for (const failures of [2, 3, 50]) expect(connectLimit(failures)).toBeGreaterThan(slowestOpening);
});
