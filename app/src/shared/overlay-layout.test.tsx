import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MediaDisplay } from "@/windows/overlay/components/media-display";
import { TextDisplay } from "@/windows/overlay/components/text-bubble";
import { PositionPreview } from "@/windows/settings/components/position-preview";
import { CLASSIC_LOOK, PART_FIELDS, SURPRISE_LOOK } from "./built-in-profiles";
import {
	buildBoxPartStyle,
	buildGroupOffset,
	buildTextPartStyle,
	buildTextPartWidth,
	createDefaultOverlayLayout,
	defaultOverlayLayout,
	defaultPartStyle,
	isDefaultPartStyle,
	normalizeOverlayLayout,
	OVERLAY_LIVE_UNITS,
	OVERLAY_PARTS,
	type OverlayLayout,
	type OverlayPart,
	overlayLayoutSchema,
	PART_ALIGNS,
	PART_FONTS,
	PART_WEIGHTS,
	type PartStyle,
	partStyleSchema,
	previewLayoutUnits,
	scaleOverlayLayoutPixels,
} from "./overlay-layout";
import {
	DEFAULT_SETTINGS,
	type DisplayQueueItem,
	type MediaQueueItem,
	type Settings,
} from "./types";

describe("overlayLayout schema and normalization", () => {
	test("exports all four parts and neutral defaults", () => {
		expect(OVERLAY_PARTS).toEqual(["media", "avatar", "name", "caption"]);
		expect(PART_FONTS).toEqual(["inherit", "Arial", "Georgia", "Impact", "monospace"]);
		expect(PART_WEIGHTS).toEqual([0, 400, 700, 900]);
		expect(PART_ALIGNS).toEqual(["inherit", "left", "center", "right"]);
		expect(defaultPartStyle).toEqual({
			x: 0,
			y: 0,
			atX: "",
			atY: "",
			dx: 0,
			dy: 0,
			scale: 100,
			opacity: 100,
			hidden: false,
			locked: false,
			width: 100,
			font: "inherit",
			weight: 0,
			outlineColor: "",
			shadowColor: "",
			outline: 0,
			shadow: 0,
			align: "inherit",
			lineHeight: 0,
		});
		for (const part of OVERLAY_PARTS) {
			expect(defaultOverlayLayout[part]).toEqual(defaultPartStyle);
			expect(isDefaultPartStyle(defaultOverlayLayout[part])).toBe(true);
		}
	});

	test("returns fresh mutable copies without leaking into defaultOverlayLayout", () => {
		const copy = normalizeOverlayLayout(undefined);
		copy.media.x = 42;
		expect(defaultOverlayLayout.media.x).toBe(0);
		expect(createDefaultOverlayLayout().media.x).toBe(0);
	});

	test("clamps numeric bounds and falls back on invalid inputs", () => {
		const parsed = partStyleSchema.parse({
			x: 150,
			y: -150,
			scale: 999,
			opacity: -20,
			width: 5,
			outline: 25,
			shadow: 99,
			lineHeight: 3.5,
			weight: 500,
			font: "Comic Sans",
			align: "justify",
			atX: "somewhere",
			atY: 3,
			dx: 900,
			dy: "far",
			outlineColor: "#fff",
			shadowColor: "#12345678",
			hidden: "yes",
			locked: 1,
		});
		expect(parsed).toEqual({
			x: 100,
			y: -100,
			atX: "",
			atY: "",
			dx: 100,
			dy: 0,
			scale: 400,
			opacity: 0,
			hidden: false,
			locked: false,
			width: 10,
			font: "inherit",
			weight: 0,
			outlineColor: "",
			shadowColor: "",
			outline: 10,
			shadow: 30,
			align: "inherit",
			lineHeight: 2,
		});

		expect(partStyleSchema.parse({ x: Number.NaN, y: Infinity, scale: "big" })).toMatchObject({
			x: 0,
			y: 0,
			scale: 100,
		});
		expect(partStyleSchema.parse({ lineHeight: 0.4 }).lineHeight).toBe(1);
		expect(partStyleSchema.parse({ lineHeight: -2 }).lineHeight).toBe(0);
		expect(partStyleSchema.parse({ lineHeight: 0 }).lineHeight).toBe(0);
	});

	test("preserves valid decimals, hex colors, fonts, weights, and flags", () => {
		const custom: PartStyle = {
			x: -12.5,
			y: 24.75,
			atX: "after",
			atY: "below",
			dx: 3.5,
			dy: -2,
			scale: 135,
			opacity: 80,
			hidden: true,
			locked: true,
			width: 150,
			font: "Impact",
			weight: 900,
			outlineColor: "#000000",
			shadowColor: "#112233",
			outline: 3.5,
			shadow: 12,
			align: "right",
			lineHeight: 1.4,
		};
		expect(partStyleSchema.parse(custom)).toEqual(custom);
		expect(isDefaultPartStyle(custom)).toBe(false);
	});

	test("normalizes partial layouts and ignores corrupt entries", () => {
		const normalized = normalizeOverlayLayout({
			media: { x: 10, hidden: true },
			avatar: "corrupt",
			caption: { font: "Georgia", weight: 700 },
		});
		expect(normalized.media).toEqual({ ...defaultPartStyle, x: 10, hidden: true });
		expect(normalized.avatar).toEqual(defaultPartStyle);
		expect(normalized.name).toEqual(defaultPartStyle);
		expect(normalized.caption).toEqual({
			...defaultPartStyle,
			font: "Georgia",
			weight: 700,
		});

		for (const bad of [null, undefined, 42, "invalid", []]) {
			expect(normalizeOverlayLayout(bad)).toEqual(defaultOverlayLayout);
		}
		expect(overlayLayoutSchema.safeParse(defaultOverlayLayout).success).toBe(true);
	});

	test("a part moved before 1.24.1 keeps its distance from the media and follows it", () => {
		const former = {
			media: { x: 10, y: 5 },
			name: { x: 28, y: -4, scale: 150 },
			// Moved along with the media: it was still at its usual place.
			caption: { x: 10, y: 5 },
		};
		const layout = normalizeOverlayLayout(former);
		expect(layout.media).toMatchObject({ x: 10, y: 5, dx: 0, dy: 0 });
		expect(layout.name).toMatchObject({ x: 0, y: 0, dx: 32, dy: -9, scale: 150 });
		expect(layout.caption).toEqual(defaultPartStyle);
		expect(layout.avatar).toEqual(defaultPartStyle);
		expect(normalizeOverlayLayout(layout)).toEqual(layout);
	});

	test("scales only pixel properties for browser source proportions", () => {
		const layout: OverlayLayout = {
			...createDefaultOverlayLayout(),
			caption: { ...defaultPartStyle, x: 15, scale: 120, outline: 4, shadow: 12, lineHeight: 1.5 },
			media: { ...defaultPartStyle, outline: 2, shadow: 8 },
		};
		const scaled = scaleOverlayLayoutPixels(layout, 1.5);
		expect(scaled.caption).toMatchObject({
			x: 15,
			scale: 120,
			outline: 6,
			shadow: 18,
			lineHeight: 1.5,
		});
		expect(scaled.media).toMatchObject({ outline: 3, shadow: 12 });
		expect(scaleOverlayLayoutPixels(layout, 1)).toBe(layout);
	});
});

describe("overlayLayout style builders", () => {
	test("a neutral part adds no style, so the default rendering stays untouched", () => {
		expect(buildBoxPartStyle(defaultPartStyle, OVERLAY_LIVE_UNITS)).toEqual({});
		expect(buildTextPartStyle(defaultPartStyle, OVERLAY_LIVE_UNITS)).toEqual({});
		expect(buildTextPartWidth(defaultPartStyle, "60vmin")).toEqual({});
		expect(buildGroupOffset(defaultPartStyle, OVERLAY_LIVE_UNITS)).toEqual({});
	});

	test("the media moves the group in % of the screen", () => {
		const media = { ...defaultPartStyle, x: 10, y: -5 };
		expect(buildGroupOffset(media, OVERLAY_LIVE_UNITS)).toEqual({
			position: "relative",
			left: "10vw",
			top: "-5vh",
		});
		expect(buildGroupOffset(media, previewLayoutUnits(1080))).toMatchObject({ left: "10cqw" });
	});

	test("guards invalid monitor heights in previewLayoutUnits", () => {
		expect(previewLayoutUnits(0).px(4)).toBe("calc(4 * 100cqh / 1080)");
		expect(previewLayoutUnits(-200).px(4)).toBe("calc(4 * 100cqh / 1080)");
	});

	test("builds box and text styles in both live and preview units", () => {
		const box: PartStyle = {
			...defaultPartStyle,
			dx: 12,
			dy: -8,
			opacity: 60,
			outline: 4,
			outlineColor: "#ff00aa",
			shadow: 10,
			shadowColor: "#112233",
		};
		expect(buildBoxPartStyle(box, previewLayoutUnits(1080), "1cqh")).toEqual({
			position: "relative",
			left: "12cqh",
			top: "-8cqh",
			opacity: 0.6,
			outline: "calc(4 * 100cqh / 1080) solid #ff00aa",
			borderRadius: "1cqh",
			filter: "drop-shadow(0 calc(2 * 100cqh / 1080) calc(10 * 100cqh / 1080) #112233)",
		});
		const text: PartStyle = {
			...defaultPartStyle,
			font: "Impact",
			weight: 900,
			shadow: 15,
			shadowColor: "#334455",
			align: "left",
			lineHeight: 1.25,
		};
		expect(buildTextPartStyle(text, OVERLAY_LIVE_UNITS) as Record<string, unknown>).toEqual({
			fontFamily: 'Impact, "Arial Black", Haettenschweiler, sans-serif',
			fontWeight: 900,
			textAlign: "left",
			lineHeight: 1.25,
			"--part-shadow": "0 3px 15px #334455",
		});
	});
});

test("every look setting is reset with its element, unless it is listed here", () => {
	const notReset = [
		// Chosen in the form for the whole overlay.
		...["authorStyle", "badgeColor", "badgeOpacity", "bgEnabled", "entrance", "nameWave"],
		"overlayLayout",
	];
	const reset: string[] = Object.values(PART_FIELDS).flat();
	expect([...reset, ...notReset].sort()).toEqual(Object.keys(SURPRISE_LOOK).sort());
});

describe("overlay renderers", () => {
	const sampleItem: MediaQueueItem = {
		queueId: "q1",
		type: "MEDIA",
		guild_id: "1",
		channel_id: "2",
		message_id: "3",
		author_id: "4",
		author_username: "Camille",
		author_avatar_url: "",
		media_url: "https://example.com/meme.png",
		media_type: "image",
		text: "Hello world",
		timestamp: 1,
	};
	const { media_url: _url, media_type: _type, ...author } = sampleItem;
	const message: DisplayQueueItem = { ...author, type: "TEXT", text: "Only words" };
	const LOOKS = [
		["Classic", CLASSIC_LOOK],
		["Surprise", SURPRISE_LOOK],
	] as const;
	const noop = () => {};

	function extractParts(html: string): OverlayPart[] {
		return [...html.matchAll(/data-overlay-part="([^"]+)"/g)].map((m) => m[1] as OverlayPart);
	}
	function layoutWith(part: OverlayPart, style: Partial<PartStyle>): OverlayLayout {
		return { ...createDefaultOverlayLayout(), [part]: { ...defaultPartStyle, ...style } };
	}
	function live(settings: Partial<Settings>, item: DisplayQueueItem = sampleItem) {
		return renderToStaticMarkup(
			<MediaDisplay
				item={item}
				// The wave asks the browser for the reduced-motion preference.
				settings={{ ...DEFAULT_SETTINGS, nameWave: false, ...settings }}
				onVideoEnd={noop}
				startTimer={noop}
				onMediaError={noop}
				muted={false}
			/>,
		);
	}
	function preview(
		settings: Partial<Settings>,
		props: Partial<Parameters<typeof PositionPreview>[0]> = {},
	) {
		return renderToStaticMarkup(
			<PositionPreview
				settings={{ ...DEFAULT_SETTINGS, ...settings }}
				monitorHeight={1080}
				author="Camille"
				caption="Example caption"
				previewAspect="16:9"
				replay={0}
				{...props}
			/>,
		);
	}

	for (const [name, look] of LOOKS) {
		test(`${name}: the preview exposes the four parts the editor selects`, () => {
			const html = preview(look);
			expect(extractParts(html).sort()).toEqual([...OVERLAY_PARTS].sort());
			expect(html).not.toMatch(/data-overlay-part[^>]*position:relative/);
		});

		test(`${name}: a hidden media stays mounted so the player keeps running`, () => {
			const html = live({
				...look,
				nameWave: false,
				overlayLayout: layoutWith("media", { hidden: true }),
			});
			expect(html).toContain("<img");
			expect(html).toMatch(/data-overlay-part="media"[^>]*visibility:hidden/);
		});

		test(`${name}: hiding the name and the avatar removes the author`, () => {
			const html = preview({ ...look, nameVisible: false, avatarVisible: false });
			expect(extractParts(html).sort()).toEqual(["caption", "media"]);
		});

		test(`${name}: an anonymous sample has no author`, () => {
			const avatarUrl = "https://cdn.discordapp.com/avatars/1/abc.png";
			expect(preview(look, { avatarUrl })).toContain(avatarUrl);
			const html = preview(look, { avatarUrl, anonymous: true });
			expect(extractParts(html).sort()).toEqual(["caption", "media"]);
		});

		test(`${name}: an image and a video sample share the same geometry`, () => {
			const box = (html: string) => html.match(/class="memo-preview-media" style="([^"]+)"/)?.[1];
			const image = preview(look, { sampleSrc: "https://example.com/custom.png" });
			const video = preview(look, { sampleSrc: "https://example.com/loop.mp4", video: true });
			expect(image).toContain('<img src="https://example.com/custom.png"');
			expect(video).toContain('<video src="https://example.com/loop.mp4"');
			for (const attribute of [/\bautoPlay\b/i, /\bloop\b/i, /\bmuted\b/i, /\bplaysInline\b/i]) {
				expect(video).toMatch(attribute);
			}
			expect(box(image)).toBeTruthy();
			expect(box(video)).toBe(box(image));
		});
	}

	test("hiding the caption keeps text-only messages readable", () => {
		expect(live({ captionVisible: false }, message)).toContain("Only words");
	});

	test("text-only messages follow the group but ignore places set around a media", () => {
		const overlayLayout = createDefaultOverlayLayout();
		overlayLayout.media.x = 12;
		overlayLayout.name = { ...overlayLayout.name, atX: "after", atY: "below", dx: 7 };
		overlayLayout.caption = { ...overlayLayout.caption, font: "Georgia", atX: "after", dx: 7 };
		const text = live({ overlayLayout }, message);
		expect(text).toContain("Georgia");
		expect(text).toContain("left:12vw");
		expect(text).not.toContain("left:7vmin");
		expect(text).not.toContain("left:100%");
		expect(live({ overlayLayout })).toContain("left:7vmin");
	});

	test("parts attached around the media are outside its box, and the rest over it", () => {
		const outside = layoutWith("name", { atY: "below" });
		const [before, after] = preview({ ...SURPRISE_LOOK, overlayLayout: outside }).split(
			'data-overlay-part="caption"',
		);
		expect(before).toContain('data-overlay-part="avatar"');
		// Below the caption, so neither covers the other whatever the number of lines.
		expect(after).toContain('data-overlay-part="name"');
	});

	test("the scale of a part changes its real size", () => {
		const overlayLayout = layoutWith("caption", { scale: 200 });
		const html = preview({ ...SURPRISE_LOOK, textSize: 54, overlayLayout });
		expect(html).toContain("font-size:10cqh");
		expect(html).not.toContain("scale:2");
	});

	test("moving, scaling or fading one author part gives the badge pill to the name", () => {
		expect(preview(CLASSIC_LOOK)).not.toContain("data-split");
		const edits = [
			["name", { dx: 12, dy: 18 }],
			["name", { atY: "below" }],
			["avatar", { opacity: 50 }],
			["name", { scale: 150 }],
		] as const;
		for (const [part, style] of edits) {
			const html = preview({ ...CLASSIC_LOOK, overlayLayout: layoutWith(part, style) });
			expect(html).toContain('data-split="true"');
			expect(html.match(/<div class="overlay-author[^>]*>/)?.[0]).not.toContain("background-color");
			expect(html.match(/<span class="overlay-author-name[^>]*>/)?.[0]).toContain(
				"background-color:rgba(0, 0, 0, 0.65)",
			);
		}
		const together = layoutWith("name", { atY: "below", dy: 3 });
		together.avatar = { ...defaultPartStyle, atY: "below", dy: 3 };
		expect(preview({ ...CLASSIC_LOOK, overlayLayout: together })).not.toContain("data-split");
		const lettering = { ...SURPRISE_LOOK, overlayLayout: layoutWith("name", { dx: 12 }) };
		expect(preview(lettering)).not.toContain("data-split");
	});

	test("a text message is not clipped by its own box", () => {
		const overlayLayout = layoutWith("caption", { shadow: 12 });
		const html = renderToStaticMarkup(
			<TextDisplay text="Hello" width="60vmin" settings={{ ...DEFAULT_SETTINGS, overlayLayout }} />,
		);
		expect(html).toContain('data-overlay-part="caption"');
		expect(html).not.toMatch(/data-overlay-part="caption"[^>]*overflow-hidden/);
	});
});
