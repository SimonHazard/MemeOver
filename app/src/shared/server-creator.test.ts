import { describe, expect, test } from "bun:test";
import { parseConnectionCode } from "@memeover/shared";
import {
	createFriendSetupCode,
	createPublicWsUrl,
	isPublicWsUrlConfigured,
	PUBLIC_HOST_PLACEHOLDER,
} from "./server-creator";

const guildId = "123456789012345678";
const token = "synthetic-friend-token";
const wsUrl = "wss://friend.example/ws";

describe("server creator helpers", () => {
	test("builds public WebSocket URLs from a host and a port", () => {
		expect(createPublicWsUrl("example.com", 3001)).toBe("ws://example.com:3001/ws");
	});

	test("returns null when setup code fields are blank", () => {
		expect(createFriendSetupCode({ guildId: "", token, wsUrl })).toBeNull();
		expect(createFriendSetupCode({ guildId, token: "", wsUrl })).toBeNull();
		expect(createFriendSetupCode({ guildId, token, wsUrl: "" })).toBeNull();
	});

	test("the placeholder public URL is not shared or installed", () => {
		const placeholder = createPublicWsUrl(PUBLIC_HOST_PLACEHOLDER, 3001);
		expect(isPublicWsUrlConfigured(placeholder)).toBe(false);
		expect(isPublicWsUrlConfigured("  ")).toBe(false);
		expect(isPublicWsUrlConfigured(createPublicWsUrl("203.0.113.7", 3001))).toBe(true);
		expect(isPublicWsUrlConfigured("wss://memes.example.com/ws")).toBe(true);
		expect(createFriendSetupCode({ guildId, token, wsUrl: placeholder })).toBeNull();
	});

	test("builds parseable friend setup codes", () => {
		const setupCode = createFriendSetupCode({ guildId, token, wsUrl });

		expect(setupCode).not.toBeNull();
		expect(setupCode?.startsWith("memeover://setup?")).toBe(true);
		expect(parseConnectionCode(setupCode ?? "")).toEqual({
			guildId,
			token,
			wsUrl,
		});
	});
});
