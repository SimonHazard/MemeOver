import { describe, expect, test } from "bun:test";
import { MessageFlags } from "discord.js";

process.env.DISCORD_TOKEN ??= "test-discord-token";
process.env.DISCORD_CLIENT_ID ??= "123456789012345678";
process.env.PUBLIC_WS_URL = "wss://test.example/ws";

const { buildConnectionFields, formatWatchedChannels, notConfiguredResponse } = await import(
	"./connection"
);
const { componentsToJson } = await import("./response-panel");

describe("Discord connection helpers", () => {
	test("formats watched channel lists", () => {
		expect(formatWatchedChannels([])).toBe("All channels");
		expect(formatWatchedChannels([], "fr")).toBe("Tous les salons");
		expect(formatWatchedChannels(["111", "222"])).toBe("<#111>, <#222>");
	});

	test("builds reusable credential fields", () => {
		const fields = buildConnectionFields({
			guildId: "123456789012345678",
			token: "token-123",
			config: { channel_ids: ["111"], allow_bot_app_sources: true },
		});

		expect(fields.map((field) => field.name)).toEqual([
			"📺 Watching",
			"🤖 Bots & apps",
			"🏠 Server ID",
			"🔑 Token",
			"⚡ App setup code",
		]);
		expect(fields[0]?.value).toBe("<#111>");
		expect(fields[1]?.value).toBe("Enabled");
	});

	test("builds localized credential fields", () => {
		const fields = buildConnectionFields({
			guildId: "123456789012345678",
			token: "token-123",
			locale: "fr",
			config: { channel_ids: [], allow_bot_app_sources: false },
		});

		expect(fields[2]?.name).toBe("🏠 ID du serveur");
		expect(fields[0]?.value).toBe("Tous les salons");
		expect(fields[1]?.value).toBe("Masqué");
	});

	test("builds the shared not-configured Components V2 response", () => {
		const response = notConfiguredResponse();
		const json = JSON.stringify(componentsToJson(response));

		expect(response.flags).toBe(MessageFlags.Ephemeral | MessageFlags.IsComponentsV2);
		expect(json).toContain("Not configured");
		expect(json).toContain("/memeover setup");
	});

	test("builds localized not-configured Components V2 responses", () => {
		const response = notConfiguredResponse("fr");
		const json = JSON.stringify(componentsToJson(response));

		expect(json).toContain("Non configuré");
		expect(json).toContain("/memeover setup");
	});
});
