import type {
	DisplayQueueItem,
	EnabledTypes,
	OverlayMonitor,
	QueueItemSummary,
	WsStatus,
} from "@/shared/types";

export function statusVariant(
	status: WsStatus,
): "default" | "secondary" | "destructive" | "outline" {
	switch (status) {
		case "connected":
			return "default";
		case "connecting":
			return "secondary";
		case "error":
			return "destructive";
		case "disconnected":
			return "outline";
	}
}

export function sameMonitorPosition(a: OverlayMonitor, b: OverlayMonitor): boolean {
	return a.x === b.x && a.y === b.y;
}

const graphemes = typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : undefined;

/** First letter of a name for an avatar placeholder. An emoji stays whole. */
export function nameInitial(name: string): string {
	const first = graphemes?.segment(name).containing(0)?.segment ?? Array.from(name)[0] ?? "";
	return first.toUpperCase();
}

/** `language` is the one chosen in the app: the computer may use another. */
export function formatTime(timestamp: number, language: string): string {
	return new Date(timestamp).toLocaleTimeString(language, {
		hour: "2-digit",
		minute: "2-digit",
	});
}

export function formatDate(timestamp: number, language: string): string {
	return new Date(timestamp).toLocaleDateString(language, {
		day: "numeric",
		month: "short",
	});
}

export function toQueueItemSummary(item: DisplayQueueItem): QueueItemSummary {
	const anonymous = item.type === "MEDIA" && item.anonymous === true;
	const authorName = anonymous ? "" : (item.author_display_name ?? item.author_username);
	const rawCaption = item.text?.trim();
	return {
		queueId: item.queueId,
		type: item.type,
		mediaType: item.type === "MEDIA" ? item.media_type : undefined,
		authorName,
		anonymous: anonymous || undefined,
		caption: rawCaption ? rawCaption.slice(0, 80) : undefined,
	};
}

export type TextSegment =
	| { kind: "text"; value: string; offset: number }
	| { kind: "emoji"; id: string; name: string; animated: boolean; offset: number };

const INLINE_EMOJI_RE = /<(a?):(\w+):(\d+)>/g;

/** Build a Discord CDN URL for a custom emoji. No expiry — emoji assets are permanent. */
export function emojiUrl(id: string, animated: boolean): string {
	if (!/^\d+$/.test(id)) return "";
	return `https://cdn.discordapp.com/emojis/${encodeURIComponent(id)}.${animated ? "gif" : "webp"}`;
}

export function parseInlineEmojis(text: string): TextSegment[] {
	const segments: TextSegment[] = [];
	let lastIndex = 0;

	for (const match of text.matchAll(INLINE_EMOJI_RE)) {
		const matchStart = match.index;
		if (matchStart > lastIndex) {
			segments.push({ kind: "text", value: text.slice(lastIndex, matchStart), offset: lastIndex });
		}
		segments.push({
			kind: "emoji",
			id: match[3],
			name: match[2],
			animated: match[1] === "a",
			offset: matchStart,
		});
		lastIndex = matchStart + match[0].length;
	}

	if (lastIndex < text.length) {
		segments.push({ kind: "text", value: text.slice(lastIndex), offset: lastIndex });
	}

	return segments;
}

export function enabledTypesToList(et: EnabledTypes): string[] {
	return (Object.keys(et) as Array<keyof EnabledTypes>).filter((k) => et[k]);
}

export function listToEnabledTypes(list: string[]): EnabledTypes {
	const result: EnabledTypes = {
		image: false,
		gif: false,
		video: false,
		audio: false,
		text: false,
		sticker: false,
	};
	for (const v of list) {
		if (v in result) result[v as keyof EnabledTypes] = true;
	}
	return result;
}
