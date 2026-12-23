/** How the author is laid out: a pill above the media, or large lettering across its top edge. */
export const AUTHOR_STYLES = ["lettering", "badge"] as const;
export type AuthorStyle = (typeof AUTHOR_STYLES)[number];

export const ENTRANCES = ["surge", "bounce", "fade", "none"] as const;
export type Entrance = (typeof ENTRANCES)[number];

/** Minimum, maximum, slider step and displayed unit. Outlines, ring and halo are % of the font. */
export const STYLE_RANGES = {
	nameSize: [50, 300, 5, "%"],
	nameOutline: [0, 30, 1, "%"],
	badgeOpacity: [0, 100, 1, "%"],
	avatarSize: [50, 300, 5, "%"],
	ringWidth: [0, 25, 1, "%"],
	haloSize: [0, 150, 5, "%"],
	captionOutline: [0, 30, 1, "%"],
	mediaRadius: [0, 60, 1, "px"],
	entranceMs: [50, 1500, 10, "ms"],
	entranceScale: [1, 100, 1, "%"],
	waveMs: [100, 1000, 20, "ms"],
	waveHeight: [0, 50, 1, "%"],
	waveDelay: [0, 100, 5, "ms"],
	exitMs: [50, 800, 10, "ms"],
} as const;
export type StyleRange = keyof typeof STYLE_RANGES;

export const STYLE_COLORS = [
	"nameColor",
	"nameOutlineColor",
	"badgeColor",
	"ringColor",
	"haloColor",
	"captionOutlineColor",
] as const;
export const STYLE_SWITCHES = [
	"nameVisible",
	"nameUppercase",
	"nameWave",
	"avatarVisible",
	"captionVisible",
	"captionUppercase",
] as const;

/** Look of the author, caption and animations. Every field works whatever the others are set to. */
export type OverlayStyle = Record<StyleRange, number> &
	Record<(typeof STYLE_COLORS)[number], string> &
	Record<(typeof STYLE_SWITCHES)[number], boolean> & {
		authorStyle: AuthorStyle;
		entrance: Entrance;
	};

/** Duration and starting size that suit each entrance. */
export const ENTRANCE_TIMING: Record<
	Entrance,
	Pick<OverlayStyle, "entranceMs" | "entranceScale">
> = {
	surge: { entranceMs: 160, entranceScale: 2 },
	bounce: { entranceMs: 280, entranceScale: 30 },
	fade: { entranceMs: 200, entranceScale: 100 },
	none: { entranceMs: 160, entranceScale: 2 },
};

/** A timing left untouched follows the entrance. One set by the user stays. */
export function changeEntrance(
	current: Pick<OverlayStyle, "entrance" | "entranceMs" | "entranceScale">,
	entrance: Entrance,
) {
	const before = ENTRANCE_TIMING[current.entrance];
	const after = ENTRANCE_TIMING[entrance];
	return {
		entrance,
		entranceMs: current.entranceMs === before.entranceMs ? after.entranceMs : current.entranceMs,
		entranceScale:
			current.entranceScale === before.entranceScale ? after.entranceScale : current.entranceScale,
	};
}
