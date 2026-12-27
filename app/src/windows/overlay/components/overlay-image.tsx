import {
	type CSSProperties,
	useCallback,
	useEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import type { MediaQueueItem } from "@/shared/types";
import { copiesPaused, imageUrl, loadCopy } from "../media/image-url";

const POLL_MS = 500;

function subscribeToResize(notify: () => void) {
	window.addEventListener("resize", notify);
	return () => window.removeEventListener("resize", notify);
}

interface OverlayImageProps {
	item: MediaQueueItem;
	/** Longest side it is drawn at, in vmin. */
	boxVmin: number;
	/** `maxWidth` and `maxHeight` shrink the image. A smaller one keeps its natural size. */
	style: CSSProperties;
	/** The element drawn, once its file is chosen. Must be a stable function. */
	onElement: (image: HTMLImageElement) => void;
	/** The size is known, maybe long before the picture. Must be a stable function. */
	onSized: () => void;
	onLoad: () => void;
	onError: () => void;
}

/**
 * A still image, drawn from a copy resized by Discord when the bot allows it, and from the original
 * whenever that copy fails or would look different.
 */
export function OverlayImage({
	item,
	boxVmin,
	style,
	onElement,
	onSized,
	onLoad,
	onError,
}: OverlayImageProps) {
	const { media_url: original, width = 0, height = 0 } = item;
	const vmin = useSyncExternalStore(
		subscribeToResize,
		() => (Math.min(window.innerWidth, window.innerHeight) * window.devicePixelRatio) / 100,
		// Unit tests render to a string.
		() => 0,
	);
	// A box that shrinks keeps the file it has.
	const [largestPx, setLargestPx] = useState(boxVmin * vmin);
	if (boxVmin * vmin > largestPx) setLargestPx(boxVmin * vmin);
	const fitting = imageUrl(item, largestPx, 1);

	// Nothing until the copy has loaded.
	const [src, setSrc] = useState(() =>
		fitting === original || copiesPaused() ? original : undefined,
	);
	useEffect(() => {
		if (src === original || src === fitting) return;
		const abort = new AbortController();
		void loadCopy(original, fitting, abort.signal).then((loaded) => {
			// The box grew and a sharper file failed: the current one stays.
			if (!abort.signal.aborted) setSrc(loaded ? fitting : (src ?? original));
		});
		return () => abort.abort();
	}, [original, fitting, src]);

	// A copy has another natural size, so the box of the original is rebuilt from its dimensions.
	const [boxed, setBoxed] = useState(!src);
	const image = useRef<HTMLImageElement | null>(null);
	const watch = useCallback(
		(element: HTMLImageElement | null) => {
			image.current = element;
			if (element) onElement(element);
		},
		[onElement],
	);
	// That box is known at once. The short wait lets the author enter along with a quick picture.
	useEffect(() => {
		const poll = setInterval(() => {
			if (!boxed && !image.current?.naturalHeight) return;
			onSized();
			clearInterval(poll);
		}, POLL_MS);
		return () => clearInterval(poll);
	}, [boxed, onSized]);

	const box = boxed
		? {
				...style,
				width: `min(${width}px, ${style.maxWidth}, ${style.maxHeight} * ${width / height})`,
				aspectRatio: `${width} / ${height}`,
			}
		: style;
	if (!src) return <div style={box} />;
	return (
		<img
			ref={watch}
			src={src}
			alt=""
			onLoad={() => {
				if (src === original) setBoxed(false);
				onLoad();
			}}
			onError={onError}
			style={box}
			className="block"
			draggable={false}
		/>
	);
}
