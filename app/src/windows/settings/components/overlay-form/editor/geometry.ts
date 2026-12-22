import {
	type OverlayLayout,
	type OverlayPart,
	OVERLAY_PARTS as parts,
} from "@/shared/overlay-layout";

export { parts };

export function limit(n: number, min = -100, max = 100) {
	return Math.max(min, Math.min(max, Math.round(n * 10) / 10));
}

export function moveParts(
	layout: OverlayLayout,
	part: OverlayPart,
	dx: number,
	dy: number,
	group: boolean,
) {
	const next = { ...layout };
	for (const key of parts) {
		const current = layout[key];
		if (current.locked || (!group && key !== part)) continue;
		next[key] = { ...current, x: limit(current.x + dx), y: limit(current.y + dy) };
	}
	return next;
}

export function snap(delta: number, center: number, length: number) {
	const gap = length / 2 - center;
	return Math.abs(delta - gap) < 5 ? gap : delta;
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
