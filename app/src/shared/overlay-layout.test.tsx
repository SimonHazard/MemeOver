import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AuthorBadge, isAuthorDetached } from "@/windows/overlay/components/author-badge";
import { MediaDisplay } from "@/windows/overlay/components/media-display";
import { SurpriseMedia, surpriseLayout } from "@/windows/overlay/components/surprise-media";
import { TextDisplay } from "@/windows/overlay/components/text-bubble";
import { PositionPreview } from "@/windows/settings/components/position-preview";
import {
	buildBoxPartStyle,
	buildPartTranslate,
	buildTextPartStyle,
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
import { DEFAULT_SETTINGS, type MediaQueueItem, type Settings } from "./types";

describe("overlayLayout schema and normalization", () => {
	test("exports all four parts and neutral defaults", () => {
		expect(OVERLAY_PARTS).toEqual(["media", "avatar", "name", "caption"]);
		expect(PART_FONTS).toEqual(["inherit", "Arial", "Georgia", "Impact", "monospace"]);
		expect(PART_WEIGHTS).toEqual([0, 400, 700, 900]);
		expect(PART_ALIGNS).toEqual(["inherit", "left", "center", "right"]);
		expect(defaultPartStyle).toEqual({
			x: 0,
			y: 0,
			scale: 100,
			opacity: 100,
			hidden: false,
			locked: false,
			width: 100,
			font: "inherit",
			weight: 0,
			color: "",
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
			color: "red",
			outlineColor: "#fff",
			shadowColor: "#12345678",
			hidden: "yes",
			locked: 1,
		});
		expect(parsed).toEqual({
			x: 100,
			y: -100,
			scale: 400,
			opacity: 0,
			hidden: false,
			locked: false,
			width: 10,
			font: "inherit",
			weight: 0,
			color: "",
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
			scale: 135,
			opacity: 80,
			hidden: true,
			locked: true,
			width: 150,
			font: "Impact",
			weight: 900,
			color: "#aB12Ef",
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
			caption: { font: "Georgia", weight: 700, color: "#ffaa00" },
		});
		expect(normalized.media).toEqual({ ...defaultPartStyle, x: 10, hidden: true });
		expect(normalized.avatar).toEqual(defaultPartStyle);
		expect(normalized.name).toEqual(defaultPartStyle);
		expect(normalized.caption).toEqual({
			...defaultPartStyle,
			font: "Georgia",
			weight: 700,
			color: "#ffaa00",
		});

		for (const bad of [null, undefined, 42, "invalid", []]) {
			expect(normalizeOverlayLayout(bad)).toEqual(defaultOverlayLayout);
		}
		expect(overlayLayoutSchema.safeParse(defaultOverlayLayout).success).toBe(true);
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
	test("default part style produces empty style objects (initial rendering unchanged)", () => {
		expect(buildBoxPartStyle(defaultPartStyle, OVERLAY_LIVE_UNITS)).toEqual({});
		expect(
			buildTextPartStyle(defaultPartStyle, OVERLAY_LIVE_UNITS, {
				defaultTextShadow: "-1px -1px 0 #000",
				surpriseOutline: true,
				surpriseTextShadow: true,
			}),
		).toEqual({});
		expect(buildPartTranslate(0, 0, OVERLAY_LIVE_UNITS, { x: "-50%", y: "-50%" })).toBeUndefined();
	});

	test("composes base translates without dropping centering", () => {
		expect(buildPartTranslate(10, -5, OVERLAY_LIVE_UNITS, { x: "-50%", y: "-50%" })).toBe(
			"calc(-50% + 10vw) calc(-50% - 5vh)",
		);
		expect(buildPartTranslate(0, 8, previewLayoutUnits(1080), { x: "-50%" })).toBe("-50% 8cqh");
		expect(
			buildPartTranslate(0, 0, previewLayoutUnits(1080), {
				x: "-50%",
				y: "-50%",
				force: true,
			}),
		).toBe("-50% -50%");
	});

	test("guards invalid monitor heights in previewLayoutUnits", () => {
		expect(previewLayoutUnits(0).px(4)).toBe("calc(4 * 100cqh / 1080)");
		expect(previewLayoutUnits(-200).px(4)).toBe("calc(4 * 100cqh / 1080)");
	});

	test("builds box and text styles in both live and preview units", () => {
		const boxStyle = buildBoxPartStyle(
			{
				...defaultPartStyle,
				x: 12,
				y: -8,
				scale: 150,
				opacity: 60,
				hidden: true,
				outline: 4,
				outlineColor: "#ff00aa",
				shadow: 10,
				shadowColor: "#112233",
			},
			previewLayoutUnits(1080),
			{ outlineRadius: "1cqh", hideWithVisibility: true },
		);
		expect(boxStyle).toEqual({
			translate: "12cqw -8cqh",
			scale: "1.5",
			opacity: 0.6,
			visibility: "hidden",
			outline: "calc(4 * 100cqh / 1080) solid #ff00aa",
			borderRadius: "1cqh",
			filter: "drop-shadow(0 calc(2 * 100cqh / 1080) calc(10 * 100cqh / 1080) #112233)",
		});

		const textStyle = buildTextPartStyle(
			{
				...defaultPartStyle,
				font: "Impact",
				weight: 900,
				color: "#ffee00",
				outline: 3,
				outlineColor: "#001122",
				shadow: 15,
				shadowColor: "#334455",
				align: "left",
				lineHeight: 1.25,
			},
			OVERLAY_LIVE_UNITS,
			{ defaultTextShadow: "-1px -1px 0 #000" },
		);
		expect(textStyle).toEqual({
			fontFamily: 'Impact, "Arial Black", Haettenschweiler, sans-serif',
			fontWeight: 900,
			color: "#ffee00",
			textAlign: "left",
			lineHeight: 1.25,
			paintOrder: "stroke fill",
			WebkitTextStroke: "3px #001122",
			textShadow: "0 3px 15px #334455",
		});
	});

	test("recolors inherited Surprise outline and shadow without needing non-zero px", () => {
		const style = buildTextPartStyle(
			{ ...defaultPartStyle, outlineColor: "#00ff88", shadowColor: "#440088" },
			OVERLAY_LIVE_UNITS,
			{ surpriseOutline: true, surpriseTextShadow: true },
		) as Record<string, unknown>;
		expect(style["--outline-color"]).toBe("#00ff88");
		expect(style.textShadow).toBe("0 0.045em 0.05em #440088");
	});
});

describe("overlay renderers expose data-overlay-part and preserve #178 + mounting/animations", () => {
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

	const noop = () => {};

	function extractParts(html: string): OverlayPart[] {
		return [...html.matchAll(/data-overlay-part="([^"]+)"/g)].map((m) => m[1] as OverlayPart);
	}

	test("Classic MediaDisplay exposes all four targets and animation classes", () => {
		const settings: Settings = { ...DEFAULT_SETTINGS, surpriseOverlay: false };
		const html = renderToStaticMarkup(
			<MediaDisplay
				item={sampleItem}
				settings={settings}
				onVideoEnd={noop}
				startTimer={noop}
				onMediaError={noop}
				muted={false}
			/>,
		);
		expect(extractParts(html).sort()).toEqual([...OVERLAY_PARTS].sort());
		expect(html).toContain("overlay-author-badge");
		expect(html).toContain("overlay-avatar");
		expect(html).not.toContain("data-detached=");
		expect(html).not.toContain("translate:");
	});

	test("hiding the caption keeps text-only messages readable", () => {
		const overlayLayout = createDefaultOverlayLayout();
		overlayLayout.caption.hidden = true;
		const { media_url: _url, media_type: _type, ...author } = sampleItem;
		const html = renderToStaticMarkup(
			<MediaDisplay
				item={{ ...author, type: "TEXT", text: "Only words" }}
				settings={{ ...DEFAULT_SETTINGS, overlayLayout }}
				onVideoEnd={noop}
				startTimer={noop}
				onMediaError={noop}
				muted={false}
			/>,
		);
		expect(html).toContain("Only words");
	});

	test("text-only messages keep the lettering but ignore offsets set around a media", () => {
		const overlayLayout = createDefaultOverlayLayout();
		for (const part of OVERLAY_PARTS) {
			overlayLayout[part].x = 12;
			overlayLayout[part].y = 30;
		}
		overlayLayout.caption.font = "Georgia";
		const { media_url: _url, media_type: _type, ...author } = sampleItem;
		const render = (item: Parameters<typeof MediaDisplay>[0]["item"]) =>
			renderToStaticMarkup(
				<MediaDisplay
					item={item}
					settings={{ ...DEFAULT_SETTINGS, overlayLayout }}
					onVideoEnd={noop}
					startTimer={noop}
					onMediaError={noop}
					muted={false}
				/>,
			);
		const text = render({ ...author, type: "TEXT", text: "Only words" });
		expect(text).toContain("Georgia");
		expect(text).not.toContain("translate:");
		expect(render(sampleItem)).toContain("translate:");
	});

	test("SurpriseMedia exposes all four targets and preserves #178 stage/opacity/zoom/wave", () => {
		const settings: Settings = {
			...DEFAULT_SETTINGS,
			surpriseOverlay: true,
			mediaOpacity: 75,
			textColor: "#ffee00",
		};
		const html = renderToStaticMarkup(
			<SurpriseMedia item={sampleItem} settings={settings} sized={true} ready={true} enabled={true}>
				<img src={sampleItem.media_url} alt="" />
			</SurpriseMedia>,
		);
		expect(extractParts(html).sort()).toEqual([...OVERLAY_PARTS].sort());
		expect(html).toContain("surprise-stage");
		expect(html).toContain("opacity:0.75");
		expect(html).toContain("color:#ffee00");
		expect(html).toContain("surprise-media");
		expect(html).toContain("surprise-author");
		expect(html).toContain("surprise-name");
		expect(html).toContain("surprise-caption");
	});

	test("PositionPreview exposes all four targets in both Classic and Surprise modes", () => {
		for (const surpriseOverlay of [false, true]) {
			const html = renderToStaticMarkup(
				<PositionPreview
					settings={{ ...DEFAULT_SETTINGS, surpriseOverlay }}
					monitorHeight={1080}
					author="Camille"
					caption="Example caption"
					previewAspect="16:9"
					replay={0}
				/>,
			);
			expect(extractParts(html).sort()).toEqual([...OVERLAY_PARTS].sort());
			if (!surpriseOverlay) {
				expect(html).toContain("memo-preview-author");
			}
		}
	});

	test("Classic author pill detaches without leaving an orphan dark backdrop when moved/faded/scaled", () => {
		const movedName: PartStyle = { ...defaultPartStyle, x: 12, y: 18 };
		expect(isAuthorDetached(defaultPartStyle, defaultPartStyle, true, true)).toBe(false);
		expect(isAuthorDetached(defaultPartStyle, movedName, true, true)).toBe(true);
		expect(
			isAuthorDetached({ ...defaultPartStyle, opacity: 50 }, defaultPartStyle, true, true),
		).toBe(true);

		const badgeHtml = renderToStaticMarkup(
			<AuthorBadge
				authorId="1"
				username="Camille"
				avatarUrl=""
				maxWidth="60vmin"
				avatarPart={defaultPartStyle}
				namePart={movedName}
			/>,
		);
		expect(badgeHtml).toContain('data-detached="true"');
		expect(badgeHtml).toMatch(/overlay-author-badge[^>]*bg-transparent/);
		expect(badgeHtml).toMatch(/data-overlay-part="name"[^>]*bg-black\/65/);

		const previewHtml = renderToStaticMarkup(
			<PositionPreview
				settings={{
					...DEFAULT_SETTINGS,
					surpriseOverlay: false,
					overlayLayout: { ...createDefaultOverlayLayout(), name: movedName },
				}}
				monitorHeight={1080}
				author="Camille"
				caption="Caption"
				previewAspect="16:9"
				replay={0}
			/>,
		);
		expect(previewHtml).toContain('class="memo-preview-author" data-detached="true"');
	});

	test("hiding media keeps the media element mounted with visibility:hidden", () => {
		const layout: OverlayLayout = {
			...createDefaultOverlayLayout(),
			media: { ...defaultPartStyle, hidden: true },
		};
		for (const surpriseOverlay of [false, true]) {
			const settings: Settings = { ...DEFAULT_SETTINGS, surpriseOverlay, overlayLayout: layout };
			const html = renderToStaticMarkup(
				<SurpriseMedia item={sampleItem} settings={settings} ready={true} enabled={surpriseOverlay}>
					<video src="https://example.com/clip.mp4">
						<track kind="captions" />
					</video>
				</SurpriseMedia>,
			);
			expect(html).toContain("<video");
			expect(html).toContain("visibility:hidden");
		}
	});

	test("hiding both avatar and name removes the author badge in Classic and Surprise", () => {
		const hidden = { ...defaultPartStyle, hidden: true };
		const classicHtml = renderToStaticMarkup(
			<AuthorBadge
				authorId="1"
				username="Camille"
				avatarUrl=""
				maxWidth="60vmin"
				avatarPart={hidden}
				namePart={hidden}
			/>,
		);
		expect(classicHtml).toBe("");

		const hiddenLayout: OverlayLayout = {
			...createDefaultOverlayLayout(),
			avatar: hidden,
			name: hidden,
		};
		const surpriseSettings: Settings = {
			...DEFAULT_SETTINGS,
			surpriseOverlay: true,
			overlayLayout: hiddenLayout,
		};
		expect(surpriseLayout(surpriseSettings, sampleItem).top).toBe("0px");
		const surpriseHtml = renderToStaticMarkup(
			<SurpriseMedia item={sampleItem} settings={surpriseSettings} ready={true} enabled={true}>
				<img src={sampleItem.media_url} alt="" />
			</SurpriseMedia>,
		);
		expect(surpriseHtml).not.toContain("surprise-author");
		expect(extractParts(surpriseHtml).sort()).toEqual(["caption", "media"]);
	});

	test("TextDisplay exposes caption part without clipping wrapper overflow", () => {
		const html = renderToStaticMarkup(
			<TextDisplay
				text="Hello"
				width="60vmin"
				textSize={28}
				textColor="#ffffff"
				partStyle={{ ...defaultPartStyle, x: 5, shadow: 12 }}
			/>,
		);
		expect(html).toContain('data-overlay-part="caption"');
		expect(html).toContain("translate:5vw 0vh");
		expect(html).not.toMatch(/data-overlay-part="caption"[^>]*overflow-hidden/);
	});

	test("media width scales both dimensions proportionally in MediaDisplay and PositionPreview", () => {
		const wideLayout: OverlayLayout = {
			...createDefaultOverlayLayout(),
			media: { ...defaultPartStyle, width: 150 },
		};
		for (const surpriseOverlay of [false, true]) {
			const settings: Settings = {
				...DEFAULT_SETTINGS,
				surpriseOverlay,
				overlayLayout: wideLayout,
			};
			const liveHtml = renderToStaticMarkup(
				<MediaDisplay
					item={sampleItem}
					settings={settings}
					onVideoEnd={noop}
					startTimer={noop}
					onMediaError={noop}
					muted={false}
				/>,
			);
			expect(liveHtml).toContain("max-width:calc(calc(60vmin * 1.5)");
			expect(liveHtml).toContain("* 1.5)");

			const previewHtml = renderToStaticMarkup(
				<PositionPreview
					settings={settings}
					monitorHeight={1080}
					author="Camille"
					caption="Caption"
					previewAspect="1:1"
					replay={0}
				/>,
			);
			expect(previewHtml).toContain("* 1.5)");
		}
	});
});

describe("PositionPreview editor props", () => {
	test("supports custom sampleSrc and muted looping video with identical geometry", () => {
		for (const surpriseOverlay of [false, true]) {
			const settings: Settings = { ...DEFAULT_SETTINGS, surpriseOverlay };
			const imgHtml = renderToStaticMarkup(
				<PositionPreview
					settings={settings}
					monitorHeight={1080}
					author="Camille"
					caption="Caption"
					previewAspect="16:9"
					replay={0}
					sampleSrc="https://example.com/custom.png"
				/>,
			);
			expect(imgHtml).toContain('<img src="https://example.com/custom.png"');
			expect(imgHtml).not.toContain("<video");

			const videoHtml = renderToStaticMarkup(
				<PositionPreview
					settings={settings}
					monitorHeight={1080}
					author="Camille"
					caption="Caption"
					previewAspect="16:9"
					replay={0}
					sampleSrc="https://example.com/loop.mp4"
					video={true}
				/>,
			);
			expect(videoHtml).toContain('<video src="https://example.com/loop.mp4"');
			expect(videoHtml).toMatch(/\bautoPlay\b/i);
			expect(videoHtml).toMatch(/\bloop\b/i);
			expect(videoHtml).toMatch(/\bmuted\b/i);
			expect(videoHtml).toMatch(/\bplaysInline\b/i);
			// Identical media container geometry (width + aspect-ratio) for img and video.
			const imgMediaStyle = imgHtml.match(/class="memo-preview-media" style="([^"]+)"/)?.[1];
			const videoMediaStyle = videoHtml.match(/class="memo-preview-media" style="([^"]+)"/)?.[1];
			expect(imgMediaStyle).toBeTruthy();
			expect(videoMediaStyle).toBe(imgMediaStyle);
		}
	});

	test("supports avatarUrl and anonymous in both Classic and Surprise modes", () => {
		const avatarUrl = "https://cdn.discordapp.com/avatars/1/abc.png";
		for (const surpriseOverlay of [false, true]) {
			const settings: Settings = { ...DEFAULT_SETTINGS, surpriseOverlay };
			const withAvatar = renderToStaticMarkup(
				<PositionPreview
					settings={settings}
					monitorHeight={1080}
					author="Camille"
					caption="Caption"
					previewAspect="9:16"
					replay={0}
					avatarUrl={avatarUrl}
				/>,
			);
			expect(withAvatar).toContain(avatarUrl);
			expect(withAvatar).toContain('data-overlay-part="avatar"');
			expect(withAvatar).toContain('data-overlay-part="name"');

			const anon = renderToStaticMarkup(
				<PositionPreview
					settings={settings}
					monitorHeight={1080}
					author="Camille"
					caption="Caption"
					previewAspect="9:16"
					replay={0}
					avatarUrl={avatarUrl}
					anonymous={true}
				/>,
			);
			expect(anon).not.toContain('data-overlay-part="avatar"');
			expect(anon).not.toContain('data-overlay-part="name"');
			expect(anon).not.toContain("memo-preview-author");
			expect(anon).not.toContain("surprise-author");
			expect(anon).toContain('data-overlay-part="media"');
			expect(anon).toContain('data-overlay-part="caption"');
		}
	});
});
