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
type LoadingMedia =
	| Pick<HTMLImageElement, "complete">
	| Pick<HTMLMediaElement, "paused" | "networkState" | "buffered" | "duration">;
export function coversDisplay(
	{ buffered, duration }: Pick<HTMLMediaElement, "buffered" | "duration">,
	displayMs: number,
): boolean {
	const end = buffered.length > 0 ? buffered.end(buffered.length - 1) : 0;
	return end >= Math.min(duration, displayMs / 1_000);
}
/** It has started and holds enough for its whole time on screen: the next one can use the connection. */
export function isLoadedForDisplay(media: LoadingMedia, displayMs: number): boolean {
	if ("complete" in media) return media.complete;
	// NETWORK_IDLE: complete, or the browser has buffered as much as it wants for now.
	return !media.paused && (media.networkState === 1 || coversDisplay(media, displayMs));
}
type EarlyMedia =
	| Pick<HTMLImageElement, "complete" | "naturalHeight">
	| Pick<
			HTMLMediaElement,
			"currentTime" | "paused" | "readyState" | "networkState" | "buffered" | "duration"
	  >;
/** Silence after which a download is given up, as long as the wait for a media that never starts. */
export const DEAD_DOWNLOAD_MS = MEDIA_SAFETY_DELAY_MS;
/**
 * How a media that loaded before its turn is doing once on screen.
 * `ready`: it should be playing.
 * `dead`: a new download, as if it had never been tried, has better chances.
 * `stuck`: maybe. Nothing tells an image that stopped halfway from a slow one, so the two have to
 * share the connection. Half of it from there on still beats, all along its time on screen, a
 * download that would have begun on its turn.
 */
export function earlyMediaState(
	media: EarlyMedia,
	{
		silentMs,
		earlyMs,
		shownMs,
		displayMs,
	}: { silentMs: number; earlyMs: number; shownMs: number; displayMs: number },
): "started" | "ready" | "waiting" | "stuck" | "dead" {
	const silent = silentMs >= DEAD_DOWNLOAD_MS;
	if ("complete" in media) {
		if (media.complete) return "started";
		if (media.naturalHeight > 0)
			return 2 * earlyMs + shownMs >= MEDIA_SAFETY_DELAY_MS + displayMs ? "stuck" : "waiting";
	} else {
		if (media.currentTime > 0) return "started";
		// NETWORK_LOADING: the browser wants more and gets nothing. It would freeze midway.
		if (silent && media.networkState === 2 && !coversDisplay(media, displayMs)) return "dead";
		if (media.paused && media.readyState === 4) return "ready";
	}
	return silent ? "dead" : "waiting";
}
/**
 * The same file at an address the browser has not met. WebKit cannot cancel an image, and hands its
 * stuck download to any other image with the same address, `#` aside.
 */
export function freshUrl(url: string): string {
	return url + (url.includes("?") ? "&" : "?");
}
/** The waiting item to load out of sight. It starts only once the media on screen has loaded. */
export function itemToPreload(
	queue: readonly DisplayQueueItem[],
	{
		current,
		loadedId,
		preloadingId,
		failedId,
	}: {
		current: DisplayQueueItem | null;
		loadedId: string | null;
		preloadingId: string | null;
		failedId: string | null;
	},
): DisplayQueueItem | null {
	const next = queue[0];
	// One that failed loads again when its turn comes, as if it had never been tried.
	if (next?.type !== "MEDIA" || next.queueId === failedId) return null;
	// Kept while `current` is null between two items: it is about to be shown.
	if (next.queueId === preloadingId) return next;
	return current?.type === "TEXT" || (current && current.queueId === loadedId) ? next : null;
}
