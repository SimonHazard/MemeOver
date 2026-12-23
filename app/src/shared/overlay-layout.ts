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

export const partStyleSchema = z.object({
	radius: bounded(0, 50, 0).optional(),
	enterMs: bounded(0, 800, 160).optional(),
	delayMs: bounded(0, 300, 0).optional(),
	amplitude: bounded(0, 100, 0).optional(),
	exitMs: bounded(0, 800, 130).optional(),
	x: bounded(-100, 100, 0),
	y: bounded(-100, 100, 0),
	scale: bounded(10, 400, 100),
	opacity: bounded(0, 100, 100),
	hidden: z.boolean().catch(false),
	locked: z.boolean().catch(false),
	width: bounded(10, 200, 100),
	font: z.enum(PART_FONTS).catch("inherit"),
	weight: weightSchema,
	color: optionalHexColorSchema,
	outlineColor: optionalHexColorSchema,
	shadowColor: optionalHexColorSchema,
	outline: bounded(0, 10, 0),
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
	return (
		part.radius === undefined &&
		part.enterMs === undefined &&
		part.delayMs === undefined &&
		part.amplitude === undefined &&
		part.exitMs === undefined &&
		part.x === defaultPartStyle.x &&
		part.y === defaultPartStyle.y &&
		part.scale === defaultPartStyle.scale &&
		part.opacity === defaultPartStyle.opacity &&
		part.hidden === defaultPartStyle.hidden &&
		part.locked === defaultPartStyle.locked &&
		part.width === defaultPartStyle.width &&
		part.font === defaultPartStyle.font &&
		part.weight === defaultPartStyle.weight &&
		part.color === defaultPartStyle.color &&
		part.outlineColor === defaultPartStyle.outlineColor &&
		part.shadowColor === defaultPartStyle.shadowColor &&
		part.outline === defaultPartStyle.outline &&
		part.shadow === defaultPartStyle.shadow &&
		part.align === defaultPartStyle.align &&
		part.lineHeight === defaultPartStyle.lineHeight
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
	return {
		media: {
			...layout.media,
			outline: layout.media.outline * scale,
			shadow: layout.media.shadow * scale,
		},
		avatar: {
			...layout.avatar,
			outline: layout.avatar.outline * scale,
			shadow: layout.avatar.shadow * scale,
		},
		name: {
			...layout.name,
			outline: layout.name.outline * scale,
			shadow: layout.name.shadow * scale,
		},
		caption: {
			...layout.caption,
			outline: layout.caption.outline * scale,
			shadow: layout.caption.shadow * scale,
		},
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

export interface BaseTranslate {
	x?: string;
	y?: string;
	/** Emit translate even when x and y are 0 (used when a dynamic base override replaces CSS positioning). */
	force?: boolean;
}

export function buildPartTranslate(
	x: number,
	y: number,
	units: OverlayLayoutUnits,
	base?: BaseTranslate,
): string | undefined {
	if (x === 0 && y === 0 && !base?.force) return undefined;
	return `${combineOffset(base?.x, x, units.vw)} ${combineOffset(base?.y, y, units.vh)}`;
}

function buildDropShadowArgs(
	shadow: number,
	shadowColor: string,
	units: OverlayLayoutUnits,
): string {
	const color = shadowColor || DEFAULT_SHADOW_COLOR;
	const yOffset = roundPx(shadow * 0.2);
	return `0 ${units.px(yOffset)} ${units.px(shadow)} ${color}`;
}

export interface BoxPartStyleOptions {
	baseTranslate?: BaseTranslate;
	/** Applied only when outline > 0 so the outline follows rounded media or avatars. */
	outlineRadius?: string;
	/** CSS custom property to recolor when outlineColor is set (e.g. "--ring-color"). */
	ringColorVar?: string;
	/** Keeps media players mounted so load, timer and audio playback keep working while visually hidden. */
	hideWithVisibility?: boolean;
}

/**
 * Style overrides for box parts (media, avatar). Returns an empty object when the part is
 * neutral so default rendering and existing transform animations stay untouched.
 */
export function buildBoxPartStyle(
	part: PartStyle,
	units: OverlayLayoutUnits,
	options?: BoxPartStyleOptions,
): CSSProperties {
	const style: CSSProperties & Record<string, string | number | undefined> = {};
	const translate = buildPartTranslate(part.x, part.y, units, options?.baseTranslate);
	if (translate !== undefined) style.translate = translate;
	if (part.scale !== 100) style.scale = String(part.scale / 100);
	if (part.opacity !== 100) style.opacity = part.opacity / 100;
	if (part.hidden && options?.hideWithVisibility) style.visibility = "hidden";
	if (part.outline > 0) {
		style.outline = `${units.px(part.outline)} solid ${part.outlineColor || "#000000"}`;
		if (options?.outlineRadius) style.borderRadius = options.outlineRadius;
	}
	if (part.outlineColor && options?.ringColorVar) {
		style[options.ringColorVar] = part.outlineColor;
	}
	if (part.shadow > 0) {
		style.filter = `drop-shadow(${buildDropShadowArgs(part.shadow, part.shadowColor, units)})`;
	}
	if (part.radius !== undefined) {
		style.borderRadius = `${part.radius}%`;
		style["--part-radius"] = style.borderRadius;
	}
	if (part.enterMs !== undefined) style["--zoom-duration"] = `${part.enterMs}ms`;
	if (part.delayMs !== undefined) style["--zoom-delay"] = `${part.delayMs}ms`;
	if (part.amplitude !== undefined) style["--zoom-from"] = String(1 - part.amplitude / 100);
	return style;
}

export interface TextPartStyleOptions {
	baseTranslate?: BaseTranslate;
	/** Inherited CSS text-shadow in Classic mode (e.g. 4-directional black caption outline). */
	defaultTextShadow?: string;
	/** Default stroke color when outline > 0 and outlineColor is empty. */
	defaultOutlineColor?: string;
	/** When true, outlineColor alone recolors Surprise's inherited --outline-color variable. */
	surpriseOutline?: boolean;
	/** When true, shadowColor alone recolors Surprise's inherited 0.045em drop shadow. */
	surpriseTextShadow?: boolean;
}

/**
 * Style overrides for text parts (name, caption). Returns an empty object when the part is
 * neutral so default rendering and existing animations stay untouched.
 */
export function buildTextPartStyle(
	part: PartStyle,
	units: OverlayLayoutUnits,
	options?: TextPartStyleOptions,
): CSSProperties {
	const style: CSSProperties & Record<string, string | number | undefined> = {};
	const translate = buildPartTranslate(part.x, part.y, units, options?.baseTranslate);
	if (translate !== undefined) style.translate = translate;
	if (part.scale !== 100) style.scale = String(part.scale / 100);
	if (part.opacity !== 100) style.opacity = part.opacity / 100;
	if (part.font !== "inherit") style.fontFamily = PART_FONT_STACK[part.font];
	if (part.weight !== 0) style.fontWeight = part.weight;
	if (part.color) style.color = part.color;
	if (part.align !== "inherit") style.textAlign = part.align;
	if (part.lineHeight !== 0) style.lineHeight = part.lineHeight;

	if (part.outline > 0) {
		const outlineColor = part.outlineColor || options?.defaultOutlineColor || "#000000";
		style.paintOrder = "stroke fill";
		style.WebkitTextStroke = `${units.px(part.outline)} ${outlineColor}`;
		if (options?.surpriseOutline) style["--outline-color"] = outlineColor;
		if (part.shadow > 0) {
			style.textShadow = buildDropShadowArgs(part.shadow, part.shadowColor, units);
		} else if (part.shadowColor && options?.surpriseTextShadow) {
			style.textShadow = `0 0.045em 0.05em ${part.shadowColor}`;
		} else if (options?.defaultTextShadow) {
			style.textShadow = "none";
		}
	} else {
		if (part.outlineColor && options?.surpriseOutline) {
			style["--outline-color"] = part.outlineColor;
		}
		if (options?.surpriseTextShadow) {
			if (part.shadow > 0) {
				style.textShadow = buildDropShadowArgs(part.shadow, part.shadowColor, units);
			} else if (part.shadowColor) {
				style.textShadow = `0 0.045em 0.05em ${part.shadowColor}`;
			}
		} else {
			let baseShadow = options?.defaultTextShadow;
			if (baseShadow) {
				if (part.outlineColor) {
					baseShadow = baseShadow.replace(/#000/g, part.outlineColor);
				}
				if (part.shadowColor && part.shadow === 0) {
					baseShadow = baseShadow.replace(/rgba\(0,0,0,0\.9\)/g, part.shadowColor);
				}
			}
			if (part.shadow > 0) {
				const drop = buildDropShadowArgs(part.shadow, part.shadowColor, units);
				style.textShadow = baseShadow ? `${baseShadow}, ${drop}` : drop;
			} else if (baseShadow && (part.outlineColor || part.shadowColor)) {
				style.textShadow = baseShadow;
			}
		}
	}

	if (part.enterMs !== undefined) style["--wave-duration"] = `${part.enterMs}ms`;
	if (part.amplitude !== undefined) style["--wave-rise"] = `${part.amplitude / 100}em`;
	return style;
}
