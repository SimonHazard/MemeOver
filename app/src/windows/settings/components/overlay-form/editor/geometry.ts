import {
	type OverlayLayout,
	type OverlayPart,
	type PartAtX,
	type PartAtY,
	OVERLAY_PARTS as parts,
} from "@/shared/overlay-layout";
import type { TextPosition } from "@/shared/types";

export { parts };

export type AttachedPart = Exclude<OverlayPart, "media">;
export interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}
export interface Placement {
	overlayLayout: OverlayLayout;
	textPosition: TextPosition;
}

export const SNAP_PX = 6;
/** Extra distance before a dragged part leaves the place it is attached to. */
const HOLD_PX = 8;

export function limit(n: number, min = -100, max = 100) {
	return Math.max(min, Math.min(max, Math.round(n * 10) / 10));
}

export const centerOf = ({ left, right, top, bottom }: Box) => ({
	x: (left + right) / 2,
	y: (top + bottom) / 2,
});

/** The avatar and the name move together unless one of them is locked or they were separated. */
export function movedWith(
	layout: OverlayLayout,
	part: AttachedPart,
	linked: boolean,
): AttachedPart[] {
	if (!linked || part === "caption") return [part];
	const other = part === "name" ? "avatar" : "name";
	return layout[other].locked ? [part] : [part, other];
}

export function moveParts(
	layout: OverlayLayout,
	part: OverlayPart,
	dx: number,
	dy: number,
	linked: boolean,
): OverlayLayout {
	if (part === "media") {
		const { media } = layout;
		if (media.locked) return layout;
		return { ...layout, media: { ...media, x: limit(media.x + dx), y: limit(media.y + dy) } };
	}
	if (layout[part].locked) return layout;
	const next = { ...layout };
	for (const key of movedWith(layout, part, linked)) {
		const current = layout[key];
		next[key] = { ...current, dx: limit(current.dx + dx), dy: limit(current.dy + dy) };
	}
	return next;
}

export function snap(delta: number, center: number, length: number) {
	const gap = length / 2 - center;
	return Math.abs(delta - gap) < SNAP_PX ? gap : delta;
}

function closest<T extends string>(current: T, distances: [T, number][]): T {
	let best = current;
	let least = Number.POSITIVE_INFINITY;
	for (const [place, distance] of distances) {
		const weighed = Math.abs(distance) - (place === current ? HOLD_PX : 0);
		if (weighed < least) {
			best = place;
			least = weighed;
		}
	}
	return best;
}

/**
 * Closest place on the media for a dropped part. The remaining distance is stored in % of the
 * screen, so it stays small and the part keeps its place on a media of another shape.
 */
export function attach({
	part,
	box,
	media,
	gap,
	lettering,
	font,
	current,
}: {
	part: AttachedPart;
	box: Box;
	media: Box;
	/** Distance the renderer leaves around the media, in px like the rest. */
	gap: number;
	lettering: boolean;
	/** Size of the caption text. */
	font: number;
	current: { atX: PartAtX; atY: PartAtY; textPosition: TextPosition };
}): { atX: PartAtX; atY: PartAtY; textPosition: TextPosition } {
	const usualX = part !== "caption" && lettering ? "left" : "center";
	const center = centerOf(box);
	const middle = centerOf(media);
	const isBeside = center.y > media.top && center.y < media.bottom;
	const x = closest<PartAtX>(current.atX || usualX, [
		// First, so it wins when the part is as wide as the media.
		["center", center.x - middle.x],
		["left", box.left - media.left],
		["right", box.right - media.right],
		...(isBeside
			? ([
					["before", box.right - media.left + gap],
					["after", box.left - media.right - gap],
				] as [PartAtX, number][])
			: []),
	]);
	const atX = x === usualX ? "" : x;
	const outside = x === "before" || x === "after";
	const top = box.top - media.top - gap;
	const bottom = box.bottom - media.bottom + gap;
	if (part === "caption") {
		const textPosition = closest<TextPosition>(current.textPosition, [
			["overlay-top", top],
			["overlay-middle", center.y - middle.y],
			["overlay-bottom", bottom],
			...(outside
				? []
				: ([
						["above", box.bottom - media.top + gap],
						["below", box.top - media.bottom - gap],
						["overlay-edge", box.top - media.bottom + 1.2 * font],
					] as [TextPosition, number][])),
		]);
		return { atX, atY: "", textPosition };
	}
	const overlap = lettering ? 0.3 * (box.bottom - box.top) : -gap;
	const atY = closest<PartAtY>(current.atY, [
		...(outside
			? []
			: ([
					["", box.bottom - media.top - overlap],
					["below", box.top - media.bottom - gap],
				] as [PartAtY, number][])),
		["top", top],
		["middle", center.y - middle.y],
		["bottom", bottom],
	]);
	return { atX, atY, textPosition: current.textPosition };
}

export function hitPart(root: Element, x: number, y: number) {
	for (const part of [...parts].reverse()) {
		const element = root.querySelector(`[data-overlay-part="${part}"]`);
		if (!element) continue;
		const box = element.getBoundingClientRect();
		if (
			box.width &&
			x >= box.left &&
			x <= box.right &&
			y >= box.top &&
			y <= box.bottom &&
			getComputedStyle(element).visibility !== "hidden"
		)
			return part;
	}
}
