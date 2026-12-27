import { describe, expect, test } from "bun:test";
import { classifyMessageSource } from "./source";

describe("Discord event source classification", () => {
	test("classifies bot, app, and webhook messages as bot_app source", () => {
		expect(
			classifyMessageSource({
				applicationId: null,
				author: { bot: true },
				webhookId: null,
			}),
		).toBe("bot_app");
		expect(
			classifyMessageSource({
				applicationId: "123",
				author: { bot: false },
				webhookId: null,
			}),
		).toBe("bot_app");
		expect(
			classifyMessageSource({
				applicationId: null,
				author: { bot: false },
				webhookId: "456",
			}),
		).toBe("bot_app");
	});
});
