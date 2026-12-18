import type { MediaEvent, TextEvent } from "@memeover/shared";
import type { Message, PartialMessage } from "discord.js";
import { broadcastToGuild } from "../server";
import { discordRefLogFields, logHash, mediaUrlLogFields } from "../utils/log-privacy";
import { logger } from "../utils/logger";
import { guildRegistry } from "../utils/registry";
import { admitGuildEvent } from "./admission";
import { shouldDispatch } from "./dedup";
import {
	extractContentUrlMedia,
	extractEmbedMedia,
	extractMedia,
	extractStickers,
	extractText,
	urlPathname,
} from "./extractor";
import { classifyMessageSource, sourceField } from "./source";
import type { ExtractedMedia } from "./types";

const log = logger.child({ module: "dispatcher" });

// ─── Author info ──────────────────────────────────────────────────────────────

interface AuthorInfo {
	author_id: string;
	author_username: string;
	author_display_name?: string;
	author_avatar_url: string;
}

/**
 * Resolve the author fields we broadcast. Server (member) avatar takes priority
 * over the global one; display_name is omitted when equal to the username to
 * avoid duplicate rendering in the overlay badge.
 */
function extractAuthorInfo(message: Message | PartialMessage): AuthorInfo | null {
	const author = message.author;
	if (!author) return null;
	const member = message.member;
	const author_username = author.username;
	const memberDisplayName = member?.displayName;
	const author_display_name =
		memberDisplayName && memberDisplayName !== author_username ? memberDisplayName : undefined;
	const author_avatar_url =
		member?.displayAvatarURL({ size: 64 }) ?? author.displayAvatarURL({ size: 64 });
	return {
		author_id: author.id,
		author_username,
		author_display_name,
		author_avatar_url,
	};
}

// ─── Message dispatch ─────────────────────────────────────────────────────────

/**
 * Process a Discord message: extract media/text, then broadcast events
 * to all overlay clients connected to the message's guild.
 *
 * @param message    The Discord message (or partial) to process
 * @param includeText  Whether to extract and attach caption text to events
 * @param resolvedEmbeds  The media selection for a Discord preview-only update
 */
export function dispatchMedia(
	message: Message | PartialMessage,
	includeText: boolean,
	resolvedEmbeds?: ExtractedMedia[],
): void {
	if (!message.guildId || !message.channelId || !message.author) return;

	const guildId = message.guildId;
	const channelId = message.channelId;
	const source = classifyMessageSource(message);

	const verdict = admitGuildEvent({
		channelAllowed: guildRegistry.isChannelAllowed(guildId, channelId),
		config: guildRegistry.getConfig(guildId),
		source,
		now: Date.now(),
		enforceSourcePolicy: true,
	});
	if (verdict === "paused") {
		log.debug(
			{
				event: "paused_drop",
				...discordRefLogFields({ guildId, channelId, messageId: message.id }),
			},
			"Broadcast paused",
		);
		return;
	}
	if (verdict !== "ok") return;

	const msgLog = log.child(discordRefLogFields({ guildId, channelId, messageId: message.id }));
	msgLog.debug({ event: "processing", includeText, source }, "Processing message");

	const authorInfo = extractAuthorInfo(message);
	if (!authorInfo) return;

	const mediaItems = resolvedEmbeds ?? extractMedia(message);
	const activeItems = mediaItems.length > 0 ? mediaItems : extractStickers(message);

	if (activeItems.length === 0 && !includeText) return;

	const text = includeText ? extractText(message) : undefined;

	if (activeItems.length === 0) {
		if (!text) return;
		const event: TextEvent = {
			type: "TEXT",
			guild_id: guildId,
			channel_id: channelId,
			message_id: message.id,
			...authorInfo,
			text,
			timestamp: Date.now(),
			...sourceField(source),
		};
		broadcastToGuild(guildId, event);
		msgLog.info(
			{ event: "broadcast_text", text_length: text.length },
			"Broadcast text-only message",
		);
		return;
	}

	for (const item of activeItems) {
		// Dedup key pairs message_id with the URL pathname (ignoring query params:
		// Discord CDN regenerates the `ex`/`is`/`hm` params on each fetch, so the
		// same file appears as a fresh URL on each messageUpdate).
		const dedupKey = `${message.id}:${urlPathname(item.url)}`;
		if (!shouldDispatch(dedupKey)) {
			msgLog.debug(
				{ event: "dedup_skip", ...mediaUrlLogFields(item.url), dedup_hash: logHash(dedupKey) },
				"Skipping duplicate media broadcast",
			);
			continue;
		}

		const event: MediaEvent = {
			type: "MEDIA",
			guild_id: guildId,
			channel_id: channelId,
			message_id: message.id,
			...authorInfo,
			media_url: item.url,
			media_type: item.media_type,
			text,
			timestamp: Date.now(),
			...sourceField(source),
		};
		broadcastToGuild(guildId, event);
		msgLog.info(
			{ event: "broadcast_media", media_type: item.media_type, ...mediaUrlLogFields(item.url) },
			"Broadcast media event",
		);
	}
}

/**
 * Discord can add previews after creation. Dispatch only newly resolved media, since
 * the ordinary dispatch dedup cache may have expired by the time the preview arrives.
 */
export function dispatchEmbedResolution(
	oldMessage: Message | PartialMessage,
	newMessage: Message | PartialMessage,
): void {
	if (oldMessage.partial || oldMessage.embeds.length > 0 || newMessage.embeds.length === 0) return;

	// Use the original creation time to distinguish links that started out expired
	// from links that expired after they could already have played.
	const knownPaths = new Set(
		extractMedia(oldMessage, oldMessage.createdTimestamp).map(({ url }) => urlPathname(url)),
	);
	for (const url of (newMessage.content ?? "").match(/https?:\/\/\S+/g) ?? []) {
		if (extractContentUrlMedia(url)) knownPaths.add(urlPathname(url));
	}

	const resolved = newMessage.embeds.flatMap((embed) => {
		const item = extractEmbedMedia(embed);
		return item && !knownPaths.has(urlPathname(item.url)) ? [item] : [];
	});
	if (resolved.length > 0) dispatchMedia(newMessage, false, resolved);
}
