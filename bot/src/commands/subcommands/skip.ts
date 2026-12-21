import type { SkipCurrentMessage } from "@memeover/shared";
import type { ChatInputCommandInteraction } from "discord.js";
import { interactionLocale, t } from "../../i18n";
import { broadcastToGuild } from "../../server";
import { discordRefLogFields, logHash } from "../../utils/log-privacy";
import { logger } from "../../utils/logger";
import { guildRegistry } from "../../utils/registry";
import { store } from "../../utils/store";
import { notConfiguredResponse } from "../connection";
import { infoResponse, successResponse } from "../response-panel";

const log = logger.child({ module: "skip" });

export async function handleSkip(
	interaction: ChatInputCommandInteraction,
	guildId: string,
): Promise<void> {
	const locale = interactionLocale(interaction);
	if (!guildRegistry.isRegistered(guildId)) {
		await interaction.reply(notConfiguredResponse(locale));
		return;
	}

	const memberCount = store.getGuildMembers(guildId).size;
	if (memberCount === 0) {
		await interaction.reply(
			infoResponse(t(locale, "skip.noOverlaysTitle"), t(locale, "skip.noOverlaysDescription")),
		);
		return;
	}

	const message: SkipCurrentMessage = {
		type: "SKIP_CURRENT",
		guild_id: guildId,
		timestamp: Date.now(),
	};
	broadcastToGuild(guildId, message);

	log.info(
		{
			event: "guild_skip",
			...discordRefLogFields({ guildId }),
			actor: logHash(interaction.user?.id),
			recipients: memberCount,
		},
		"Broadcast skip to guild overlays",
	);

	await interaction.reply(
		successResponse(t(locale, "skip.successTitle"), t(locale, "skip.successDescription")),
	);
}
