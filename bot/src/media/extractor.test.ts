import { describe, expect, test } from "bun:test";
import type { Message } from "discord.js";
import { ALLOWED_MEDIA_HOSTS, isAllowedAndFresh } from "./allowlist";
import {
	CAPTION_MAX_LENGTH,
	detectAttachmentMediaType,
	detectMediaType,
	extractMedia,
	extractStickers,
	extractText,
	normalizeCaption,
	urlPathname,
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
	test("accepts direct KLIPY media URLs", () => {
		const url = "https://static.klipy.com/ii/example/reaction.gif";

		expect(isAllowedAndFresh(url)).toBe(true);
		expect(extractMedia(makeMessage({ content: url }))).toEqual([{ url, media_type: "gif" }]);
	});

	test("keeps Discord gifv embeds in the GIF category", () => {
		const url = "https://static.klipy.com/ii/example/reaction.mp4";
		const message = makeMessage({
			embeds: [{ data: { type: "gifv" }, video: { url } }],
		});

		expect(extractMedia(message)).toEqual([{ url, media_type: "gif" }]);
	});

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

	test("accepts fresh Discord media proxy WebP query links and QuickTime mov links", () => {
		const freshHex = Math.floor((Date.now() + 3_600_000) / 1000).toString(16);
		const webpProxyUrl = `https://media.discordapp.net/attachments/100/200/image.png?ex=${freshHex}&is=60000000&hm=deadbeef&format=webp&quality=lossless`;
		const movCdnUrl = `https://cdn.discordapp.com/attachments/100/201/clip.mov?ex=${freshHex}&is=60000000&hm=deadbeef&`;

		expect(extractMedia(makeMessage({ content: webpProxyUrl }))).toEqual([
			{ url: webpProxyUrl, media_type: "image" },
		]);
		expect(extractMedia(makeMessage({ content: movCdnUrl }))).toEqual([
			{ url: movCdnUrl, media_type: "video" },
		]);
	});

	test("rejects X, Instagram and YouTube page links and their external embeds", () => {
		const socialCases = [
			{
				content: "https://x.com/example/status/1000000000000000001?s=20",
				embeds: [{ image: { url: "https://jf.x.com/images/media-preview/1000000000000000001" } }],
			},
			{
				content: "https://www.instagram.com/reel/ExampleReel/?utm_source=ig_web_copy_link",
				embeds: [{ image: { url: "https://scontent-cdg4-3.cdninstagram.com/v/thumb.jpg" } }],
			},
			{
				content: "https://www.youtube.com/watch?v=ExampleVid1",
				embeds: [
					{
						data: { type: "video" },
						video: { url: "https://www.youtube.com/embed/ExampleVid1" },
						thumbnail: { url: "https://i.ytimg.com/vi/ExampleVid1/maxresdefault.jpg" },
					},
				],
			},
		];

		for (const socialCase of socialCases) {
			expect(extractMedia(makeMessage(socialCase))).toEqual([]);
		}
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

test("URL pathname and invalid fallback", () => {
	expect(urlPathname("https://x/a.png?ex=1")).toBe("/a.png");
	expect(urlPathname("bad")).toBe("bad");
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
	["image/gif", "bin", "gif"],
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
for (const format of [1, 2, 3, 4])
	test(`sticker format ${format}`, () => {
		const message = makeMessage({});
		message.stickers = new Map([
			["s", { format, url: "https://cdn.discordapp.com/s.png" }],
		]) as unknown as Message["stickers"];
		expect(extractStickers(message)).toEqual(
			format === 3 ? [] : [{ url: "https://cdn.discordapp.com/s.png", media_type: "sticker" }],
		);
	});
test("URL-only caption omitted", () =>
	expect(extractText(makeMessage({ content: " https://x/a " }))).toBeUndefined());
test("caption control characters stripped", () =>
	expect(extractText(makeMessage({ content: "a\u0000b\u0001c" }))).toBe("abc"));
test("caption truncates at 140 plus ellipsis", () =>
	expect(extractText(makeMessage({ content: "a".repeat(141) }))).toBe(`${"a".repeat(140)}…`));
test("truncated caption trims trailing whitespace", () =>
	expect(extractText(makeMessage({ content: `${"a".repeat(139)} more text` }))).toBe(
		`${"a".repeat(139)}…`,
	));

describe("shared caption and attachment helpers", () => {
	test("attachment MIME takes priority, unknown or absent MIME falls back to URL", () => {
		expect(detectAttachmentMediaType("image/gif", "https://x/a.mp4")).toBe("gif");
		for (const mime of ["application/octet-stream", null, undefined]) {
			expect(detectAttachmentMediaType(mime, "https://x/a.png")).toBe("image");
		}
		expect(detectAttachmentMediaType(null, "https://x/unknown")).toBeNull();
	});
	test("normalizes empty, control characters, whitespace and truncation", () => {
		for (const raw of [null, undefined, "", " ", "\u0000\u0001"])
			expect(normalizeCaption(raw)).toBeUndefined();
		expect(normalizeCaption("  a\u0000b\u0001  ")).toBe("ab");
		expect(normalizeCaption("a".repeat(CAPTION_MAX_LENGTH))).toBe("a".repeat(CAPTION_MAX_LENGTH));
		expect(normalizeCaption(`${"a".repeat(CAPTION_MAX_LENGTH - 1)} more`)).toBe(
			`${"a".repeat(CAPTION_MAX_LENGTH - 1)}…`,
		);
	});
	test("preserves format characters and removes URLs before control filtering", () => {
		expect(normalizeCaption("a\u200bb\u202ec")).toBe("a\u200bb\u202ec");
		expect(extractText(makeMessage({ content: " before https://x/a\u0000tail after " }))).toBe(
			"before  after",
		);
	});
});
