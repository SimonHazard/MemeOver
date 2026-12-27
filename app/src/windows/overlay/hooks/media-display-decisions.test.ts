import { expect, test } from "bun:test";
import { mediaEventToQueueItem, textEventToQueueItem } from "@/shared/media-factory";
import { isVideoBackedGif } from "../media/media-kind";
import {
	coversDisplay,
	DEAD_DOWNLOAD_MS,
	displayTimerMs,
	earlyMediaState,
	FROZEN_DOWNLOAD_MS,
	freshUrl,
	isLoadedForDisplay,
	itemToPreload,
	MEDIA_SAFETY_DELAY_MS,
	SYNCED_MEDIA_MAX_MS,
	safetyDelayMs,
	shouldArmDisplayTimer,
	shouldStartEarly,
	silenceAfterCheck,
} from "./media-display-decisions";

const common = {
	guild_id: "g",
	channel_id: "c",
	message_id: "m",
	author_id: "a",
	author_username: "u",
	author_avatar_url: "",
	timestamp: 1,
};
const text = textEventToQueueItem({ ...common, type: "TEXT", text: "hi" });
test("synced video and audio are always bounded", () => {
	const synced = { duration: 6, syncMediaDuration: true };
	for (const media_type of ["video", "audio"] as const) {
		const item = mediaEventToQueueItem({
			...common,
			type: "MEDIA",
			media_url: "url",
			media_type,
		});
		expect(displayTimerMs(item, synced, "started")).toBe(SYNCED_MEDIA_MAX_MS);
		expect(displayTimerMs(item, synced, "fallback")).toBe(6_000);
		expect(displayTimerMs(item, { ...synced, syncMediaDuration: false }, "started")).toBe(6_000);
	}
	expect(displayTimerMs(text, synced, "started")).toBe(6_000);
});
test("image display decisions", () => {
	const item = mediaEventToQueueItem({
		...common,
		type: "MEDIA",
		media_url: "url",
		media_type: "image",
	});
	expect(shouldArmDisplayTimer(item, true)).toBe(true);
	expect(safetyDelayMs(item)).toBeGreaterThan(0);
});
test("text has no safety delay", () => {
	expect(safetyDelayMs(text)).toBe(0);
});

const waiting = { paused: false, ended: false, readyState: 2, networkState: 2, currentTime: 7 };
/** The silence after each second described, starting from a player that just ran out of data. */
const silence = (seconds: (Partial<typeof waiting> & { receivedData?: boolean })[]) => {
	let previous = { silentMs: 0, currentTime: 7, receivedData: false };
	return seconds.map(({ receivedData = false, ...change }) => {
		const media = { ...waiting, ...change };
		const silentMs = silenceAfterCheck(media, { ...previous, receivedData });
		previous = { silentMs, currentTime: media.currentTime, receivedData: false };
		return silentMs;
	});
};
test("only a player out of data and hearing nothing is getting closer to being given up", () => {
	for (const readyState of [0, 1, 2, 3])
		expect(silence(Array(3).fill({ readyState }))).toEqual([1000, 2000, 3000]);
	for (const alive of [
		{ receivedData: true },
		{ currentTime: 7.1 },
		{ paused: true },
		{ ended: true },
		// It has enough data and still does not move: a slow computer, not a frozen download.
		{ readyState: 4 },
		// Nothing left to download.
		{ networkState: 1 },
	])
		expect(silence([{}, {}, alive])).toEqual([1000, 2000, 0]);
	expect(silence([{}, { receivedData: true }, {}])).toEqual([1000, 0, 1000]);
});
test("a 10 s outage survives the doubled delays of TCP", () => {
	const firstRetryMs = 300;
	expect(FROZEN_DOWNLOAD_MS).toBeGreaterThan(2 * 10_000 + firstRetryMs);
	expect(FROZEN_DOWNLOAD_MS).toBeLessThan(SYNCED_MEDIA_MAX_MS);
});
test("a player starts early only when the display time would cut it", () => {
	const held = { paused: true, ended: false, loop: false, duration: 10 };
	expect(shouldStartEarly(held, 6_000)).toBe(true);
	expect(shouldStartEarly(held, 10_000)).toBe(true);
	// Still time for a smooth start and the whole video.
	expect(shouldStartEarly(held, 10_001)).toBe(false);
	expect(shouldStartEarly({ ...held, loop: true }, 60_000)).toBe(true);
	expect(shouldStartEarly({ ...held, duration: Number.POSITIVE_INFINITY }, 60_000)).toBe(true);
	// Its length has not been downloaded yet.
	expect(shouldStartEarly({ ...held, duration: Number.NaN }, 6_000)).toBe(false);
	expect(shouldStartEarly({ ...held, paused: false }, 6_000)).toBe(false);
	expect(shouldStartEarly({ ...held, ended: true }, 6_000)).toBe(false);
});

const image = (id: string) => ({
	...mediaEventToQueueItem({ ...common, type: "MEDIA", media_url: id, media_type: "image" }),
	queueId: id,
});
test("only the head of the queue preloads, and only once the current media has loaded", () => {
	const [a, b, c] = ["a", "b", "c"].map(image);
	const idle = { current: a, loadedId: null, preloadingId: null, failedId: null };
	expect(itemToPreload([b, c], idle)).toBeNull();
	expect(itemToPreload([b, c], { ...idle, loadedId: "a" })).toBe(b);
	expect(itemToPreload([], { ...idle, loadedId: "a" })).toBeNull();
	expect(itemToPreload([text, c], { ...idle, loadedId: "a" })).toBeNull();
	// A message downloads nothing.
	expect(itemToPreload([b, c], { ...idle, current: text })).toBe(b);
	// Nothing on screen: the head is about to be shown, or held by a pause.
	expect(itemToPreload([b, c], { ...idle, current: null, loadedId: "a" })).toBeNull();
	expect(itemToPreload([b, c], { ...idle, current: null, preloadingId: "b" })).toBe(b);
	// Cleared, skipped or muted while it loads: the new head waits like any other.
	expect(itemToPreload([c], { ...idle, preloadingId: "b" })).toBeNull();
	expect(itemToPreload([b, c], { ...idle, loadedId: "a", failedId: "b" })).toBeNull();
	expect(itemToPreload([b, c], { ...idle, preloadingId: "b", failedId: "b" })).toBeNull();
});
test("a playing media frees the connection once it holds its whole display time", () => {
	const video = (end: number, { duration = 15, networkState = 2, paused = false } = {}) => ({
		paused,
		networkState,
		duration,
		buffered: { length: end ? 1 : 0, start: () => 0, end: () => end },
	});
	expect(isLoadedForDisplay(video(0), 6_000)).toBe(false);
	expect(isLoadedForDisplay(video(5.9), 6_000)).toBe(false);
	expect(isLoadedForDisplay(video(6), 6_000)).toBe(true);
	expect(isLoadedForDisplay(video(6, { paused: true }), 6_000)).toBe(false);
	// Shorter than the display time: it loops, or leaves at its end.
	expect(isLoadedForDisplay(video(3, { duration: 3 }), 6_000)).toBe(true);
	expect(isLoadedForDisplay(video(6), SYNCED_MEDIA_MAX_MS)).toBe(false);
	expect(isLoadedForDisplay(video(6, { networkState: 1 }), SYNCED_MEDIA_MAX_MS)).toBe(true);
	expect(isLoadedForDisplay(video(6, { duration: Number.NaN }), 6_000)).toBe(false);
	expect(isLoadedForDisplay({ complete: false }, 6_000)).toBe(false);
	expect(isLoadedForDisplay({ complete: true }, 6_000)).toBe(true);
});
test("a waiting player holds enough once its whole display time is buffered", () => {
	const video = (end: number, duration = 30) => ({
		duration,
		buffered: { length: end ? 1 : 0, start: () => 0, end: () => end },
	});
	expect(coversDisplay(video(0), 6_000)).toBe(false);
	expect(coversDisplay(video(5.9), 6_000)).toBe(false);
	expect(coversDisplay(video(6), 6_000)).toBe(true);
	expect(coversDisplay(video(3, 3), 6_000)).toBe(true);
	expect(coversDisplay(video(6), SYNCED_MEDIA_MAX_MS)).toBe(false);
	expect(coversDisplay(video(6, Number.NaN), 6_000)).toBe(false);
});
const waited = { silentMs: DEAD_DOWNLOAD_MS, earlyMs: 6_000, shownMs: 0, displayMs: 6_000 };
const waitedLess = { ...waited, silentMs: DEAD_DOWNLOAD_MS - 1 };
test("an image that loaded early gets a second download only if that cannot delay it", () => {
	const image = { complete: false, naturalHeight: 0 };
	expect(earlyMediaState({ ...image, complete: true }, waited)).toBe("started");
	expect(earlyMediaState(image, waitedLess)).toBe("waiting");
	expect(earlyMediaState(image, waited)).toBe("dead");

	const partial = { complete: false, naturalHeight: 9 };
	const slot = MEDIA_SAFETY_DELAY_MS + waited.displayMs;
	expect(earlyMediaState(partial, waited)).toBe("stuck");
	expect(earlyMediaState(partial, { ...waited, earlyMs: slot / 2 })).toBe("stuck");
	expect(earlyMediaState(partial, { ...waited, earlyMs: slot / 2 - 1 })).toBe("waiting");
	// The rest of a healthy one, on half the connection from the second download on, against the
	// whole file from its turn on.
	for (let earlyMs = 0; earlyMs <= slot; earlyMs += 500) {
		let shownMs = 0;
		while (earlyMediaState(partial, { ...waited, earlyMs, shownMs }) === "waiting") shownMs += 250;
		expect(earlyMs + shownMs + (slot - shownMs) / 2).toBeGreaterThanOrEqual(slot);
	}
});
test("a player that loaded early starts on its turn, unless its download stopped", () => {
	const video = {
		currentTime: 0,
		paused: true,
		readyState: 4,
		networkState: 2,
		duration: 30,
		buffered: { length: 1, start: () => 0, end: () => 3 },
	};
	expect(earlyMediaState(video, waitedLess)).toBe("ready");
	expect(earlyMediaState({ ...video, paused: false, currentTime: 0.1 }, waited)).toBe("started");
	expect(earlyMediaState({ ...video, readyState: 2 }, waitedLess)).toBe("waiting");
	expect(earlyMediaState({ ...video, readyState: 2 }, waited)).toBe("dead");
	expect(earlyMediaState({ ...video, paused: false, readyState: 0 }, waited)).toBe("dead");
	// Three seconds of a longer time on screen: it would freeze there.
	expect(earlyMediaState(video, waited)).toBe("dead");
	expect(earlyMediaState(video, { ...waited, displayMs: 3_000 })).toBe("ready");
	// The browser stopped by itself.
	expect(earlyMediaState({ ...video, networkState: 1 }, waited)).toBe("ready");
});
test("a download that starts over keeps the signature of its link", () => {
	expect(freshUrl("https://a.test/b.png")).toBe("https://a.test/b.png?");
	expect(freshUrl("https://a.test/b.png?ex=1&hm=2")).toBe("https://a.test/b.png?ex=1&hm=2&");
	expect(isVideoBackedGif("gif", freshUrl("https://a.test/b.mp4"))).toBe(true);
});
