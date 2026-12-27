import { createDiscordInviteUrl } from "@memeover/shared";
import { ButtonBuilder, ButtonStyle, type MessageCreateOptions } from "discord.js";
import { type BotLocale, t } from "../i18n";
import { config } from "../utils/config";
import { publicPanelMessage } from "./response-panel";

/** Not tied to the member who triggered it: any manager may press it, long after it was posted. */
export const SETUP_BUTTON_ID = "memeover:setup";

const DOWNLOAD_URL: Record<BotLocale, string> = {
	en: "https://memeover.app/#download",
	fr: "https://memeover.app/fr/#download",
};

export function setupButton(label: string): ButtonBuilder {
	return new ButtonBuilder()
		.setCustomId(SETUP_BUTTON_ID)
		.setLabel(label)
		.setStyle(ButtonStyle.Primary);
}

function downloadButton(locale: BotLocale): ButtonBuilder {
	return new ButtonBuilder()
		.setStyle(ButtonStyle.Link)
		.setURL(DOWNLOAD_URL[locale])
		.setLabel(t(locale, "invite.downloadButton"));
}

/** A self-hosted bot invites itself, not the official one. */
export function shareButtons(locale: BotLocale): ButtonBuilder[] {
	const inviteUrl = createDiscordInviteUrl(config.discordClientId, false, { integrationType: 0 });
	const download = downloadButton(locale);
	if (!inviteUrl) return [download];
	return [
		new ButtonBuilder()
			.setStyle(ButtonStyle.Link)
			.setURL(inviteUrl)
			.setLabel(t(locale, "invite.addButton")),
		download,
	];
}

export function welcomeMessage(locale: BotLocale): MessageCreateOptions {
	return publicPanelMessage({
		tone: "success",
		title: t(locale, "welcome.title"),
		description: t(locale, "welcome.description"),
		blocks: [t(locale, "welcome.steps"), t(locale, "welcome.channels")],
		actions: [setupButton(t(locale, "welcome.setupButton")), downloadButton(locale)],
		suppressNotifications: true,
	});
}
