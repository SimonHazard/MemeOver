import { afterEach, expect, setSystemTime, test } from "bun:test";
import { canBroadcastReaction } from "./reaction-rate-limit";

afterEach(() => setSystemTime());
test("ten reactions per window, counted per guild", () => {
	const id = crypto.randomUUID();
	const now = Date.now();
	setSystemTime(now);
	for (let i = 0; i < 10; i++) expect(canBroadcastReaction(id)).toBe(true);
	expect(canBroadcastReaction(id)).toBe(false);
	expect(canBroadcastReaction(`${id}-other`)).toBe(true);
});
