import {
	type RefObject,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { useAppStore } from "@/shared/store";
import {
	coversDisplay,
	earlyMediaState,
	freshUrl,
	isLoadedForDisplay,
} from "./media-display-decisions";

type MediaElement = HTMLImageElement | HTMLMediaElement;

const LOADING_EVENTS = ["load", "progress", "loadeddata", "canplaythrough", "play", "suspend"];
const WATCH_MS = 250;

/** Removing an element does not stop its download. WebKit finishes an image even so. */
function stopDownload(media: MediaElement) {
	media.removeAttribute("src");
	if (media instanceof HTMLMediaElement) media.load();
}

/** Downloads an image again out of sight, and shows that copy if it completes first. */
function loadSpare(image: HTMLImageElement) {
	const spare = new Image();
	spare.onload = () => {
		if (!image.complete) image.src = spare.src;
	};
	spare.src = freshUrl(image.src);
	return () => {
		spare.onload = null;
		stopDownload(spare);
	};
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
	const loadingSince = useRef(0);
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
	const stateOnTurn = useEffectEvent((media: MediaElement, shownAt: number) => {
		const now = performance.now();
		if (useAppStore.getState().localPaused) lastDataAt.current = now;
		return earlyMediaState(media, {
			silentMs: now - lastDataAt.current,
			earlyMs: shownAt - loadingSince.current,
			shownMs: now - shownAt,
			displayMs,
		});
	});
	const giveUp = useEffectEvent((media: MediaElement) => {
		stopDownload(media);
		onDead?.();
	});

	// Before the turn below, which reads when data last came.
	useLayoutEffect(() => {
		const media = lateImage ?? element.current;
		if (!media) return;
		const listener = () => onLoading(media);
		loadingSince.current = performance.now();
		lastDataAt.current = loadingSince.current;
		for (const name of LOADING_EVENTS) media.addEventListener(name, listener);
		return () => {
			for (const name of LOADING_EVENTS) media.removeEventListener(name, listener);
		};
	}, [element, lateImage]);

	// Before the first frame on screen, which counts in the display time.
	useLayoutEffect(() => {
		const media = lateImage ?? element.current;
		if (!active || !media) return;
		if (!early) return onTurn(media);
		const shownAt = performance.now();
		let dropSpare: (() => void) | undefined;
		const stop = () => {
			clearInterval(timer);
			dropSpare?.();
		};
		const watch = () => {
			const state = stateOnTurn(media, shownAt);
			if (state === "stuck") dropSpare ??= loadSpare(media as HTMLImageElement);
			// It stops being ready once it plays, or for good when the browser refuses.
			else if (state === "ready") void (media as HTMLMediaElement).play().catch(stop);
			else if (state !== "waiting") stop();
			if (state === "dead") giveUp(media);
			return state;
		};
		const timer = setInterval(watch, WATCH_MS);
		if (watch() !== "dead") onTurn(media);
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
