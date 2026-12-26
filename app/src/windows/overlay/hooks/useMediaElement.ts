import { type RefObject, useEffect, useEffectEvent } from "react";
import { isLoadedForDisplay } from "./media-display-decisions";

const LOADING_EVENTS = ["load", "play", "progress", "suspend"];

/** Follows the element of one item, from a download that can start before its turn until it leaves. */
export function useMediaElement(
	element: RefObject<HTMLImageElement | HTMLMediaElement | null>,
	{
		lateImage,
		active,
		displayMs,
		startTimer,
		onLoaded,
	}: {
		/** The image once it has an element, maybe long after the item was mounted. */
		lateImage: HTMLImageElement | null;
		active: boolean;
		displayMs: number;
		startTimer: () => void;
		onLoaded?: () => void;
	},
) {
	const checkLoaded = useEffectEvent(() => {
		const media = lateImage ?? element.current;
		if (media && isLoadedForDisplay(media, displayMs)) onLoaded?.();
	});
	const onTurn = useEffectEvent((media: HTMLImageElement | HTMLMediaElement) => {
		if (media instanceof HTMLMediaElement) {
			// Not playable yet: the `autoplay` attribute it now has will start it.
			if (media.readyState >= media.HAVE_FUTURE_DATA) void media.play().catch(() => {});
		} else if (media.complete) {
			startTimer();
			checkLoaded();
		}
	});
	useEffect(() => {
		const media = lateImage ?? element.current;
		if (!active || !media) return;
		for (const name of LOADING_EVENTS) media.addEventListener(name, checkLoaded);
		onTurn(media);
		return () => {
			for (const name of LOADING_EVENTS) media.removeEventListener(name, checkLoaded);
		};
	}, [active, element, lateImage]);

	useEffect(() => {
		const media = lateImage ?? element.current;
		return () => {
			// Still on the page when StrictMode only replays the effects.
			if (!media || media.isConnected) return;
			// Removing an element does not stop its download. WebKit finishes an image even so.
			media.removeAttribute("src");
			if (media instanceof HTMLMediaElement) media.load();
		};
	}, [element, lateImage]);
}
