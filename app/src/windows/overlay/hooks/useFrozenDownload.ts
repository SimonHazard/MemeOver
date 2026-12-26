import { type RefObject, useEffect } from "react";
import {
	DOWNLOAD_CHECK_MS,
	FROZEN_DOWNLOAD_MS,
	silenceAfterCheck,
} from "./media-display-decisions";

/**
 * Reports a synced video or audio whose download froze. It has no display timer to end it, and
 * browsers wait for the rest forever without an error.
 */
export function useFrozenDownload(
	element: RefObject<HTMLImageElement | HTMLMediaElement | null>,
	synced: boolean,
	onFrozen: () => void,
) {
	useEffect(() => {
		const media = element.current;
		if (!synced || !(media instanceof HTMLMediaElement)) return;
		let silentMs = 0;
		let currentTime = media.currentTime;
		let receivedData = false;
		// Fires as long as bytes arrive, even too few to extend `buffered`.
		const onProgress = () => {
			receivedData = true;
		};
		media.addEventListener("progress", onProgress);
		const checks = setInterval(() => {
			silentMs = silenceAfterCheck(media, { silentMs, currentTime, receivedData });
			currentTime = media.currentTime;
			receivedData = false;
			if (silentMs === FROZEN_DOWNLOAD_MS) onFrozen();
		}, DOWNLOAD_CHECK_MS);
		return () => {
			clearInterval(checks);
			media.removeEventListener("progress", onProgress);
		};
	}, [element, synced, onFrozen]);
}
