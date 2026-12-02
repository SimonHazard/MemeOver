import { getCdnUrlExpiresAt, isDiscordCdnUrl } from "@memeover/shared";
import type { DisplayQueueItem } from "./types";
export function getMediaExpiresAt(item: DisplayQueueItem): number | undefined {
	return item.type === "MEDIA" && isDiscordCdnUrl(item.media_url)
		? getCdnUrlExpiresAt(item.media_url)
		: undefined;
}
export function isMediaExpired(item: DisplayQueueItem, now: number): boolean {
	const expiresAt = getMediaExpiresAt(item);
	return expiresAt !== undefined && expiresAt < now;
}
export function purgeExpired<T extends DisplayQueueItem>(
	items: T[],
	now: number,
): { kept: T[]; removed: number } {
	const kept = items.filter((item) => !isMediaExpired(item, now));
	return { kept, removed: items.length - kept.length };
}
export function toReplayItem(
	item: DisplayQueueItem & { recordedAt?: number },
	newQueueId: string,
): DisplayQueueItem {
	const { recordedAt: _recordedAt, ...display } = item;
	return { ...display, queueId: newQueueId, replayOf: item.queueId };
}
export function shouldLogToHistory(item: DisplayQueueItem): boolean {
	// Twitch chat content is displayed, never stored.
	return !item.replayOf && item.origin !== "twitch";
}
