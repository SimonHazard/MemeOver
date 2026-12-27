import type { DirectMeme, MediaEvent, Person, TextEvent } from "@memeover/shared";
import { isAllowedAndFresh } from "./allowlist";
import { normalizeCaption } from "./extractor";

/**
 * Builds the event one person receives from another. The sender is always the author: the app could
 * claim anyone wrote the original, and muting the sender has to stop what they send.
 */
export function directEvent(
	guildId: string,
	sender: Person,
	meme: DirectMeme,
	now = Date.now(),
): MediaEvent | TextEvent | "media_unavailable" | "invalid_request" {
	const text = normalizeCaption(meme.text);
	const common = {
		guild_id: guildId,
		channel_id: "direct",
		message_id: `direct:${crypto.randomUUID()}`,
		author_id: sender.id,
		author_username: sender.name,
		author_avatar_url: sender.avatar_url,
		timestamp: now,
		direct: true,
	};
	if (meme.type === "TEXT") return text ? { ...common, type: "TEXT", text } : "invalid_request";
	if (!isAllowedAndFresh(meme.media_url, now)) return "media_unavailable";
	return {
		...common,
		type: "MEDIA",
		media_url: meme.media_url,
		media_type: meme.media_type,
		width: meme.width,
		height: meme.height,
		text,
	};
}
