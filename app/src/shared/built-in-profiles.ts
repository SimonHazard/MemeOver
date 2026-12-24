import { defaultOverlayLayout, OVERLAY_PARTS, type OverlayPart } from "./overlay-layout";
import { ENTRANCE_TIMING, type OverlayStyle } from "./overlay-style";
import type { OverlayProfile, OverlayProfileSettings } from "./types";

export const SURPRISE_PROFILE_ID = "memeover-surprise";
export const CLASSIC_PROFILE_ID = "memeover-classic";
/** The display used before Surprise. Until 1.23 it took the place of the Classic profile. */
export const BEFORE_SURPRISE_PROFILE_ID = "memeover-before-surprise";

const shared = {
	textColor: "#FFFFFF",
	bgEnabled: false,
	nameVisible: true,
	nameSize: 100,
	nameColor: "#FFFFFF",
	nameOutlineColor: "#000000",
	badgeColor: "#000000",
	badgeOpacity: 65,
	waveMs: 320,
	waveHeight: 16,
	waveDelay: 35,
	avatarVisible: true,
	avatarSize: 100,
	ringColor: "#91FF27",
	haloColor: "#91FF27",
	captionVisible: true,
	captionOutlineColor: "#000000",
	entrance: "surge",
	...ENTRANCE_TIMING.surge,
	exitMs: 130,
	overlayLayout: defaultOverlayLayout,
} as const;

/**
 * Starting points, not modes: each one only fills in settings the user can change one by one.
 * Size, position, opacity, sound and display time keep the user's values on apply.
 */
export const SURPRISE_LOOK = {
	...shared,
	authorStyle: "lettering",
	nameOutline: 15,
	nameUppercase: true,
	nameWave: true,
	ringWidth: 14,
	haloSize: 45,
	textSize: 40,
	textPosition: "overlay-edge",
	captionOutline: 15,
	captionUppercase: false,
	mediaRadius: 32,
} as const satisfies OverlayStyle & Partial<OverlayProfileSettings>;
export const CLASSIC_LOOK = {
	...shared,
	authorStyle: "badge",
	nameOutline: 0,
	nameUppercase: false,
	nameWave: false,
	ringWidth: 0,
	haloSize: 0,
	textSize: 20,
	textPosition: "overlay-bottom",
	captionOutline: 20,
	captionUppercase: true,
	mediaRadius: 20,
} as const satisfies OverlayStyle & Partial<OverlayProfileSettings>;

/** Fields of the former `surpriseStyle` object (1.18 to 1.20) that kept their meaning. */
const FORMER_FIELDS = {
	zoomMs: "entranceMs",
	startScale: "entranceScale",
	name: "nameVisible",
	caps: "nameUppercase",
	nameSize: "nameSize",
	nameColor: "nameColor",
	waveMs: "waveMs",
	waveHeight: "waveHeight",
	staggerMs: "waveDelay",
	avatar: "avatarVisible",
	avatarSize: "avatarSize",
	ringWidth: "ringWidth",
	ringColor: "ringColor",
	glow: "haloSize",
	caption: "captionVisible",
	outline: "captionOutline",
	outlineColor: "captionOutlineColor",
} as const satisfies Record<string, keyof OverlayStyle>;

/** Settings of each part, besides `overlayLayout`. Resetting a part in the editor resets them. */
export const PART_FIELDS = {
	media: ["mediaRadius", "entranceMs", "entranceScale", "exitMs"],
	avatar: ["avatarVisible", "avatarSize", "ringWidth", "ringColor", "haloSize", "haloColor"],
	name: [
		"nameVisible",
		"nameSize",
		"nameUppercase",
		"nameColor",
		"nameOutline",
		"nameOutlineColor",
		"waveMs",
		"waveHeight",
		"waveDelay",
	],
	caption: [
		"captionVisible",
		"textPosition",
		"textSize",
		"captionUppercase",
		"textColor",
		"captionOutline",
		"captionOutlineColor",
	],
} as const satisfies Record<OverlayPart, readonly (keyof typeof SURPRISE_LOOK)[]>;

type Raw = Record<string, unknown>;
const record = (value: unknown): Raw =>
	value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : {};

/**
 * In schema 21, the editor kept colors, outlines, visibility and animations in `overlayLayout`, on
 * top of the look. Moves them to the settings of the form, and leaves only the layout behind.
 */
function moveFormerParts(saved: Raw, style: Raw) {
	const layout = record(saved.overlayLayout);
	const [media, avatar, name, caption] = OVERLAY_PARTS.map((part) => record(layout[part]));
	const surprise = saved.surpriseOverlay === true;
	const mediaSize = typeof saved.mediaSize === "number" ? saved.mediaSize : 60;
	const textSize = typeof saved.textSize === "number" ? saved.textSize : 20;
	// These were in px, or in % of the media. Sizes below are those of a 1080p screen.
	const nameSize = surprise ? Math.min(4.4, mediaSize / 7) * 10.8 : 16.2;
	const move = (from: unknown, to: keyof typeof SURPRISE_LOOK, convert = (n: number) => n) => {
		if (typeof from === "number") style[to] = Math.round(convert(from));
		else if (from && typeof from === "string") style[to] = from;
	};
	if (avatar.hidden === true) style.avatarVisible = false;
	if (name.hidden === true) style.nameVisible = false;
	if (caption.hidden === true) style.captionVisible = false;
	move(name.color, "nameColor");
	move(caption.color, "textColor");
	move(name.outline || undefined, "nameOutline", (px) => (100 * px) / nameSize);
	move(name.outlineColor, "nameOutlineColor");
	move(caption.outline || undefined, "captionOutline", (px) => (100 * px) / textSize);
	move(caption.outlineColor, "captionOutlineColor");
	move(avatar.outline || undefined, "ringWidth", (px) => (100 * px) / nameSize);
	move(avatar.outlineColor, "ringColor");
	if (surprise) move(avatar.outlineColor, "haloColor");
	move(media.radius, "mediaRadius", (percent) => (percent / 100) * mediaSize * 10.8);
	if (surprise) {
		move(media.enterMs, "entranceMs");
		move(media.amplitude, "entranceScale", (percent) => 100 - percent);
		if (media.enterMs === 0) style.entrance = "none";
		move(name.enterMs, "waveMs");
		move(name.amplitude, "waveHeight");
		if (name.enterMs === 0) style.nameWave = false;
	}
	move(media.exitMs, "exitMs");
	const moved = { hidden: false, outline: 0, outlineColor: "" };
	style.overlayLayout = {
		media: { ...media, radius: undefined },
		avatar: { ...avatar, ...moved },
		name: { ...name, ...moved },
		caption: { ...caption, ...moved },
	};
}

/**
 * Before schema 22, `surpriseOverlay` picked one of two fixed looks. Returns what that look showed
 * as individual settings. Older data has no `surpriseOverlay` and was always classic.
 */
export function styleFromFormerLook(saved: Raw): Raw {
	const { textPosition } = saved;
	const surprise = saved.surpriseOverlay === true;
	const {
		textSize: _size,
		textPosition: _position,
		textColor: _color,
		bgEnabled: _background,
		overlayLayout: _layout,
		...style
	} = surprise ? SURPRISE_LOOK : CLASSIC_LOOK;
	const out: Raw = { ...style };
	if (!surprise) {
		const onMedia = typeof textPosition !== "string" || textPosition.startsWith("overlay-");
		if (typeof textPosition !== "string") out.textPosition = CLASSIC_LOOK.textPosition;
		// Captions outside the media were in lower case.
		if (!onMedia) out.captionUppercase = false;
		// The outline showed 2px on the media and 1px outside it, whatever the text size. Letters now
		// cover the inner half of theirs.
		const textSize = typeof saved.textSize === "number" ? saved.textSize : CLASSIC_LOOK.textSize;
		out.captionOutline = Math.round((onMedia ? 400 : 200) / textSize);
	} else {
		// Names took the text color, and the caption at the bottom sat across the edge.
		if (typeof saved.textColor === "string") out.nameColor = saved.textColor;
		if (textPosition === "overlay-bottom") out.textPosition = SURPRISE_LOOK.textPosition;
		const former = saved.surpriseStyle;
		if (former && typeof former === "object") {
			const values = former as Raw;
			for (const [from, to] of Object.entries(FORMER_FIELDS)) {
				if (typeof values[from] === typeof style[to]) out[to] = values[from];
			}
			// One color and one outline used to serve two elements each.
			out.haloColor = out.ringColor;
			out.nameOutline = out.captionOutline;
			out.nameOutlineColor = out.captionOutlineColor;
			if (values.waveMs === 0) out.nameWave = false;
			if (values.zoomMs === 0) out.entrance = "none";
			// Corners were in % of the screen height, 1080px on most screens.
			if (typeof values.corners === "number") out.mediaRadius = values.corners * 10.8;
		}
	}
	if (saved.overlayLayout) moveFormerParts(saved, out);
	return out;
}

/** Whether applying the profile would change nothing. */
export function isProfileInUse(
	profile: OverlayProfile,
	current: Partial<OverlayProfileSettings>,
): boolean {
	return Object.entries(profile.settings).every(
		([field, value]) =>
			JSON.stringify(current[field as keyof OverlayProfileSettings]) === JSON.stringify(value),
	);
}

/** The two MemeOver profiles, always the same, then the user's own. */
export function withBuiltInProfiles(saved: readonly OverlayProfile[]): OverlayProfile[] {
	const builtIn = { createdAt: 0, updatedAt: 0 };
	return [
		{
			...builtIn,
			id: SURPRISE_PROFILE_ID,
			name: "Surprise effect",
			settings: SURPRISE_LOOK,
		},
		{
			...builtIn,
			id: CLASSIC_PROFILE_ID,
			name: "MemeOver Classic",
			settings: CLASSIC_LOOK,
		},
		...saved.filter(
			({ id, settings }) =>
				id !== SURPRISE_PROFILE_ID &&
				id !== CLASSIC_PROFILE_ID &&
				// Surprise itself could end up saved there.
				(id !== BEFORE_SURPRISE_PROFILE_ID || settings.authorStyle !== SURPRISE_LOOK.authorStyle),
		),
	];
}
