import type { DisplayQueueItem, Settings } from "@/shared/types";
export const MEDIA_SAFETY_DELAY_MS = 2_000;
export const EXIT_RECOVERY_MS = 1_000;
/** Longest a synced video or audio may stay once playing; `ended` normally comes first. */
export const SYNCED_MEDIA_MAX_MS = 10 * 60_000;
export const DOWNLOAD_CHECK_MS = 1_000;
/**
 * Silence after which a synced video or audio that ran out of data is given up. TCP doubles the
 * delay between its attempts: after a 10 s outage, data can take a little over 20 s to come back.
 */
export const FROZEN_DOWNLOAD_MS = 25_000;
export type DisplayTimerReason = "started" | "fallback";
export function shouldArmDisplayTimer(
	item: DisplayQueueItem | null,
	syncMediaDuration: boolean,
): boolean {
	return !(
		syncMediaDuration &&
		item?.type === "MEDIA" &&
		(item.media_type === "video" || item.media_type === "audio")
	);
}
export function displayDurationMs(settings: Pick<Settings, "duration">): number {
	return settings.duration * 1_000;
}
/** Synced media that never starts uses the normal duration instead of waiting forever. */
export function displayTimerMs(
	item: DisplayQueueItem | null,
	settings: Pick<Settings, "duration" | "syncMediaDuration">,
	reason: DisplayTimerReason,
): number {
	if (shouldArmDisplayTimer(item, settings.syncMediaDuration) || reason === "fallback") {
		return displayDurationMs(settings);
	}
	return SYNCED_MEDIA_MAX_MS;
}
/**
 * How long a player has been waiting for a download that sends nothing, updated at each check.
 * One that is paused, over, or slow although it has its data does not count. Adding up checks
 * rather than comparing clocks leaves out the time a computer slept.
 */
export function silenceAfterCheck(
	media: Pick<HTMLMediaElement, "paused" | "ended" | "readyState" | "networkState" | "currentTime">,
	previous: { silentMs: number; currentTime: number; receivedData: boolean },
): number {
	const waiting =
		!media.paused &&
		!media.ended &&
		media.readyState < 4 && // HAVE_ENOUGH_DATA; macOS WebKit can wait for data at 3
		media.networkState === 2; // NETWORK_LOADING
	const alive = previous.receivedData || media.currentTime !== previous.currentTime;
	return waiting && !alive ? previous.silentMs + DOWNLOAD_CHECK_MS : 0;
}
export function safetyDelayMs(item: DisplayQueueItem): number {
	return item.type === "TEXT" ? 0 : MEDIA_SAFETY_DELAY_MS;
}
/**
 * Whether the display time would end before this player even if it started now. A shorter one can
 * still wait for a smooth start and be seen whole.
 */
export function shouldStartEarly(
	{
		paused,
		ended,
		loop,
		duration,
	}: Pick<HTMLMediaElement, "paused" | "ended" | "loop" | "duration">,
	leftMs: number,
): boolean {
	return paused && !ended && (loop || duration * 1_000 >= leftMs);
}
export function isSkipRequest(skipVersion: number): boolean {
	return skipVersion !== 0;
}
export function shouldDequeue(current: DisplayQueueItem | null, queueLength: number): boolean {
	return current === null && queueLength > 0;
}
