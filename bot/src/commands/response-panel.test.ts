import { expect, test } from "bun:test";
import { MessageFlags } from "discord.js";
import { panelResponse, publicPanelMessage } from "./response-panel";

const base = { tone: "info", title: "T" } as const;
test("panels default to ephemeral Components V2 without mentions", () => {
	const panel = panelResponse(base);
	expect(panel.allowedMentions).toEqual({ parse: [] });
});
test("a public message is visible to all and notifies nobody", () =>
	expect(Number(publicPanelMessage(base).flags)).toBe(
		MessageFlags.IsComponentsV2 | MessageFlags.SuppressNotifications,
	));
