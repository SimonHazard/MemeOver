import { expect, test } from "bun:test";
import { isWebSocketUrl } from "./ws-url";

test("only parsable ws and wss URLs are accepted", () => {
	for (const url of [
		"ws://localhost:3001/ws",
		"wss://bot.example.test/ws",
		"wss://bot.example.test/ws?label=%23room",
	]) {
		expect(isWebSocketUrl(url)).toBe(true);
	}
	for (const url of [
		"ws://",
		"ws://bad host/ws",
		"wss://bot.example.test/ws#room",
		"ws://localhost/ws#",
		"https://bot.example.test",
		"",
	]) {
		expect(isWebSocketUrl(url)).toBe(false);
	}
});
