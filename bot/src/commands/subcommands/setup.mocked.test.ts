import { afterEach, expect, mock, test } from "bun:test";
import { buildConnectionCode } from "@memeover/shared";
import {
	ChannelType,
	type ChatInputCommandInteraction,
	type InteractionReplyOptions,
} from "discord.js";
import { t } from "../../i18n";
import { config } from "../../utils/config";
import { componentsToJson } from "../response-panel";

mock.module("../../server", () => ({ broadcastToGuild: () => {}, evictGuild: () => 0 }));
const { guildRegistry } = await import("../../utils/registry");
const { memeover } = await import("../commands");
const { handleSetup } = await import("./setup");
const guild = "123456789012345691";
const channel = "123456789012345692";
afterEach(() => {
	guildRegistry.unregister(guild);
});
function setupInteraction(picked: { id: string; type: ChannelType } | null) {
	const replies: InteractionReplyOptions[] = [];
	const interaction = {
		locale: "en-US",
		user: { id: "123456789012345693" },
		options: { getChannel: () => picked },
		reply: async (response: InteractionReplyOptions) => {
			replies.push(response);
		},
	} as unknown as ChatInputCommandInteraction;
	return { interaction, replies };
}

for (const watched of [channel, null]) {
	test(`setup registers and replies with the connection code (${watched ? "one channel" : "all channels"})`, async () => {
		const { interaction, replies } = setupInteraction(
			watched ? { id: watched, type: ChannelType.GuildText } : null,
		);
		await handleSetup(interaction, guild);
		const cfg = guildRegistry.getConfig(guild);
		expect(cfg?.channel_ids).toEqual(watched ? [watched] : []);
		expect(replies).toHaveLength(1);
		const code = buildConnectionCode({
			guildId: guild,
			token: cfg?.token ?? "",
			wsUrl: config.publicWsUrl,
		});
		const panels = componentsToJson(replies[0]) as { components: { content?: string }[] }[];
		expect(
			panels[0].components.some((component) => component.content?.includes(`\n${code}\n`)),
		).toBe(true);
	});
}

// A message carries the id of its own channel or thread, never the id of what contains it.
const CONTAINERS = [ChannelType.GuildCategory, ChannelType.GuildForum, ChannelType.GuildMedia];

test("setup refuses a category or a forum and keeps watching the same channels", async () => {
	guildRegistry.register(guild, null);
	for (const type of CONTAINERS) {
		const { interaction, replies } = setupInteraction({ id: "123456789012345694", type });
		await handleSetup(interaction, guild);
		expect(guildRegistry.isChannelAllowed(guild, channel)).toBe(true);
		expect(JSON.stringify(componentsToJson(replies[0]))).toContain(
			t("en", "setup.unsupportedChannelTitle"),
		);
	}
});

test("Discord only offers channels whose messages can be watched", () => {
	const setup = memeover.toJSON().options?.find((option) => option.name === "setup") as {
		options: { channel_types?: ChannelType[] }[];
	};
	const offered = setup.options[0].channel_types ?? [];
	expect(offered).toContain(ChannelType.GuildText);
	expect(offered).toContain(ChannelType.PublicThread);
	expect(offered.filter((type) => CONTAINERS.includes(type))).toEqual([]);
});
