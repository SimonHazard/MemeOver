import { expect, test } from "bun:test";
import { mediaEventToQueueItem, textEventToQueueItem } from "@/shared/media-factory";
import {
	displayTimerMs,
	FROZEN_DOWNLOAD_MS,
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
