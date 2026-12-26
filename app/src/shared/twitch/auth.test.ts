import { describe, expect, test } from "bun:test";
import { hasRequiredScopes, normalizeTwitchAuth, type TwitchAuth, tokenDecision } from "./auth";
import { TWITCH_SCOPES } from "./config";

const account: TwitchAuth = {
	accessToken: "fake-access",
	refreshToken: "fake-refresh",
	expiresAt: 1_000_000,
	userId: "12345",
	login: "test_streamer",
	scopes: [...TWITCH_SCOPES],
};
describe("Twitch account", () => {
	test("refuses invalid identities, empty tokens and negative expiry", () => {
		for (const patch of [
			{ userId: "123/456" },
			{ userId: "1".repeat(21) },
			{ login: "../bad" },
			{ login: "a".repeat(26) },
			{ accessToken: "" },
			{ refreshToken: "" },
			{ expiresAt: -1 },
		])
			expect(normalizeTwitchAuth({ ...account, ...patch })).toBeNull();
	});
	test("refreshes at five minutes, at expiry and after expiry", () => {
		expect(tokenDecision(account, account.expiresAt - 6 * 60_000)).toBe("use");
		for (const now of [account.expiresAt - 5 * 60_000, account.expiresAt, account.expiresAt + 1]) {
			expect(tokenDecision(account, now)).toBe("refresh");
		}
	});
	test("requires both read-only scopes", () => {
		expect(hasRequiredScopes(account)).toBe(true);
		for (const scope of TWITCH_SCOPES) expect(hasRequiredScopes({ scopes: [scope] })).toBe(false);
		expect(hasRequiredScopes({ scopes: [] })).toBe(false);
	});
});
