import { EASE_DRAWER } from "@memeover/ui/lib/motion";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

// Match the hero breakpoint in settings-pages.css.
const HERO_QUERY = "(min-width: 48rem) and (min-height: 40rem)";
const MOVE = { duration: 280, easing: `cubic-bezier(${EASE_DRAWER.join(",")})` };
/** A pause this long between wheel events means the user started a new gesture. */
const GESTURE_GAP_MS = 150;
/** Trackpad momentum is dropped for at most this long after the preview moves aside. */
const MAX_HOLD_MS = 900;

/** Dialogs and scrollable lists keep their own wheel gestures. */
function scrollsPage(event: WheelEvent) {
	if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return false;
	let element = event.target instanceof Element ? event.target : null;
	if (!element?.closest("main")) return false;
	for (; element && element.tagName !== "MAIN"; element = element.parentElement) {
		if (
			element.scrollHeight > element.clientHeight &&
			/auto|scroll/.test(getComputedStyle(element).overflowY)
		)
			return false;
	}
	return true;
}

/**
 * The preview has two places: across the page, or beside the form. One scroll gesture down moves
 * it aside in a single step and stops there. Once at the top, a new gesture up brings it back;
 * merely reaching the top does not, or the first settings would slip away while being edited.
 */
export function usePreviewHero() {
	const ref = useRef<HTMLDivElement>(null);
	const [hero, setHero] = useState(() => window.scrollY <= 0);
	const from = useRef<{ dock: DOMRect; frame: DOMRect } | null>(null);
	const animations = useRef<Animation[]>([]);

	const move = useCallback((next: boolean) => {
		const grid = ref.current;
		const dock = grid?.querySelector(".memo-preview-dock");
		const frame = grid?.querySelector(".memo-preview-frame");
		// Read mid-flight positions so a quick change of mind continues from where the card is.
		if (dock && frame) {
			from.current = { dock: dock.getBoundingClientRect(), frame: frame.getBoundingClientRect() };
		}
		setHero(next);
	}, []);

	useLayoutEffect(() => {
		const start = from.current;
		const grid = ref.current;
		from.current = null;
		for (const animation of animations.current) animation.cancel();
		animations.current = [];
		if (!start || !grid || !window.matchMedia(HERO_QUERY).matches) return;
		if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: "instant" });
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const dock = grid.querySelector(".memo-preview-dock");
		const frame = grid.querySelector(".memo-preview-frame");
		const fields = grid.lastElementChild;
		if (!dock || !frame || !fields) return;
		const [dockEnd, frameEnd] = [dock.getBoundingClientRect(), frame.getBoundingClientRect()];
		// Real widths instead of a scale: the heading and buttons keep their shape.
		animations.current = [
			dock.animate(
				{
					width: [`${start.dock.width}px`, `${dockEnd.width}px`],
					translate: [`0 ${start.dock.top - dockEnd.top}px`, "0 0"],
				},
				MOVE,
			),
			frame.animate({ width: [`${start.frame.width}px`, `${frameEnd.width}px`] }, MOVE),
			fields.animate({ opacity: [0, 1], translate: [hero ? "0 -1rem" : "0 2rem", "0 0"] }, MOVE),
		];
	}, [hero]);

	useLayoutEffect(() => {
		const grid = ref.current;
		const dock = grid?.querySelector<HTMLElement>(".memo-preview-dock");
		const stage = grid?.querySelector<HTMLElement>(".memo-preview-stage");
		if (!hero || !grid || !dock || !stage) return;
		// The notice above and a warning below the screen both leave it less height.
		function measure() {
			if (!grid || !dock || !stage) return;
			const top = grid.getBoundingClientRect().top + window.scrollY;
			const around = dock.offsetHeight - stage.offsetHeight;
			grid.style.setProperty("--memo-preview-taken", `${Math.round(top + around)}px`);
		}
		measure();
		// Measuring resizes the card, which must not happen while its size is being reported.
		let frame = 0;
		const observer = new ResizeObserver(() => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(measure);
		});
		observer.observe(dock);
		// The page grows or shrinks when the notice above the grid does.
		if (grid.parentElement) observer.observe(grid.parentElement);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [hero]);

	useLayoutEffect(() => {
		const wide = window.matchMedia(HERO_QUERY);
		if (!hero) {
			let last = Number.NEGATIVE_INFINITY;
			let topSince = window.scrollY <= 0 ? performance.now() : Number.POSITIVE_INFINITY;
			let fromTop = false;
			function settle() {
				if (window.scrollY > 0) topSince = Number.POSITIVE_INFINITY;
				else topSince = Math.min(topSince, performance.now());
			}
			function up(event: WheelEvent) {
				// The page can already have scrolled to the top when its wheel event arrives.
				if (event.timeStamp - last > GESTURE_GAP_MS) {
					fromTop = event.timeStamp - topSince > GESTURE_GAP_MS;
				}
				last = event.timeStamp;
				if (fromTop && event.deltaY < 0 && wide.matches && scrollsPage(event)) move(true);
			}
			window.addEventListener("scroll", settle, { passive: true });
			window.addEventListener("wheel", up, { passive: true });
			return () => {
				window.removeEventListener("scroll", settle);
				window.removeEventListener("wheel", up);
			};
		}

		const grid = ref.current;
		function aside(start: number) {
			let last = start;
			let moving = true;
			const limit = window.setTimeout(end, MAX_HOLD_MS);
			function hold(event: WheelEvent) {
				if (!scrollsPage(event)) return;
				if (!moving && event.timeStamp - last > GESTURE_GAP_MS) {
					end();
					return;
				}
				event.preventDefault();
				last = event.timeStamp;
			}
			function end() {
				window.clearTimeout(limit);
				window.removeEventListener("wheel", hold);
			}
			window.addEventListener("wheel", hold, { passive: false });
			move(false);
			// Moving the preview can take longer than the gap on a slow machine. That time is not a
			// pause in the gesture, so the gap counts from the first frame after it.
			requestAnimationFrame(() =>
				requestAnimationFrame(() => {
					moving = false;
					last = Math.max(last, performance.now());
				}),
			);
		}
		function down(event: WheelEvent) {
			if (event.deltaY <= 0 || !wide.matches || !scrollsPage(event)) return;
			event.preventDefault();
			window.removeEventListener("wheel", down);
			aside(event.timeStamp);
		}
		// Keyboard, scrollbar and touch scrolling.
		function scrolled() {
			if (window.scrollY > 0 && wide.matches) move(false);
		}
		function focused(event: FocusEvent) {
			const { target } = event;
			if (
				!wide.matches ||
				!(target instanceof HTMLElement) ||
				!grid?.lastElementChild?.contains(target) ||
				!target.matches(":focus-visible")
			)
				return;
			move(false);
			requestAnimationFrame(() => target.scrollIntoView({ block: "nearest" }));
		}
		window.addEventListener("wheel", down, { passive: false });
		window.addEventListener("scroll", scrolled, { passive: true });
		wide.addEventListener("change", scrolled);
		document.addEventListener("focusin", focused);
		return () => {
			window.removeEventListener("wheel", down);
			window.removeEventListener("scroll", scrolled);
			wide.removeEventListener("change", scrolled);
			document.removeEventListener("focusin", focused);
		};
	}, [hero, move]);

	const toggle = useCallback(() => move(!hero), [hero, move]);
	return { grid: ref, hero, toggle };
}
