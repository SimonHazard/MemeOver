import { describe, expect, test } from "bun:test";
import {
	DEFAULT_PUBLIC_WS_URL,
	LEGACY_PUBLIC_WS_URLS,
	normalizeOfficialBotWsUrl,
} from "./protocol";

describe("normalizeOfficialBotWsUrl", () => {
	test("rewrites the retired official bot WebSocket URL to bot.memeover.app", () => {
		expect(DEFAULT_PUBLIC_WS_URL).toBe("wss://bot.memeover.app/ws");
		expect(LEGACY_PUBLIC_WS_URLS).toContain("wss://bot-memeover.simonhazard.com/ws");

		for (const legacy of [
			"wss://bot-memeover.simonhazard.com/ws",
			"wss://BOT-MEMEOVER.SIMONHAZARD.COM/ws",
			"wss://bot-memeover.simonhazard.com:443/ws",
		]) {
			expect(normalizeOfficialBotWsUrl(legacy)).toBe("wss://bot.memeover.app/ws");
		}
	});

	test("preserves current, self-hosted, non-matching and invalid URLs", () => {
		for (const untouched of [
			"wss://bot.memeover.app/ws",
			"ws://bot-memeover.simonhazard.com/ws",
			"wss://bot-memeover.simonhazard.com/other",
			"wss://bot-memeover.simonhazard.com/ws?room=1",
			"wss://bot-memeover.simonhazard.com/ws#frag",
			"wss://self-hosted.example/ws",
			"ws://localhost:3001/ws",
			"",
			"not-a-url",
		]) {
			expect(normalizeOfficialBotWsUrl(untouched)).toBe(untouched);
		}
	});
});
