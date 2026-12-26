import { describe, expect, test } from "bun:test";
import { normalizeRegistry } from "./registry-state";

describe("registry normalization", () => {
	test("migrates legacy guild configs with bot/app sources muted", () => {
		const normalized = normalizeRegistry(
			{
				"guild-1": {
					token: "token-1",
					channel_ids: ["channel-1"],
					registered_at: 1_700_000_000_000,
					last_active_at: null,
					unique_client_ids: ["client-a"],
				},
			},
			1_800_000_000_000,
		);

		expect(normalized.value["guild-1"]).toEqual({
			paused_until: null,
			token: "token-1",
			channel_ids: ["channel-1"],
			allow_bot_app_sources: false,
			registered_at: 1_700_000_000_000,
			last_active_at: null,
			unique_client_ids: ["client-a"],
		});
	});
});
