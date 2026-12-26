import { expect, test } from "bun:test";
import { mediaEventToQueueItem, textEventToQueueItem } from "@/shared/media-factory";
import {
	displayTimerMs,
	SYNCED_MEDIA_MAX_MS,
	safetyDelayMs,
	shouldArmDisplayTimer,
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
