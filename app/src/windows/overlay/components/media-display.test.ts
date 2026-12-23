import { describe, expect, test } from "bun:test";
import { CLASSIC_LOOK, SURPRISE_LOOK } from "@/shared/built-in-profiles";
import { DEFAULT_SETTINGS } from "@/shared/types";
import { isVideoBackedGif } from "./media-display";
import { stageLayout } from "./media-stage";

describe("video-backed GIF detection", () => {
	test("recognizes Discord gifv transports", () => {
		expect(isVideoBackedGif("gif", "https://static.klipy.com/reaction.mp4")).toBe(true);
		expect(isVideoBackedGif("gif", "https://media.tenor.com/reaction.webm?token=1")).toBe(true);
	});

	test("does not change regular GIFs or videos", () => {
		expect(isVideoBackedGif("gif", "https://static.klipy.com/reaction.gif")).toBe(false);
		expect(isVideoBackedGif("video", "https://cdn.discordapp.com/video.mp4")).toBe(false);
	});
});

describe("media height fits the screen", () => {
	const badge = { ...DEFAULT_SETTINGS, ...CLASSIC_LOOK, mediaSize: 90 };
	const badgeSize = "clamp(12px, 1.5vmin, 22px)";
	const height = (settings: typeof DEFAULT_SETTINGS, item = {}) =>
		stageLayout(settings, item).maxHeight;

	test("reserves room for the author badge above the media", () => {
		expect(height(badge)).toBe(
			`min(90vmin, (100vh - 4rem) - 0px - 1 * 0.5rem - 2.1 * ${badgeSize} - 0px)`,
		);
	});

	test("a hidden or anonymous author only leaves the screen margin", () => {
		const alone =
			"min(90vmin, (100vh - 4rem) - 0px - 0 * 0.5rem - 0 * clamp(12px, 1.5vmin, 22px) - 0px)";
		expect(height(badge, { anonymous: true })).toBe(alone);
		expect(height({ ...badge, nameVisible: false, avatarVisible: false })).toBe(alone);
	});

	test("counts the background padding, border and a two-line caption outside the media", () => {
		const framed = {
			...badge,
			bgEnabled: true,
			bgPadding: 16,
			bgBorderWidth: 2,
			textPosition: "below" as const,
			textSize: 24,
		};
		// 2 × (16 + 2) background, then one gap under the badge and one over the caption
		expect(height(framed, { text: "Hello" })).toBe(
			`min(90vmin, (100vh - 4rem) - 36px - 2 * 0.5rem - 2.1 * ${badgeSize} - 2.8 * 24px)`,
		);
		expect(height({ ...framed, captionVisible: false }, { text: "Hello" })).toContain("- 0px)");
	});

	test("a larger name or avatar takes more room in both author styles", () => {
		for (const look of [SURPRISE_LOOK, CLASSIC_LOOK]) {
			const settings = { ...DEFAULT_SETTINGS, ...look };
			for (const change of [{ nameSize: 300 }, { avatarSize: 200 }]) {
				expect(height({ ...settings, ...change })).not.toBe(height(settings));
			}
		}
	});
});
