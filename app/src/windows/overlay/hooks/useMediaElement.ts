import {
	type RefObject,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { useAppStore } from "@/shared/store";
import { coversDisplay, earlyMediaState, isLoadedForDisplay } from "./media-display-decisions";

type MediaElement = HTMLImageElement | HTMLMediaElement;

const LOADING_EVENTS = ["load", "progress", "loadeddata", "canplaythrough", "play", "suspend"];
const WATCH_MS = 250;

/** Removing an element does not stop its download. WebKit finishes an image even so. */
function stopDownload(media: MediaElement) {
	media.removeAttribute("src");
	if (media instanceof HTMLMediaElement) media.load();
}

/** Follows the element of one item, from a download that can start before its turn until it leaves. */
export function useMediaElement(
	element: RefObject<MediaElement | null>,
	{
		lateImage,
		active,
		displayMs,
		startTimer,
		onLoaded,
		onDead,
	}: {
		/** The image once it has an element, maybe long after the item was mounted. */
		lateImage: HTMLImageElement | null;
		active: boolean;
		displayMs: number;
		startTimer: () => void;
		onLoaded?: () => void;
		/** The early download was given up: mount the item again, at a `freshUrl`. */
		onDead?: () => void;
	},
) {
	const [early] = useState(!active);
	const lastDataAt = useRef(0);
	const onLoading = useEffectEvent((media: MediaElement) => {
		lastDataAt.current = performance.now();
		if (active) {
			if (isLoadedForDisplay(media, displayMs)) onLoaded?.();
		} else if (media instanceof HTMLMediaElement && coversDisplay(media, displayMs)) {
			// Enough for its turn. Chrome stops there, the others keep downloading.
			media.preload = "metadata";
		}
	});
	const onTurn = useEffectEvent((media: MediaElement) => {
		if (media instanceof HTMLMediaElement) {
			media.preload = "auto";
			// Not ready yet: the `autoplay` attribute it now has will start it.
			if (media.readyState < media.HAVE_ENOUGH_DATA) return;
			lastDataAt.current = performance.now();
			void media.play().catch(() => {});
			// Still paused when the browser refuses.
			if (!media.paused) startTimer();
		} else if (media.complete) {
			startTimer();
			onLoading(media);
		}
	});
	const onWatch = useEffectEvent((media: MediaElement, stop: () => void) => {
		if (useAppStore.getState().localPaused) {
			lastDataAt.current = performance.now();
			return;
		}
		const state = earlyMediaState(media, performance.now() - lastDataAt.current);
		if (state === "waiting") return;
		// It stops being ready once it plays, or for good when the browser refuses.
		if (state === "ready") return void (media as HTMLMediaElement).play().catch(stop);
		stop();
		if (state === "started") return;
		stopDownload(media);
		onDead?.();
	});

	// Before the turn below, which reads when data last came.
	useLayoutEffect(() => {
		const media = lateImage ?? element.current;
		if (!media) return;
		const listener = () => onLoading(media);
		lastDataAt.current = performance.now();
		for (const name of LOADING_EVENTS) media.addEventListener(name, listener);
		return () => {
			for (const name of LOADING_EVENTS) media.removeEventListener(name, listener);
		};
	}, [element, lateImage]);

	// Before the first frame on screen, which counts in the display time.
	useLayoutEffect(() => {
		const media = lateImage ?? element.current;
		if (!active || !media) return;
		onTurn(media);
		if (!early) return;
		const watch = () => onWatch(media, stop);
		const timer = setInterval(watch, WATCH_MS);
		const stop = () => clearInterval(timer);
		watch();
		return stop;
	}, [active, early, element, lateImage]);

	useEffect(() => {
		const media = lateImage ?? element.current;
		return () => {
			// Still on the page when StrictMode only replays the effects.
			if (media && !media.isConnected) stopDownload(media);
		};
	}, [element, lateImage]);
}
