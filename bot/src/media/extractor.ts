import { type MediaType, tryParseUrl } from "@memeover/shared";
import type { Attachment, Message, PartialMessage } from "discord.js";
import { AttachmentFlags, StickerFormatType } from "discord.js";
import { config } from "../utils/config";
import { isAllowedAndFresh, isCdnUrlExpired } from "./allowlist";
import type { ExtractedMedia } from "./types";

// ─── URL patterns ─────────────────────────────────────────────────────────────

const GIF_PATTERN = /\.(gif)([?#].*)?$/i;
const IMAGE_PATTERN = /\.(png|jpe?g|webp|bmp|svg)([?#].*)?$/i;
const VIDEO_PATTERN = /\.(mp4|webm|mov|mkv|avi)([?#].*)?$/i;
const AUDIO_PATTERN = /\.(mp3|wav|ogg|flac|aac|m4a)([?#].*)?$/i;
const IMGUR_CLIP = /^\/(\w+)\.(?:gif|mp4)$/i;
// GIPHY adds a `v1.…` segment that changes each time the same link is copied.
const GIPHY_CLIP = /^\/media\/(?:v1\.[^/]+\/)?(\w+)\/giphy\.(?:gif|mp4)$/i;

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Normalize a URL to its pathname for dedup purposes.
 * Ignores query params so that `file.mp4?ex=A` and `file.mp4?ex=B`
 * are treated as the same media.
 */
export function urlPathname(url: string): string {
	return tryParseUrl(url)?.pathname ?? url;
}

/** Identifies an imgur or GIPHY clip from the address of its GIF or of its MP4. */
export function clipId(url: string): string | null {
	const parsed = tryParseUrl(url);
	if (!parsed) return null;
	if (parsed.hostname === "i.imgur.com") return IMGUR_CLIP.exec(parsed.pathname)?.[1] ?? null;
	if (/^media\d?\.giphy\.com$/.test(parsed.hostname)) {
		return GIPHY_CLIP.exec(parsed.pathname)?.[1] ?? null;
	}
	return null;
}

export function detectMediaType(url: string): MediaType | null {
	if (GIF_PATTERN.test(url)) return "gif";
	if (IMAGE_PATTERN.test(url)) return "image";
	if (VIDEO_PATTERN.test(url)) return "video";
	if (AUDIO_PATTERN.test(url)) return "audio";
	return null;
}

export const CAPTION_MAX_LENGTH = 140;

export function detectAttachmentMediaType(
	contentType: string | null | undefined,
	url: string,
): MediaType | null {
	const ct = contentType ?? "";
	if (ct.startsWith("image/gif")) return "gif";
	if (ct.startsWith("image/")) return "image";
	if (ct.startsWith("video/")) return "video";
	if (ct.startsWith("audio/")) return "audio";
	return detectMediaType(url);
}

export function normalizeCaption(raw: string | null | undefined): string | undefined {
	const text = raw
		// Line breaks and tabs are control characters too, but they separate words.
		?.replace(/[\t-\r\x85]+/g, " ")
		// Keep emoji joiners when filtering control and unassigned code points.
		.replace(/[\p{Cc}\p{Cn}]/gu, "")
		.trim();
	if (!text) return undefined;
	if (text.length <= CAPTION_MAX_LENGTH) return text;
	// The limit counts UTF-16 units: an emoji across it would leave its first half behind.
	const kept = text.slice(0, CAPTION_MAX_LENGTH).replace(/[\uD800-\uDBFF]$/, "");
	return `${kept.trimEnd()}…`;
}

// ─── Extraction ───────────────────────────────────────────────────────────────

export function extractEmbedMedia(
	embed: Message["embeds"][number],
	now?: number,
): ExtractedMedia | null {
	if (embed.video?.url) {
		if (isAllowedAndFresh(embed.video.url, now)) {
			// Discord exposes animated GIF embeds as `gifv`: the transport is
			// generally MP4/WebM, but the user-facing media type is still GIF.
			const media_type: MediaType = embed.data?.type === "gifv" ? "gif" : "video";
			return { url: embed.video.url, media_type };
		}
		return null;
	}
	if (embed.image?.url) {
		if (isAllowedAndFresh(embed.image.url, now)) {
			const mt = detectMediaType(embed.image.url) ?? "image";
			return { url: embed.image.url, media_type: mt };
		}
		return null;
	}
	if (embed.thumbnail?.url) {
		if (isAllowedAndFresh(embed.thumbnail.url, now)) {
			const mt = detectMediaType(embed.thumbnail.url);
			if (mt) return { url: embed.thumbnail.url, media_type: mt };
		}
	}
	return null;
}

export function extractContentUrlMedia(url: string, now?: number): ExtractedMedia | null {
	const media_type = detectMediaType(url);
	if (!media_type || !isAllowedAndFresh(url, now)) return null;
	return { url, media_type };
}

/** Below this, the original arrives about as fast as a copy Discord has to resize first. */
const MIN_RESIZED_BYTES = 512_000;

/** The dimensions a player needs to ask Discord for a smaller copy of a heavy still image. */
function resizableSize(attachment: Attachment): Pick<ExtractedMedia, "width" | "height"> {
	const { contentType, flags, height, size, width } = attachment;
	if (!config.resizedImages || !width || !height || size < MIN_RESIZED_BYTES) return {};
	if (contentType !== "image/png" && contentType !== "image/jpeg") return {};
	return flags.has(AttachmentFlags.IsAnimated) ? {} : { width, height };
}

/**
 * Extract all media items (images, GIFs, videos, audio) from a Discord message.
 * Checks attachments, embeds, and direct URLs in the message content.
 */
export function extractMedia(message: Message | PartialMessage, now?: number): ExtractedMedia[] {
	const results: ExtractedMedia[] = [];

	for (const attachment of message.attachments.values()) {
		if (isCdnUrlExpired(attachment.url, now)) continue;
		const media_type = detectAttachmentMediaType(attachment.contentType, attachment.url);

		if (media_type) {
			results.push({ url: attachment.url, media_type, ...resizableSize(attachment) });
		}
	}

	const links = ((message.content ?? "").match(/https?:\/\/\S+/g) ?? []).flatMap(
		(url) => extractContentUrlMedia(url, now) ?? [],
	);

	for (const embed of message.embeds) {
		const item = extractEmbedMedia(embed, now);
		if (!item) continue;
		// Discord can preview a GIF link as its MP4, which loses transparency: keep the link itself.
		const clip = clipId(item.url);
		results.push(
			links.find((link) => clip && link.media_type === "gif" && clipId(link.url) === clip) ?? item,
		);
	}

	// Use pathname-based dedup: Discord CDN URLs for the same file may differ
	// only in query params (time-limited tokens).
	let seenPaths: Set<string> | undefined;
	for (const item of links) {
		seenPaths ??= new Set(results.map((result) => urlPathname(result.url)));
		const normalizedPath = urlPathname(item.url);
		if (!seenPaths.has(normalizedPath)) {
			seenPaths.add(normalizedPath);
			results.push(item);
		}
	}

	return results;
}

/**
 * Extract stickers from a Discord message.
 * Lottie stickers (format type 3) are skipped — unsupported format.
 */
export function extractStickers(message: Message | PartialMessage): ExtractedMedia[] {
	const results: ExtractedMedia[] = [];
	for (const sticker of message.stickers.values()) {
		if (sticker.format === StickerFormatType.Lottie) continue;
		results.push({ url: sticker.url, media_type: "sticker" });
	}
	return results;
}

export function extractText(message: Message | PartialMessage): string | undefined {
	return normalizeCaption((message.content ?? "").replace(/https?:\/\/\S+/g, "").trim());
}
