import { type PointerEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { OverlayLayout, OverlayPart } from "@/shared/overlay-layout";
import { hitPart, limit, moveParts, snap } from "./geometry";

interface Drag {
	id: number;
	part: OverlayPart;
	layout: OverlayLayout;
	frame: DOMRect;
	box: DOMRect;
	startX: number;
	startY: number;
	resize: boolean;
	/** Whether this gesture already has its undo step. */
	stepped: boolean;
}

export function Canvas({
	children,
	selected,
	select,
	layout,
	change,
	group,
	guides,
}: {
	children: ReactNode;
	selected: OverlayPart;
	select: (part: OverlayPart) => void;
	layout: OverlayLayout;
	change: (next: OverlayLayout, merge?: boolean) => void;
	group: boolean;
	guides: boolean;
}) {
	const { t } = useTranslation();
	const root = useRef<HTMLDivElement>(null);
	const drag = useRef<Drag | null>(null);
	const [box, setBox] = useState<DOMRect | null>(null);
	const [active, setActive] = useState(false);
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
	function start(e: PointerEvent<HTMLButtonElement>) {
		const container = root.current;
		if (!container || !e.isPrimary || e.button !== 0) return;
		const resize = e.target instanceof Element && !!e.target.closest("[data-resize]");
		const part = resize ? selected : hitPart(container, e.clientX, e.clientY);
		if (!part) return;
		select(part);
		const target = container.querySelector(`[data-overlay-part="${part}"]`);
		const frame = container.querySelector(".memo-preview-stage");
		if (!target || !frame || layout[part].locked) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		drag.current = {
			id: e.pointerId,
			part,
			layout,
			frame: frame.getBoundingClientRect(),
			box: target.getBoundingClientRect(),
			startX: e.clientX,
			startY: e.clientY,
			resize,
			stepped: false,
		};
	}
	function move(e: PointerEvent<HTMLButtonElement>) {
		const d = drag.current;
		if (!d || d.id !== e.pointerId) return;
		const { part, box, frame, layout: base } = d;
		let dx = e.clientX - d.startX,
			dy = e.clientY - d.startY;
		if (!active && Math.hypot(dx, dy) < 2) return;
		let next: OverlayLayout;
		if (d.resize) {
			const factor =
				1 + (2 * (dx * box.width + dy * box.height)) / (box.width ** 2 + box.height ** 2);
			next = {
				...base,
				[part]: { ...base[part], scale: limit(base[part].scale * factor, 10, 400) },
			};
		} else {
			if (guides && !e.altKey) {
				dx = snap(dx, box.left - frame.left + box.width / 2, frame.width);
				dy = snap(dy, box.top - frame.top + box.height / 2, frame.height);
			}
			next = moveParts(base, part, (100 * dx) / frame.width, (100 * dy) / frame.height, group);
		}
		setActive(true);
		// The guides can hold the first pixels. Merging the rest would replace the step before.
		if (!d.stepped && JSON.stringify(next) === JSON.stringify(base)) return;
		change(next, d.stepped);
		d.stepped = true;
	}
	function end() {
		drag.current = null;
		setActive(false);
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
						moveParts(
							layout,
							selected,
							e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0,
							e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0,
							group,
						),
						// A held arrow is one gesture, so it stays one undo step.
						e.repeat,
					);
				}}
			>
				{guides && active && <span className="editor-guides" />}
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
