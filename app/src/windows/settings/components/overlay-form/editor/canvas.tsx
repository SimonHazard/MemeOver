import { type PointerEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { OverlayPart, PartAtX } from "@/shared/overlay-layout";
import type { TextPosition } from "@/shared/types";
import {
	type AttachedPart,
	attach,
	type Box,
	centerOf,
	hitPart,
	limit,
	movedWith,
	moveParts,
	type Placement,
	SNAP_PX,
	snap,
} from "./geometry";

/** A part to bring back to a place, whatever it is attached to. */
interface Target {
	parts: AttachedPart[];
	/** Of its center, on the screen or from the corner of the media. */
	from: "screen" | "media";
	x: number;
	y: number;
	snaps: boolean;
}

interface Drag {
	id: number;
	part: OverlayPart;
	placement: Placement;
	frame: DOMRect;
	box: Box;
	/** The avatar or name that stays on the media when the other one moves alone. */
	other?: Target;
	startX: number;
	startY: number;
	resize: boolean;
	/** Whether this gesture already has its undo step. */
	stepped: boolean;
}

const LINES_X: Record<Exclude<PartAtX, "">, number> = {
	before: 0,
	left: 0,
	center: 0.5,
	right: 1,
	after: 1,
};
const LINES_Y: Record<string, number> = {
	"": 0,
	top: 0,
	above: 0,
	"overlay-top": 0,
	middle: 0.5,
	"overlay-middle": 0.5,
	bottom: 1,
	below: 1,
	"overlay-bottom": 1,
	"overlay-edge": 1,
};

function boxOf(root: Element, parts: OverlayPart[]): Box | null {
	const boxes = parts.flatMap(
		(part) => root.querySelector(`[data-overlay-part="${part}"]`)?.getBoundingClientRect() ?? [],
	);
	if (!boxes.length) return null;
	return {
		left: Math.min(...boxes.map((box) => box.left)),
		top: Math.min(...boxes.map((box) => box.top)),
		right: Math.max(...boxes.map((box) => box.right)),
		bottom: Math.max(...boxes.map((box) => box.bottom)),
	};
}

export function Canvas({
	children,
	selected,
	select,
	placement,
	lettering,
	change,
	linked,
	guides,
}: {
	children: ReactNode;
	selected: OverlayPart;
	select: (part: OverlayPart) => void;
	placement: Placement;
	/** Author style, which sets the usual place of the avatar and the name. */
	lettering: boolean;
	change: (next: Partial<Placement>, merge?: boolean) => void;
	/** Moves the avatar and the name together. */
	linked: boolean;
	guides: boolean;
}) {
	const { t } = useTranslation();
	const root = useRef<HTMLDivElement>(null);
	const drag = useRef<Drag | null>(null);
	const [box, setBox] = useState<DOMRect | null>(null);
	const [active, setActive] = useState(false);
	const [lines, setLines] = useState<{ x?: number; y?: number }>({});
	const targets = useRef<Target[]>([]);
	const layout = placement.overlayLayout;
	const current = layout[selected];
	useLayoutEffect(() => {
		const container = root.current;
		if (!container) return;
		// Transforms and sample replacement do not necessarily trigger ResizeObserver.
		const stage = container.querySelector(".memo-preview-stage");
		function measure() {
			const target = stage?.querySelector(`[data-overlay-part="${selected}"]`);
			if (!target || current.hidden) {
				setBox(null);
				return;
			}
			if (!container) return;
			const origin = container.getBoundingClientRect();
			const rect = target.getBoundingClientRect();
			// The opening dialog is scaled, but the frame is placed inside it.
			const scale = origin.width / Number.parseFloat(getComputedStyle(container).width) || 1;
			setBox(
				new DOMRect(
					(rect.left - origin.left) / scale,
					(rect.top - origin.top) / scale,
					rect.width / scale,
					rect.height / scale,
				),
			);
		}
		const observer = new ResizeObserver(measure);
		observer.observe(container);
		const mutations = new MutationObserver(measure);
		if (stage)
			mutations.observe(stage, {
				attributes: true,
				childList: true,
				subtree: true,
				characterData: true,
			});
		measure();
		container.addEventListener("animationend", measure);
		return () => {
			observer.disconnect();
			mutations.disconnect();
			container.removeEventListener("animationend", measure);
		};
	}, [selected, current.hidden]);
	/** One gesture is one undo step. The guides can hold its first pixels. */
	function commit(next: Partial<Placement>) {
		const d = drag.current;
		if (!d) return;
		change(next, d.stepped);
		d.stepped = true;
	}

	/** Turns the place of each target on the screen into its distance from where it is attached. */
	function settle() {
		const d = drag.current;
		const container = root.current;
		if (!d || !container) return;
		const next = { ...layout };
		let changed = false;
		const unit = d.frame.height / 100;
		const shown: typeof lines = {};
		const media = boxOf(container, ["media"]);
		if (!media) return;
		for (const { parts, from, x, y, snaps } of targets.current) {
			const box = boxOf(container, parts);
			if (!box) continue;
			const center = centerOf(box);
			if (from === "media") {
				center.x -= media.left;
				center.y -= media.top;
			}
			for (const [axis, distance] of [
				["dx", x - center.x],
				["dy", y - center.y],
			] as const) {
				const lead = next[parts[0]][axis];
				const wanted = lead + distance / unit;
				const held = snaps && Math.abs(wanted * unit) < SNAP_PX;
				const delta = (held ? 0 : limit(wanted)) - lead;
				if (held) {
					const part = parts[0];
					const usual = part !== "caption" && lettering ? "left" : "center";
					const at = part === "caption" ? placement.textPosition : layout[part].atY;
					if (axis === "dx")
						shown.x =
							media.left +
							(media.right - media.left) * LINES_X[layout[part].atX || usual] -
							d.frame.left;
					else shown.y = media.top + (media.bottom - media.top) * LINES_Y[at] - d.frame.top;
				}
				if (Math.abs(delta) < 0.1) continue;
				changed = true;
				for (const part of parts)
					next[part] = { ...next[part], [axis]: limit(next[part][axis] + delta) };
			}
		}
		if (guides && (shown.x !== lines.x || shown.y !== lines.y)) setLines(shown);
		if (changed) commit({ overlayLayout: next });
	}

	// Attaching a part elsewhere can also move the media. This runs before the browser paints.
	const settled = useRef(placement);
	useLayoutEffect(() => {
		if (settled.current === placement) return;
		const attached =
			settled.current.textPosition !== placement.textPosition ||
			(["avatar", "name", "caption"] as const).some(
				(part) =>
					settled.current.overlayLayout[part].atX !== placement.overlayLayout[part].atX ||
					settled.current.overlayLayout[part].atY !== placement.overlayLayout[part].atY,
			);
		settled.current = placement;
		if (attached) settle();
	});

	function start(e: PointerEvent<HTMLButtonElement>) {
		const container = root.current;
		if (!container || !e.isPrimary || e.button !== 0) return;
		const resize = e.target instanceof Element && !!e.target.closest("[data-resize]");
		const part = resize ? selected : hitPart(container, e.clientX, e.clientY);
		if (!part) return;
		select(part);
		const group = part === "media" || resize ? [part] : movedWith(layout, part, linked);
		const box = boxOf(container, group);
		const media = boxOf(container, ["media"]);
		const frame = container.querySelector(".memo-preview-stage")?.getBoundingClientRect();
		if (!box || !media || !frame || layout[part].locked) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		targets.current = [];
		const alone = part === "avatar" ? "name" : part === "name" ? "avatar" : undefined;
		const stays = alone && group.length === 1 && !resize ? boxOf(container, [alone]) : null;
		drag.current = {
			id: e.pointerId,
			part,
			placement,
			frame,
			box,
			other:
				alone && stays
					? {
							parts: [alone],
							from: "media",
							x: centerOf(stays).x - media.left,
							y: centerOf(stays).y - media.top,
							snaps: false,
						}
					: undefined,
			startX: e.clientX,
			startY: e.clientY,
			resize,
			stepped: false,
		};
	}
	function move(e: PointerEvent<HTMLButtonElement>) {
		const d = drag.current;
		const container = root.current;
		if (!d || !container || d.id !== e.pointerId) return;
		const { part, box, frame } = d;
		const base = d.placement.overlayLayout;
		const [width, height] = [box.right - box.left, box.bottom - box.top];
		let dx = e.clientX - d.startX;
		let dy = e.clientY - d.startY;
		if (!active && Math.hypot(dx, dy) < 2) return;
		setActive(true);
		if (d.resize) {
			const factor = 1 + (2 * (dx * width + dy * height)) / (width ** 2 + height ** 2);
			const scale = limit(base[part].scale * factor, 10, 400);
			if (scale !== layout[part].scale)
				commit({ overlayLayout: { ...base, [part]: { ...base[part], scale } } });
			return;
		}
		const snaps = guides && !e.altKey;
		if (part === "media") {
			const center = centerOf(box);
			if (snaps) {
				const [freeX, freeY] = [dx, dy];
				dx = snap(dx, center.x - frame.left, frame.width);
				dy = snap(dy, center.y - frame.top, frame.height);
				setLines({
					x: dx === freeX ? undefined : frame.width / 2,
					y: dy === freeY ? undefined : frame.height / 2,
				});
			}
			const next = moveParts(
				base,
				part,
				(100 * dx) / frame.width,
				(100 * dy) / frame.height,
				linked,
			);
			if (next.media.x !== layout.media.x || next.media.y !== layout.media.y)
				commit({ overlayLayout: next });
			return;
		}
		const media = boxOf(container, ["media"]);
		if (!media) return;
		const parts = movedWith(base, part, linked);
		const center = centerOf(box);
		targets.current = [
			{ parts, from: "screen", x: center.x + dx, y: center.y + dy, snaps },
			...(d.other ? [d.other] : []),
		];
		const now = boxOf(container, parts) ?? box;
		const [halfWidth, halfHeight] = [(now.right - now.left) / 2, (now.bottom - now.top) / 2];
		const caption = container.querySelector('[data-overlay-part="caption"]');
		const at = attach({
			part,
			box: {
				left: center.x + dx - halfWidth,
				right: center.x + dx + halfWidth,
				top: center.y + dy - halfHeight,
				bottom: center.y + dy + halfHeight,
			},
			media,
			gap: frame.height / 135,
			lettering,
			font: caption ? Number.parseFloat(getComputedStyle(caption).fontSize) : 0,
			current: { ...layout[part], textPosition: placement.textPosition },
		});
		if (
			at.textPosition === placement.textPosition &&
			parts.every((key) => layout[key].atX === at.atX && layout[key].atY === at.atY)
		) {
			settle();
			return;
		}
		const next = { ...layout };
		for (const key of parts) next[key] = { ...next[key], atX: at.atX, atY: at.atY };
		commit({ overlayLayout: next, textPosition: at.textPosition as TextPosition });
	}
	function end() {
		drag.current = null;
		targets.current = [];
		setActive(false);
		setLines({});
	}
	return (
		<div ref={root} className="editor-canvas">
			{children}
			<button
				type="button"
				className="editor-hit"
				aria-label={t("editor.move", { part: t(`editor.${selected}`) })}
				onPointerDown={start}
				onPointerMove={move}
				onLostPointerCapture={end}
				onPointerCancel={end}
				onPointerUp={end}
				// WebKit does not focus a clicked button, so the arrow keys would do nothing on macOS.
				onClick={(e) => e.currentTarget.focus({ preventScroll: true })}
				onKeyDown={(e) => {
					if (
						current.locked ||
						!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
					)
						return;
					e.preventDefault();
					const step = e.shiftKey ? 1 : 0.1;
					change(
						{
							overlayLayout: moveParts(
								layout,
								selected,
								e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0,
								e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0,
								linked,
							),
						},
						// A held arrow is one gesture, so it stays one undo step.
						e.repeat,
					);
				}}
			>
				{active && lines.x !== undefined && (
					<span className="editor-guide" data-axis="x" style={{ left: lines.x }} />
				)}
				{active && lines.y !== undefined && (
					<span className="editor-guide" data-axis="y" style={{ top: lines.y }} />
				)}
				{box && box.width > 0 && (
					<span
						className="editor-selection"
						style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
					>
						{!current.locked && <span data-resize="" title={t("editor.scale")} />}
					</span>
				)}
			</button>
		</div>
	);
}
