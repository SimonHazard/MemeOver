import { type CSSProperties, useLayoutEffect, useMemo, useRef, useState } from "react";
import { emojiUrl, parseInlineEmojis } from "@/shared/helpers";
import {
	buildPartTranslate,
	buildTextPartStyle,
	defaultPartStyle,
	OVERLAY_LIVE_UNITS,
	type PartStyle,
} from "@/shared/overlay-layout";

// Shadow values: 4 directional black outlines + a soft drop shadow for depth
const TEXT_SHADOW =
	"-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 2px 8px rgba(0,0,0,0.9)";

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
	/** Desired font size in pixels. May be auto-reduced if the text doesn't fit. */
	textSize: number;
	textColor: string;
	partStyle?: PartStyle;
}

export function TextDisplay({
	text,
	width,
	textSize,
	textColor,
	partStyle = defaultPartStyle,
}: TextDisplayProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const measureRef = useRef<HTMLSpanElement>(null);
	const [fontSize, setFontSize] = useState<number>(textSize);
	const effectiveWidth =
		partStyle.width === 100 ? width : `calc(${width} * ${partStyle.width / 100})`;
	const translate = buildPartTranslate(partStyle.x, partStyle.y, OVERLAY_LIVE_UNITS);
	const containerStyle: CSSProperties = {
		width: effectiveWidth,
		...(translate !== undefined ? { translate } : {}),
		...(partStyle.scale !== 100 ? { scale: String(partStyle.scale / 100) } : {}),
		...(partStyle.opacity !== 100 ? { opacity: partStyle.opacity / 100 } : {}),
	};
	const textOverrides = buildTextPartStyle(
		{ ...partStyle, x: 0, y: 0, scale: 100, opacity: 100 },
		OVERLAY_LIVE_UNITS,
		{ defaultTextShadow: TEXT_SHADOW },
	);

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

		// Recalculate when the container or measured text changes size (e.g. mediaSize, font or weight changes)
		const observer = new ResizeObserver(recalculate);
		observer.observe(container);
		observer.observe(measure);
		return () => observer.disconnect();
	}, [textSize]);

	return (
		<div ref={containerRef} data-overlay-part="caption" style={containerStyle} className="relative">
			{/* Hidden single-line span used to measure the text's natural width at base size */}
			<div aria-hidden className="absolute inset-0 overflow-hidden pointer-events-none">
				<span
					ref={measureRef}
					className="absolute invisible whitespace-nowrap font-bold"
					style={{
						fontSize: textSize,
						...(textOverrides.fontFamily ? { fontFamily: textOverrides.fontFamily } : {}),
						...(textOverrides.fontWeight ? { fontWeight: textOverrides.fontWeight } : {}),
					}}
				>
					<InlineText text={text} emojiHeight={`${textSize * 1.2}px`} />
				</span>
			</div>
			<p
				style={{ textShadow: TEXT_SHADOW, fontSize, color: textColor, ...textOverrides }}
				className="font-bold text-center leading-snug px-4 line-clamp-4 overflow-hidden"
			>
				<InlineText text={text} emojiHeight={`${fontSize * 1.2}px`} />
			</p>
		</div>
	);
}
