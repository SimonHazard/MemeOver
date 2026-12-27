import { describe, expect, test } from "bun:test";
import { AttachmentFlags, AttachmentFlagsBitField, type Message } from "discord.js";
import { config } from "../utils/config";
import { ALLOWED_MEDIA_HOSTS } from "./allowlist";
import {
	CAPTION_MAX_LENGTH,
	detectAttachmentMediaType,
	detectMediaType,
	extractMedia,
	extractStickers,
	extractText,
	normalizeCaption,
} from "./extractor";

function makeMessage({
	content = "",
	embeds = [],
}: {
	content?: string;
	embeds?: Array<Record<string, unknown>>;
}): Message {
	return {
		attachments: new Map(),
		content,
		embeds,
		stickers: new Map(),
	} as unknown as Message;
}

describe("GIF extraction", () => {
	test("resolves a KLIPY GIF page message once its static2 gifv embed arrives", () => {
		const pageUrl = "https://klipy.com/gifs/example-loop";
		const mp4Url = "https://static2.klipy.com/ii/example/loop.mp4";
		const thumbUrl = "https://static2.klipy.com/ii/example/loop.webp";
		const message = makeMessage({
			content: pageUrl,
			embeds: [
				{
					data: { type: "gifv" },
					url: pageUrl,
					video: { url: mp4Url },
					thumbnail: { url: thumbUrl },
				},
			],
		});

		expect(extractMedia(makeMessage({ content: pageUrl }))).toEqual([]);
		expect(extractMedia(message)).toEqual([{ url: mp4Url, media_type: "gif" }]);
	});

	test("keeps ordinary video embeds in the video category", () => {
		const url = "https://cdn.discordapp.com/attachments/example/video.mp4";
		const message = makeMessage({
			embeds: [{ data: { type: "video" }, video: { url } }],
		});

		expect(extractMedia(message)).toEqual([{ url, media_type: "video" }]);
	});
});

describe("desktop CSP", () => {
	test("allows every direct-media host accepted by the bot", async () => {
		const config = await Bun.file(
			new URL("../../../app/src-tauri/tauri.conf.json", import.meta.url),
		).json();
		const csp = config.app.security.csp as string;

		for (const host of ALLOWED_MEDIA_HOSTS) {
			expect(csp).toContain(`https://${host}`);
		}
	});
});

for (const [ext, type] of [
	["gif", "gif"],
	["PNG", "image"],
	["jpg", "image"],
	["jpeg", "image"],
	["webp", "image"],
	["bmp", "image"],
	["svg", "image"],
	["mp4", "video"],
	["webm", "video"],
	["mov", "video"],
	["mkv", "video"],
	["avi", "video"],
	["mp3", "audio"],
	["wav", "audio"],
	["ogg", "audio"],
	["flac", "audio"],
	["aac", "audio"],
	["m4a", "audio"],
	["unknown", null],
] as const)
	test(`extension ${ext}`, () =>
		expect(detectMediaType(`https://cdn.discordapp.com/a.${ext}?q=1`)).toBe(type));
for (const [contentType, ext, type] of [
	["image/png", "bin", "image"],
	["video/mp4", "bin", "video"],
	["audio/ogg", "bin", "audio"],
	["application/octet-stream", "mp3", "audio"],
] as const)
	test(`attachment ${contentType}`, () => {
		const message = makeMessage({});
		const url = `https://cdn.discordapp.com/a.${ext}`;
		message.attachments = new Map([
			["a", { url, contentType }],
		]) as unknown as Message["attachments"];
		expect(extractMedia(message)).toEqual([{ url, media_type: type }]);
	});
test("expired attachment skipped", () => {
	const message = makeMessage({});
	message.attachments = new Map([
		["a", { url: "https://cdn.discordapp.com/a.png?ex=1", contentType: "image/png" }],
	]) as unknown as Message["attachments"];
	expect(extractMedia(message)).toEqual([]);
});
test("extensionless embed image on an allowed host retained, thumbnail skipped", () => {
	expect(
		extractMedia(
			makeMessage({
				embeds: [
					{ image: { url: "https://media.tenor.com/image" } },
					{ thumbnail: { url: "https://media.tenor.com/thumb" } },
				],
			}),
		),
	).toEqual([{ url: "https://media.tenor.com/image", media_type: "image" }]);
});
test("embeds on hosts outside the allowlist are never relayed", () => {
	expect(
		extractMedia(
			makeMessage({
				embeds: [
					{ data: { type: "video" }, video: { url: "https://example.test/clip.mp4" } },
					{ image: { url: "https://example.test/preview.png" } },
					{ thumbnail: { url: "https://example.test/thumb.png" } },
				],
			}),
		),
	).toEqual([]);
});
test("unknown content host rejected", () =>
	expect(extractMedia(makeMessage({ content: "https://evil.test/a.png" }))).toEqual([]));
test("content and attachment deduplicated by pathname", () => {
	const message = makeMessage({ content: "https://cdn.discordapp.com/a.png?version=2" });
	message.attachments = new Map([
		["a", { url: "https://cdn.discordapp.com/a.png?version=1", contentType: "image/png" }],
	]) as unknown as Message["attachments"];
	expect(extractMedia(message)).toHaveLength(1);
});
test("sticker keeps its Discord URL", () => {
	const message = makeMessage({});
	message.stickers = new Map([
		["s", { format: 1, url: "https://cdn.discordapp.com/s.png" }],
	]) as unknown as Message["stickers"];
	expect(extractStickers(message)).toEqual([
		{ url: "https://cdn.discordapp.com/s.png", media_type: "sticker" },
	]);
});
test("Lottie stickers are skipped, the overlay cannot play them", () => {
	const message = makeMessage({});
	message.stickers = new Map([
		["s", { format: 3, url: "https://cdn.discordapp.com/s.json" }],
	]) as unknown as Message["stickers"];
	expect(extractStickers(message)).toEqual([]);
});
test("caption never ends in half an emoji", () => {
	const text = extractText(makeMessage({ content: `${"a".repeat(139)}😂 suite` }));
	expect(text).toBe(`${"a".repeat(139)}…`);
});
test("a media address keeps its type with a fragment", () => {
	expect(detectMediaType("https://i.imgur.com/b.mp4#t=5")).toBe("video");
	expect(detectMediaType("https://i.imgur.com/b.gif?x=1#top")).toBe("gif");
	expect(detectMediaType("https://example.com/page#b.png.html")).toBeNull();
});
test("caption truncates at 140 plus ellipsis", () =>
	expect(extractText(makeMessage({ content: "a".repeat(141) }))).toBe(`${"a".repeat(140)}…`));

describe("dimensions of heavy still images", () => {
	const extracted = (patch: object) => {
		const message = makeMessage({});
		message.attachments = new Map([
			[
				"a",
				{
					url: "https://cdn.discordapp.com/attachments/1/2/file",
					contentType: "image/png",
					width: 2559,
					height: 1439,
					size: 9_744_450,
					flags: new AttachmentFlagsBitField(),
					...patch,
				},
			],
		]) as unknown as Message["attachments"];
		return extractMedia(message)[0];
	};

	test("PNG and JPEG attachments keep them", () => {
		for (const contentType of ["image/png", "image/jpeg"]) {
			expect(extracted({ contentType })).toMatchObject({ width: 2559, height: 1439 });
		}
	});

	for (const [name, patch] of Object.entries({
		"a light image": { size: 400_000 },
		"an animated image": { flags: new AttachmentFlagsBitField(AttachmentFlags.IsAnimated) },
		"a WebP, which may be animated": { contentType: "image/webp" },
		"a GIF": { contentType: "image/gif" },
		"a video": { contentType: "video/mp4" },
		"an image Discord did not measure": { width: null, height: null },
	})) {
		test(`${name} has none`, () => {
			expect(Object.keys(extracted(patch) ?? {})).toEqual(["url", "media_type"]);
		});
	}

	test("the operator can stop sending them to every overlay", () => {
		config.resizedImages = false;
		try {
			expect(Object.keys(extracted({}) ?? {})).toEqual(["url", "media_type"]);
		} finally {
			config.resizedImages = true;
		}
	});
});

describe("shared caption and attachment helpers", () => {
	test("attachment MIME takes priority, absent MIME falls back to URL", () => {
		expect(detectAttachmentMediaType("image/gif", "https://x/a.mp4")).toBe("gif");
		expect(detectAttachmentMediaType(null, "https://x/a.png")).toBe("image");
	});
	test("normalizes empty captions and keeps one at the length limit", () => {
		for (const raw of [null, undefined, "", " ", "\u0000\u0001"])
			expect(normalizeCaption(raw)).toBeUndefined();
		expect(normalizeCaption("a".repeat(CAPTION_MAX_LENGTH))).toBe("a".repeat(CAPTION_MAX_LENGTH));
	});
	test("line breaks and tabs still separate the words around them", () => {
		expect(normalizeCaption("line one\nline two")).toBe("line one line two");
		expect(normalizeCaption("a\r\n\r\n- b\tc\n")).toBe("a - b c");
	});
	test("preserves format characters and removes URLs before control filtering", () => {
		expect(normalizeCaption("a\u200bb\u202ec")).toBe("a\u200bb\u202ec");
		expect(extractText(makeMessage({ content: " before https://x/a\u0000tail after " }))).toBe(
			"before  after",
		);
	});
});
