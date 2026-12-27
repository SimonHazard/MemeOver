import { ChannelType, type Guild, PermissionFlagsBits } from "discord.js";
import { welcomeMessage } from "../commands/onboarding";
import { resolveBotLocale } from "../i18n";
import { discordRefLogFields } from "./log-privacy";
import { logger } from "./logger";

const log = logger.child({ module: "welcome" });

const REQUIRED_PERMISSIONS = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];
/** Refusals count towards Discord's limit on invalid requests, so do not walk a whole server. */
const MAX_ATTEMPTS = 3;

/** The channel where Discord greets new members first, then text channels from top to bottom. */
function welcomeChannels(guild: Guild) {
	const { me } = guild.members;
	return [...guild.channels.cache.values()]
		.filter((channel) => channel.type === ChannelType.GuildText)
		.filter(
			(channel) =>
				channel.id !== guild.rulesChannelId &&
				(!me || channel.permissionsFor(me).has(REQUIRED_PERMISSIONS)),
		)
		.sort(
			(a, b) =>
				Number(b.id === guild.systemChannelId) - Number(a.id === guild.systemChannelId) ||
				a.rawPosition - b.rawPosition,
		)
		.slice(0, MAX_ATTEMPTS);
}

/** Tells a server that has just added the bot what to do next. Never rejects. */
export async function postWelcome(guild: Guild): Promise<void> {
	const refs = discordRefLogFields({ guildId: guild.id });
	try {
		const message = welcomeMessage(resolveBotLocale(guild.preferredLocale));
		for (const channel of welcomeChannels(guild)) {
			try {
				await channel.send(message);
				log.info({ event: "welcome_posted", ...refs }, "Welcome message posted");
				return;
			} catch (err) {
				log.warn({ event: "welcome_send_failed", err, ...refs }, "Failed to send welcome message");
			}
		}
		log.warn({ event: "welcome_unposted", ...refs }, "No channel accepts the welcome message");
	} catch (err) {
		log.error({ event: "welcome_failed", err, ...refs }, "Could not prepare the welcome message");
	}
}
