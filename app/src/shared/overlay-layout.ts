import type { CSSProperties } from "react";
import { z } from "zod";

export const OVERLAY_PARTS = ["media", "avatar", "name", "caption"] as const;
export type OverlayPart = (typeof OVERLAY_PARTS)[number];

export const PART_FONTS = ["inherit", "Arial", "Georgia", "Impact", "monospace"] as const;
export type PartFont = (typeof PART_FONTS)[number];

export const PART_WEIGHTS = [0, 400, 700, 900] as const;
export type PartWeight = (typeof PART_WEIGHTS)[number];

export const PART_ALIGNS = ["inherit", "left", "center", "right"] as const;
export type PartAlign = (typeof PART_ALIGNS)[number];

const HEX_OR_EMPTY_REGEX = /^(|#[0-9a-fA-F]{6})$/;

function bounded(min: number, max: number, fallback: number) {
	return z
		.number()
		.min(min)
		.max(max)
		.catch((ctx) => {
			if (typeof ctx.input !== "number" || !Number.isFinite(ctx.input)) return fallback;
			const clamped = Math.max(min, Math.min(max, ctx.input));
			return clamped === 0 ? 0 : clamped;
		});
}

const lineHeightSchema = z.union([z.literal(0), z.number().min(1).max(2)]).catch((ctx) => {
	if (typeof ctx.input !== "number" || !Number.isFinite(ctx.input) || ctx.input <= 0) return 0;
	return Math.max(1, Math.min(2, ctx.input));
});

const weightSchema = z
	.union([z.literal(0), z.literal(400), z.literal(700), z.literal(900)])
	.catch(0);

const optionalHexColorSchema = z.string().regex(HEX_OR_EMPTY_REGEX).catch("");

/**
 * Place and lettering of one part. Colors, text outlines, visibility and animations live in
 * `OverlayStyle`, so the editor and the form change the same settings.
 */
export const partStyleSchema = z.object({
	/** Avatar only, in % of its size. Round when absent. */
	radius: bounded(0, 50, 50).optional(),
	x: bounded(-100, 100, 0),
	y: bounded(-100, 100, 0),
	scale: bounded(10, 400, 100),
	opacity: bounded(0, 100, 100),
	/** Media only. The other parts have their own visibility setting. */
	hidden: z.boolean().catch(false),
	locked: z.boolean().catch(false),
	width: bounded(10, 200, 100),
	font: z.enum(PART_FONTS).catch("inherit"),
	weight: weightSchema,
	/** Media only, in px. */
	outline: bounded(0, 10, 0),
	outlineColor: optionalHexColorSchema,
	shadowColor: optionalHexColorSchema,
	shadow: bounded(0, 30, 0),
	align: z.enum(PART_ALIGNS).catch("inherit"),
	lineHeight: lineHeightSchema,
});

export type PartStyle = z.infer<typeof partStyleSchema>;

export const defaultPartStyle: PartStyle = partStyleSchema.parse({});

function fallbackPartStyle(): PartStyle {
	return { ...defaultPartStyle };
}

export const overlayLayoutSchema = z.object({
	media: partStyleSchema.catch(fallbackPartStyle),
	avatar: partStyleSchema.catch(fallbackPartStyle),
	name: partStyleSchema.catch(fallbackPartStyle),
	caption: partStyleSchema.catch(fallbackPartStyle),
});

export type OverlayLayout = Record<OverlayPart, PartStyle>;

export const defaultOverlayLayout: OverlayLayout = overlayLayoutSchema.parse({});

export function createDefaultOverlayLayout(): OverlayLayout {
	return {
		media: { ...defaultPartStyle },
		avatar: { ...defaultPartStyle },
		name: { ...defaultPartStyle },
		caption: { ...defaultPartStyle },
	};
}

export function normalizeOverlayLayout(value: unknown): OverlayLayout {
	const parsed = overlayLayoutSchema.safeParse(value);
	return parsed.success ? parsed.data : createDefaultOverlayLayout();
}

export function isDefaultPartStyle(part: PartStyle): boolean {
	return (Object.keys(part) as (keyof PartStyle)[]).every(
		(key) => part[key] === defaultPartStyle[key],
	);
}

/** Keeps the look of each part but leaves it at its natural place. */
export function withoutOffsets(layout: OverlayLayout): OverlayLayout {
	return {
		media: { ...layout.media, x: 0, y: 0 },
		avatar: { ...layout.avatar, x: 0, y: 0 },
		name: { ...layout.name, x: 0, y: 0 },
		caption: { ...layout.caption, x: 0, y: 0 },
	};
}

/** Scales pixel-based layout properties (outline, shadow) for a browser source at another resolution. */
export function scaleOverlayLayoutPixels(layout: OverlayLayout, scale: number): OverlayLayout {
	if (scale === 1) return layout;
	const scaled = (part: PartStyle): PartStyle => ({
		...part,
		outline: part.outline * scale,
		shadow: part.shadow * scale,
	});
	return {
		media: scaled(layout.media),
		avatar: scaled(layout.avatar),
		name: scaled(layout.name),
		caption: scaled(layout.caption),
	};
}

// ─── Rendering helpers ────────────────────────────────────────────────────────

export interface OverlayLayoutUnits {
	vw: "vw" | "cqw";
	vh: "vh" | "cqh";
	px: (value: number) => string;
}

export const OVERLAY_LIVE_UNITS: OverlayLayoutUnits = {
	vw: "vw",
	vh: "vh",
	px: (value) => `${value}px`,
};

export function previewLayoutUnits(monitorHeight: number): OverlayLayoutUnits {
	const safeHeight = Number.isFinite(monitorHeight) && monitorHeight > 0 ? monitorHeight : 1080;
	return {
		vw: "cqw",
		vh: "cqh",
		px: (value) => `calc(${value} * 100cqh / ${safeHeight})`,
	};
}

const PART_FONT_STACK: Record<Exclude<PartFont, "inherit">, string> = {
	Arial: 'Arial, "Helvetica Neue", Helvetica, sans-serif',
	Georgia: 'Georgia, "Times New Roman", serif',
	Impact: 'Impact, "Arial Black", Haettenschweiler, sans-serif',
	monospace: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
};

const DEFAULT_SHADOW_COLOR = "rgba(0, 0, 0, 0.85)";

function roundPx(value: number): number {
	return Math.round(value * 100) / 100;
}

function combineOffset(base: string | undefined, offset: number, unit: string): string {
	if (!base) return `${offset}${unit}`;
	if (offset === 0) return base;
	return offset > 0
		? `calc(${base} + ${offset}${unit})`
		: `calc(${base} - ${Math.abs(offset)}${unit})`;
}

/** Translate already applied by the stylesheet, which an inline one replaces. */
export interface BaseTranslate {
	x?: string;
	y?: string;
}

export function buildPartTranslate(
	x: number,
	y: number,
	units: OverlayLayoutUnits,
	base?: BaseTranslate,
): string | undefined {
	if (x === 0 && y === 0) return undefined;
	return `${combineOffset(base?.x, x, units.vw)} ${combineOffset(base?.y, y, units.vh)}`;
}

function dropShadow({ shadow, shadowColor }: PartStyle, units: OverlayLayoutUnits): string {
	return `0 ${units.px(roundPx(shadow * 0.2))} ${units.px(shadow)} ${shadowColor || DEFAULT_SHADOW_COLOR}`;
}

function buildPlacement(
	part: PartStyle,
	units: OverlayLayoutUnits,
	base?: BaseTranslate,
): CSSProperties {
	const style: CSSProperties = {};
	const translate = buildPartTranslate(part.x, part.y, units, base);
	if (translate !== undefined) style.translate = translate;
	if (part.scale !== 100) style.scale = String(part.scale / 100);
	if (part.opacity !== 100) style.opacity = part.opacity / 100;
	return style;
}

/**
 * Style overrides for the media and the avatar. Empty when the part is neutral, so the default
 * rendering and the entrance animations stay untouched.
 */
export function buildBoxPartStyle(
	part: PartStyle,
	units: OverlayLayoutUnits,
	/** Corners of the content, so the outline follows them. */
	outlineRadius?: string,
): CSSProperties {
	const style = buildPlacement(part, units);
	if (part.outline > 0) {
		style.outline = `${units.px(part.outline)} solid ${part.outlineColor || "#000000"}`;
		if (outlineRadius) style.borderRadius = outlineRadius;
	}
	if (part.shadow > 0) style.filter = `drop-shadow(${dropShadow(part, units)})`;
	return style;
}

/** Style overrides for the name and the caption. Empty when the part is neutral. */
export function buildTextPartStyle(
	part: PartStyle,
	units: OverlayLayoutUnits,
	base?: BaseTranslate,
): CSSProperties {
	const style: CSSProperties & { "--part-shadow"?: string } = buildPlacement(part, units, base);
	if (part.font !== "inherit") style.fontFamily = PART_FONT_STACK[part.font];
	if (part.weight !== 0) style.fontWeight = part.weight;
	if (part.align !== "inherit") style.textAlign = part.align;
	if (part.lineHeight !== 0) style.lineHeight = part.lineHeight;
	// Added to the outline by `.overlay-outline`, which would otherwise lose its own shadows.
	if (part.shadow > 0) style["--part-shadow"] = dropShadow(part, units);
	return style;
}

/** A width or an alignment needs a fixed box: the text otherwise hugs its content. */
export function buildTextPartWidth(part: PartStyle, width: string): CSSProperties {
	if (part.width === 100 && part.align === "inherit") return {};
	const fixed = `calc((${width}) * ${part.width / 100})`;
	return { width: fixed, maxWidth: fixed };
}
