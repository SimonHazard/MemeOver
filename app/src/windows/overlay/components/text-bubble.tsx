import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { emojiUrl, parseInlineEmojis } from "@/shared/helpers";
import { buildTextPartStyle, OVERLAY_LIVE_UNITS } from "@/shared/overlay-layout";
import type { Settings } from "@/shared/types";
import { outlineStyle } from "./overlay-author";

const MIN_FONT_PX = 12;

// ─── InlineText ───────────────────────────────────────────────────────────────

/**
 * Renders a text string with inline Discord custom emojis as <img> elements.
 * `emojiHeight` controls the emoji size — defaults to "1.1em" (scales with
 * the surrounding font), or pass a px value for pixel-precise sizing.
 */
export function InlineText({
	text,
	emojiHeight = "1.1em",
}: {
	text: string;
	emojiHeight?: string;
}) {
	const segments = useMemo(() => parseInlineEmojis(text), [text]);
	return (
		<>
			{segments.map((seg) =>
				seg.kind === "text" ? (
					<span key={seg.offset}>{seg.value}</span>
				) : (
					<img
						key={seg.offset}
						src={emojiUrl(seg.id, seg.animated)}
						alt={seg.name}
						style={{ height: emojiHeight, display: "inline", verticalAlign: "middle" }}
					/>
				),
			)}
		</>
	);
}

// ─── TextDisplay ──────────────────────────────────────────────────────────────

interface TextDisplayProps {
	text: string;
	width: string;
	/** `textSize` may be auto-reduced if the text doesn't fit. */
	settings: Pick<
		Settings,
		"textSize" | "textColor" | "captionOutline" | "captionOutlineColor" | "overlayLayout"
	>;
}

export function TextDisplay({ text, width, settings }: TextDisplayProps) {
	const { textSize, textColor, captionOutline, captionOutlineColor, overlayLayout } = settings;
	const part = overlayLayout.caption;
	// The box carries the place and the paragraph the lettering, so measuring ignores the scale.
	const { translate, scale, opacity, ...lettering } = buildTextPartStyle(part, OVERLAY_LIVE_UNITS);
	const containerRef = useRef<HTMLDivElement>(null);
	const measureRef = useRef<HTMLSpanElement>(null);
	const [fontSize, setFontSize] = useState<number>(textSize);

	useLayoutEffect(() => {
		const container = containerRef.current;
		const measure = measureRef.current;
		if (!container || !measure) return;

		function recalculate() {
			if (!container || !measure) return;
			// Subtract px-4 (1rem) on each side; the browser source scales the root font size.
			const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
			const containerWidth = container.clientWidth - 2 * rootFontSize;
			const naturalWidth = measure.scrollWidth;

			if (naturalWidth <= containerWidth || containerWidth <= 0) {
				setFontSize(textSize);
			} else {
				const scaled = Math.max(
					MIN_FONT_PX,
					Math.floor(textSize * (containerWidth / naturalWidth)),
				);
				setFontSize(scaled);
			}
		}

		recalculate();

		// The box follows the media size, and the measured text its font and weight.
		const observer = new ResizeObserver(recalculate);
		observer.observe(container);
		observer.observe(measure);
		return () => observer.disconnect();
	}, [textSize]);

	return (
		<div
			ref={containerRef}
			data-overlay-part="caption"
			style={{
				width: part.width === 100 ? width : `calc(${width} * ${part.width / 100})`,
				translate,
				scale,
				opacity,
			}}
			className="relative"
		>
			{/* Hidden single-line span used to measure the text's natural width at base size */}
			<div aria-hidden className="absolute inset-0 overflow-hidden pointer-events-none">
				<span
					ref={measureRef}
					className="absolute invisible whitespace-nowrap font-bold"
					style={{
						fontSize: textSize,
						fontFamily: lettering.fontFamily,
						fontWeight: lettering.fontWeight,
					}}
				>
					<InlineText text={text} emojiHeight={`${textSize * 1.2}px`} />
				</span>
			</div>
			<p
				style={{
					fontSize,
					color: textColor,
					...outlineStyle(captionOutline, captionOutlineColor),
					...lettering,
				}}
				className="overlay-outline font-bold text-center leading-snug px-4 line-clamp-4 overflow-hidden"
			>
				<InlineText text={text} emojiHeight={`${fontSize * 1.2}px`} />
			</p>
		</div>
	);
}
