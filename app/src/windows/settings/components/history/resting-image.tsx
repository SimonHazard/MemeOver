import { type ComponentProps, useLayoutEffect, useRef, useState } from "react";
import { useWindowFocused } from "../../hooks/use-window-focused";

/**
 * An `<img>` for animated pictures. While another app has the focus it shows a copy of the first
 * frame, because an animation on screen decodes and repaints without end, even beside a game.
 */
export function RestingImage({
	src,
	alt,
	...props
}: Omit<ComponentProps<"img">, "onLoad" | "ref">) {
	const focused = useWindowFocused();
	const [loadedSrc, setLoadedSrc] = useState<string>();
	const imageRef = useRef<HTMLImageElement>(null);
	const stillRef = useRef<HTMLCanvasElement>(null);
	const resting = !focused && loadedSrc === src;

	useLayoutEffect(() => {
		const image = imageRef.current;
		const still = stillRef.current;
		const context = resting && still?.getContext("2d");
		if (!image?.naturalWidth || !still || !context) return;
		const { naturalWidth, naturalHeight, clientWidth, clientHeight } = image;
		// Only the pixels the screen can show: fifty full-size copies take memory from the game.
		const covering = Math.max(clientWidth / naturalWidth, clientHeight / naturalHeight);
		const scale = Math.min(1, covering * devicePixelRatio);
		still.width = Math.ceil(naturalWidth * scale);
		still.height = Math.ceil(naturalHeight * scale);
		context.drawImage(image, 0, 0, still.width, still.height);
		// Hidden only once copied. `visibility` keeps its place and does not replay its entrance.
		image.style.visibility = "hidden";
		return () => {
			image.style.visibility = "";
			// Frees the pixels now. Removed canvases otherwise pile up until the next collection.
			still.width = 0;
		};
	}, [resting]);

	return (
		<>
			<img {...props} ref={imageRef} src={src} alt={alt} onLoad={() => setLoadedSrc(src)} />
			{/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas without tabIndex takes no focus. */}
			{resting && <canvas ref={stillRef} aria-hidden="true" />}
		</>
	);
}
