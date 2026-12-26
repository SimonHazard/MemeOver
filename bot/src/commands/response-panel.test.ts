import { expect, test } from "bun:test";
import { MessageFlags } from "discord.js";
import { panelResponse, publicPanelMessage } from "./response-panel";

const base = { tone: "info", title: "T" } as const;
test("panels default to ephemeral Components V2 without mentions", () => {
	const panel = panelResponse(base);
	expect(panel.allowedMentions).toEqual({ parse: [] });
});
test("suppressed notifications", () =>
	expect(Number(panelResponse({ ...base, suppressNotifications: true }).flags)).toBe(
		MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral | MessageFlags.SuppressNotifications,
	));
test("public message always removes ephemeral", () =>
	expect(Number(publicPanelMessage({ ...base, ephemeral: true }).flags)).toBe(
		MessageFlags.IsComponentsV2,
	));
