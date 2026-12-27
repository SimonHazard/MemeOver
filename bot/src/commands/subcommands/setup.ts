import {
	type ButtonInteraction,
	type ChatInputCommandInteraction,
	PermissionFlagsBits,
} from "discord.js";
import { interactionLocale, t } from "../../i18n";
import { discordRefLogFields, logHash } from "../../utils/log-privacy";
import { logger } from "../../utils/logger";
import { schedulePresenceRefresh } from "../../utils/presence";
import { guildRegistry } from "../../utils/registry";
import { isWatchableChannelType } from "../../utils/watchable-channels";
import { connectionResponse } from "../connection";
import { errorResponse } from "../response-panel";

const log = logger.child({ module: "setup" });

async function register(
	interaction: ChatInputCommandInteraction | ButtonInteraction,
	guildId: string,
	channelId: string | null,
): Promise<void> {
	const locale = interactionLocale(interaction);
	const isUpdate = guildRegistry.isRegistered(guildId);
	const token = guildRegistry.register(guildId, channelId);
	log.info(
		{
			event: "admin_setup",
			...discordRefLogFields({ guildId, channelId }),
			actor: logHash(interaction.user?.id),
		},
		"Guild registered",
	);
	schedulePresenceRefresh();

	const cfg = guildRegistry.getConfig(guildId);

	await interaction.reply(
		connectionResponse({
			tone: "success",
			title: t(locale, isUpdate ? "setup.updatedTitle" : "setup.configuredTitle"),
			description: t(locale, "setup.description"),
			guildId,
			token,
			locale,
			config: cfg ?? { channel_ids: [], allow_bot_app_sources: false },
		}),
	);
}

export async function handleSetup(
	interaction: ChatInputCommandInteraction,
	guildId: string,
): Promise<void> {
	const channel = interaction.options.getChannel("channel");
	// Discord clients can still offer every channel until they refresh the command.
	if (channel && !isWatchableChannelType(channel.type)) {
		const locale = interactionLocale(interaction);
		await interaction.reply(
			errorResponse(
				t(locale, "setup.unsupportedChannelTitle"),
				t(locale, "setup.unsupportedChannelDescription"),
			),
		);
		return;
	}
	// null → watch all channels; string → add this specific channel to the list
	await register(interaction, guildId, channel?.id ?? null);
}

/**
 * The button stays in the channel for good. On a server set up since, it only shows the connection:
 * registering again without a channel would replace the chosen channels with all of them.
 */
export async function handleSetupButton(interaction: ButtonInteraction): Promise<void> {
	const locale = interactionLocale(interaction);
	const { guildId } = interaction;
	if (!guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
		await interaction.reply(
			errorResponse(
				t(locale, "common.permissionDeniedTitle"),
				t(locale, "welcome.managerOnlyDescription"),
			),
		);
		return;
	}

	const cfg = guildRegistry.getConfig(guildId);
	if (!cfg) {
		await register(interaction, guildId, null);
		return;
	}
	await interaction.reply(
		connectionResponse({
			tone: "info",
			title: t(locale, "welcome.alreadyConfiguredTitle"),
			guildId,
			token: cfg.token,
			locale,
			config: cfg,
		}),
	);
}
