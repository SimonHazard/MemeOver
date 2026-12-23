import { EASE_OUT } from "@memeover/ui/lib/motion";
import { Maximize2, Minimize2, Move, ScreenShare } from "lucide-react";
import {
	type PointerEvent,
	type ReactNode,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { POSITION_LABEL_KEYS } from "../../position-grid";

const CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"] as const;
type Corner = (typeof CORNERS)[number];

const DOCK_EASE = `cubic-bezier(${EASE_OUT.join(",")})`;
// Subtle spring curve for dock corner settle (small bounce at drag end).
const DOCK_SPRING =
	"linear(0, .146, .411, .653, .826, .931, .986, 1.009, 1.015, 1.013, 1.01, 1.006, 1.003, 1.001, 1)";

function cornerAt(left: boolean, top: boolean): Corner {
	return `${top ? "top" : "bottom"}-${left ? "left" : "right"}`;
}

export function PreviewDock({
	children,
	hero,
	onToggleHero,
}: {
	children: ReactNode;
	hero: boolean;
	onToggleHero: () => void;
}) {
	const { t } = useTranslation();
	const [corner, setCorner] = useState<Corner>("bottom-right");
	const [choosing, setChoosing] = useState(false);
	const panel = useRef<HTMLDivElement>(null);
	const grip = useRef<HTMLButtonElement>(null);
	const optionsId = useId();
	const drag = useRef<{ id: number; x: number; y: number; box: DOMRect; moved: boolean }>(null);
	const settleFrom = useRef<{ left: number; top: number; to: Corner } | null>(null);
	const settleAnim = useRef<Animation | null>(null);
	const skipClick = useRef(false);

	function start(event: PointerEvent<HTMLButtonElement>) {
		if (event.button !== 0 || !event.isPrimary || !panel.current) return;
		event.preventDefault();
		settleAnim.current?.cancel();
		settleAnim.current = null;
		skipClick.current = false;
		drag.current = {
			id: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			box: panel.current.getBoundingClientRect(),
			moved: false,
		};
		event.currentTarget.setPointerCapture(event.pointerId);
	}

	function move(event: PointerEvent<HTMLButtonElement>) {
		const active = drag.current;
		if (!active || active.id !== event.pointerId || !panel.current) return;
		const { box } = active;
		const x = event.clientX - active.x;
		const y = event.clientY - active.y;
		if (!active.moved && Math.hypot(x, y) < 5) return;
		active.moved = true;
		panel.current.dataset.dragging = "true";
		const left = Math.max(0, Math.min(innerWidth - box.width, box.left + x));
		const top = Math.max(0, Math.min(innerHeight - box.height, box.top + y));
		panel.current.style.translate = `${left - box.left}px ${top - box.top}px`;
	}

	function end(event: PointerEvent<HTMLButtonElement>) {
		const active = drag.current;
		if (!active || active.id !== event.pointerId || !panel.current) return;
		delete panel.current.dataset.dragging;
		if (event.type === "pointerup" && active.moved) {
			const box = panel.current.getBoundingClientRect();
			const nextCorner = cornerAt(
				box.left + box.width / 2 < innerWidth / 2,
				box.top + box.height / 2 < innerHeight / 2,
			);
			settleFrom.current = { left: box.left, top: box.top, to: nextCorner };
			panel.current.style.removeProperty("translate");
			if (nextCorner === corner) {
				// Released in the same corner: animate smoothly back to resting slot.
				const rest = panel.current.getBoundingClientRect();
				settleAnim.current = animateDockSettle(
					panel.current,
					box.left - rest.left,
					box.top - rest.top,
				);
				settleFrom.current = null;
			} else {
				setCorner(nextCorner);
			}
			skipClick.current = true;
		} else {
			panel.current.style.removeProperty("translate");
		}
		drag.current = null;
	}

	useLayoutEffect(() => {
		const from = settleFrom.current;
		const dock = panel.current;
		if (!from || !dock || from.to !== corner) return;
		settleFrom.current = null;
		const next = dock.getBoundingClientRect();
		settleAnim.current = animateDockSettle(dock, from.left - next.left, from.top - next.top);
	}, [corner]);

	function closeChoice() {
		setChoosing(false);
		grip.current?.focus({ preventScroll: true });
	}

	useEffect(() => {
		function keepFocusVisible(event: FocusEvent) {
			const dock = panel.current;
			const target = event.target;
			if (
				!dock ||
				!(target instanceof HTMLElement) ||
				!target.matches(":focus-visible") ||
				dock.contains(target) ||
				target.closest('[role="dialog"], [role="alertdialog"]') ||
				getComputedStyle(dock).position !== "fixed"
			)
				return;
			const box = dock.getBoundingClientRect();
			const control = target.getBoundingClientRect();
			if (
				control.left < box.right &&
				control.right > box.left &&
				control.top < box.bottom &&
				control.bottom > box.top
			) {
				setCorner((current) => cornerAt(current.endsWith("left"), !current.startsWith("top")));
			}
		}
		document.addEventListener("focusin", keepFocusVisible);
		return () => document.removeEventListener("focusin", keepFocusVisible);
	}, []);

	return (
		<div className="memo-preview-dock" ref={panel} data-corner={corner}>
			<h2 className="memo-preview-heading">
				<span className="memo-preview-title">
					<ScreenShare aria-hidden="true" />
					{t("display.preview")}
				</span>
				<button
					type="button"
					className="memo-preview-resize"
					aria-label={t(hero ? "display.preview_reduce" : "display.preview_enlarge")}
					title={t(hero ? "display.preview_reduce" : "display.preview_enlarge")}
					onClick={onToggleHero}
				>
					{hero ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
				</button>
				<button
					ref={grip}
					type="button"
					className="memo-preview-grip"
					aria-expanded={choosing}
					aria-controls={optionsId}
					aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
					onPointerDown={start}
					onPointerMove={move}
					onPointerUp={end}
					onPointerCancel={end}
					onLostPointerCapture={end}
					onClick={(event) => {
						if (!skipClick.current || event.detail === 0) setChoosing(!choosing);
					}}
					onKeyDown={(event) => {
						const { key } = event;
						if (key === "Escape" && choosing) closeChoice();
						if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) return;
						event.preventDefault();
						setCorner((current) =>
							cornerAt(
								key === "ArrowLeft" || (key !== "ArrowRight" && current.endsWith("left")),
								key === "ArrowUp" || (key !== "ArrowDown" && current.startsWith("top")),
							),
						);
					}}
				>
					<Move aria-hidden="true" />
					{t("display.preview")}
				</button>
			</h2>
			<div id={optionsId} className="memo-preview-corners" hidden={!choosing}>
				{CORNERS.map((value) => (
					<button
						key={value}
						type="button"
						aria-pressed={value === corner}
						onClick={() => {
							setCorner(value);
							closeChoice();
						}}
						onKeyDown={(event) => {
							if (event.key === "Escape") closeChoice();
						}}
					>
						{t(POSITION_LABEL_KEYS[value])}
					</button>
				))}
			</div>
			<div className="memo-preview-body">{children}</div>
			<span className="sr-only" role="status">
				{t(POSITION_LABEL_KEYS[corner])}
			</span>
		</div>
	);
}

function animateDockSettle(dock: HTMLElement, dx: number, dy: number): Animation | null {
	if (Math.hypot(dx, dy) < 1) return null;
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
	const easing = CSS.supports("animation-timing-function", DOCK_SPRING) ? DOCK_SPRING : DOCK_EASE;
	return dock.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }], {
		duration: 280,
		easing,
	});
}
