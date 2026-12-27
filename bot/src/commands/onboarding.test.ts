import { afterEach, expect, test } from "bun:test";
import type {
	ButtonInteraction,
	ChatInputCommandInteraction,
	Interaction,
	InteractionReplyOptions,
} from "discord.js";
import { MessageFlags } from "discord.js";
import { config } from "../utils/config";
import { guildRegistry } from "../utils/registry";
import { handleInteraction } from "./commands";
import { SETUP_BUTTON_ID } from "./onboarding";
import { handleInvite } from "./subcommands/invite";

const guild = "123456789012345677";
afterEach(() => guildRegistry.unregister(guild));

async function pressSetup(options: { allowed?: boolean; locale?: string } = {}) {
	const replies: InteractionReplyOptions[] = [];
	await handleInteraction({
		customId: SETUP_BUTTON_ID,
		guildId: guild,
		locale: options.locale ?? "en-US",
		user: { id: "424242424242424242" },
		memberPermissions: { has: () => options.allowed ?? true },
		isButton: () => true,
		reply: async (reply: InteractionReplyOptions) => replies.push(reply),
	} as unknown as ButtonInteraction as Interaction);
	expect(replies).toHaveLength(1);
	// The reply can carry the server's token: it must never be public.
	expect(Number(replies[0].flags) & MessageFlags.Ephemeral).toBeTruthy();
	return JSON.stringify(replies[0]);
}

test("a manager sets the server up from the button and gets its code", async () => {
	const reply = await pressSetup();
	const cfg = guildRegistry.getConfig(guild);
	expect(cfg?.channel_ids).toEqual([]);
	expect(reply).toContain(cfg?.token as string);
});

test("a member without Manage Server changes nothing and sees no code", async () => {
	const reply = await pressSetup({ allowed: false, locale: "fr" });
	expect(guildRegistry.isRegistered(guild)).toBe(false);
	expect(reply).toContain("Gérer le serveur");

	const token = guildRegistry.register(guild, null);
	expect(await pressSetup({ allowed: false })).not.toContain(token);
});

test("an old button keeps the channels chosen since and shows the same connection", async () => {
	const token = guildRegistry.register(guild, "123456789012345670");
	const before = guildRegistry.getConfig(guild);
	expect(await pressSetup()).toContain(token);
	expect(guildRegistry.getConfig(guild)).toEqual(before);
});

test("invite posts a public card that adds this very bot", async () => {
	const replies: InteractionReplyOptions[] = [];
	await handleInvite({
		locale: "fr",
		reply: async (reply: InteractionReplyOptions) => replies.push(reply),
	} as unknown as ChatInputCommandInteraction);
	expect(Number(replies[0].flags) & MessageFlags.Ephemeral).toBe(0);
	const card = JSON.stringify(replies[0]);
	expect(card).toContain("https://memeover.app/fr/#download");
	expect(card).toContain(`client_id=${config.discordClientId}`);
});
