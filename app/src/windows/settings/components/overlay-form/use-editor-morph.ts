import { DURATION, EASE_DRAWER, EASE_OUT } from "@memeover/ui/lib/motion";
import { useCallback, useRef } from "react";

const STAGE = ".memo-preview-stage";
const NESTED = '[data-slot="dialog-content"], [data-slot="dialog-backdrop"]';
const MOVE = `cubic-bezier(${EASE_DRAWER.join(",")})`;
const FADE = `cubic-bezier(${EASE_OUT.join(",")})`;
/** Share of the way back after which the page preview shows again under the fading dialog. */
const HANDOFF = 0.7;
/** The whole dialog, with room for its offset shadow. */
const FULL = { transform: "translate(0px, 0px) scale(1)", clipPath: "inset(-8px round 16px)" };

function onScreen(stage: Element) {
	const box = stage.getBoundingClientRect();
	// The floating dock scrolls its own content.
	const dock = stage.closest(".memo-preview-dock")?.getBoundingClientRect() ?? box;
	const width = Math.min(box.right, dock.right, innerWidth) - Math.max(box.left, dock.left, 0);
	const height = Math.min(box.bottom, dock.bottom, innerHeight) - Math.max(box.top, dock.top, 0);
	return width > 0 && height > 0 && width * height >= (box.width * box.height) / 2;
}

/** The dialog cut down to its stage, which lies exactly over the page preview. */
function over(page: Element, dialog: Element, stage: Element) {
	const target = page.getBoundingClientRect();
	const box = dialog.getBoundingClientRect();
	const inner = stage.getBoundingClientRect();
	const [left, top] = [inner.left - box.left, inner.top - box.top];
	const scale = target.width / inner.width;
	const x = target.left - box.left - scale * left;
	const y = target.top - box.top - scale * top;
	const radius = Number.parseFloat(getComputedStyle(page).borderTopLeftRadius) / scale;
	return {
		transform: `translate(${x}px, ${y}px) scale(${scale})`,
		clipPath: `inset(${top}px ${box.right - inner.right}px ${box.bottom - inner.bottom}px ${left}px round ${radius}px)`,
	};
}

/** Everything of the editor except its stage. A nested dialog has its own transition. */
function chromeOf(dialog: Element, stage: Element) {
	const chrome: Element[] = [];
	for (let node = stage; node !== dialog && node.parentElement; node = node.parentElement) {
		for (const sibling of node.parentElement.children)
			if (sibling !== node && !sibling.matches(NESTED)) chrome.push(sibling);
	}
	return chrome;
}

/**
 * The page preview grows into the editor and shrinks back into its place. Without a visible preview
 * or with reduced motion, the dialog keeps its own fade.
 */
export function useEditorMorph() {
	const preview = useRef<HTMLDivElement>(null);
	const dialog = useRef<HTMLDivElement>(null);
	const running = useRef<Animation[]>([]);

	const play = useCallback((opening: boolean) => {
		const [frame, box] = [preview.current, dialog.current];
		const page = frame?.querySelector(STAGE);
		const stage = box?.querySelector(STAGE);
		if (!frame || !box || !page || !stage) return;
		// Interrupted: continue from what is on screen. The dialog only waits for animations that
		// start as it closes, so these are new ones rather than the running ones reversed.
		const moving = box.hasAttribute("data-morphing");
		const { transform, clipPath, opacity } = getComputedStyle(box);
		const shown = moving && clipPath !== "none" ? { transform, clipPath, opacity } : null;
		const chrome = chromeOf(box, stage).map((element) => ({
			element,
			opacity: shown ? getComputedStyle(element).opacity : opening ? "0" : "1",
		}));
		for (const animation of running.current) animation.cancel();
		running.current = [];
		const morphs = onScreen(page) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		box.toggleAttribute("data-morphing", morphs);
		frame.toggleAttribute("data-lifted", morphs && opening);
		if (!morphs) return;
		if (!opening) stage.scrollIntoView({ block: "nearest" });

		const small = over(page, box, stage);
		const duration = (opening ? DURATION.morph : DURATION.morphExit) * 1000;
		const main = box.animate(
			opening
				? [shown ?? { ...small, opacity: 1 }, { ...FULL, opacity: 1 }]
				: [shown ? { transform: shown.transform, clipPath: shown.clipPath } : FULL, small],
			{ duration, easing: MOVE, fill: "both" },
		);
		running.current = [
			main,
			...chrome.map(({ element, opacity: from }) =>
				element.animate(
					{ opacity: [from, opening ? "1" : "0"] },
					{
						delay: opening && !shown ? duration * 0.2 : 0,
						duration: duration * (opening ? 0.7 : 0.4),
						easing: FADE,
						fill: "both",
					},
				),
			),
		];
		if (opening) {
			main.onfinish = () => {
				for (const animation of running.current) animation.cancel();
				running.current = [];
				box.removeAttribute("data-morphing");
			};
			return;
		}
		// The draft and the sample can differ from the page, so the last pixels cross-fade.
		running.current.push(
			box.animate(
				{ opacity: [shown?.opacity ?? "1", "0"] },
				{ delay: duration * HANDOFF, duration: duration * (1 - HANDOFF), fill: "both" },
			),
		);
		const slot = frame.querySelector(".memo-preview-slot");
		if (slot)
			running.current.push(
				slot.animate(
					{ opacity: [1, 1, 0, 0], offset: [0, HANDOFF, HANDOFF, 1] },
					{ duration, fill: "backwards" },
				),
			);
	}, []);

	return { preview, dialog, play };
}
