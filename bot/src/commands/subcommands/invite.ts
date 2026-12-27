import type { ChatInputCommandInteraction } from "discord.js";
import { interactionLocale, t } from "../../i18n";
import { shareButtons } from "../onboarding";
import { panelResponse } from "../response-panel";

/** Posted for the whole channel: the card is meant to be seen and used by other members. */
export async function handleInvite(interaction: ChatInputCommandInteraction): Promise<void> {
	const locale = interactionLocale(interaction);
	await interaction.reply(
		panelResponse({
			tone: "info",
			title: t(locale, "invite.title"),
			description: t(locale, "invite.description"),
			actions: shareButtons(locale),
			ephemeral: false,
		}),
	);
}
