import type { CSSProperties, ReactNode } from "react";
import {
	buildBoxPartStyle,
	buildTextPartStyle,
	buildTextPartWidth,
	OVERLAY_LIVE_UNITS,
	previewLayoutUnits,
} from "@/shared/overlay-layout";
import type { OverlayStyle } from "@/shared/overlay-style";
import type { MediaQueueItem, Settings } from "@/shared/types";
import {
	type AuthorItem,
	authorHeight,
	fadedColor,
	hasAuthor,
	OverlayAuthor,
	outlineStyle,
} from "./overlay-author";
import { InlineText } from "./text-bubble";

// Lettering size in vmin, reduced along with small medias.
const LETTERING_SIZE = 4.4;
// Part of the lettering above the media. The rest covers its top edge.
const LETTERING_OUTSIDE = 0.7;
// In rem, like the screen margin: the browser source scales the root font size.
const STACK_GAP_REM = 0.5;

type StageItem = AuthorItem & Pick<MediaQueueItem, "anonymous" | "text">;
export type StageSettings = OverlayStyle &
	Pick<
		Settings,
		| "overlayLayout"
		| "mediaSize"
		| "mediaOpacity"
		| "textSize"
		| "textPosition"
		| "textColor"
		| "position"
		| "positionOffsetX"
		| "bgEnabled"
		| "bgColor"
		| "bgOpacity"
		| "bgPadding"
		| "bgBorderColor"
		| "bgBorderOpacity"
		| "bgBorderWidth"
		| "bgBorderRadius"
	>;

/**
 * CSS lengths of an overlay item. `previewHeight` is the height of the monitor simulated by the
 * settings preview, where viewport units would resolve against the settings window.
 */
export function stageLayout(
	settings: StageSettings,
	item: Pick<StageItem, "anonymous" | "text">,
	{ previewHeight, maxSize = 100 }: { previewHeight?: number; maxSize?: number } = {},
) {
	const { textSize, textPosition, bgEnabled, bgPadding, bgBorderWidth } = settings;
	const preview = !!previewHeight;
	const box = Math.min(settings.mediaSize, maxSize);
	const unit = preview ? "cqh" : "vmin";
	const px = (value: number) => (preview ? `${(value * 100) / previewHeight}cqh` : `${value}px`);
	const [width, height] = preview ? ["96cqw", "96cqh"] : ["(100vw - 4rem)", "(100vh - 4rem)"];
	const badge = settings.authorStyle === "badge";
	const authorSize = badge
		? // Legible from 1080p to 4K.
			preview
			? "1.5cqh"
			: "clamp(12px, 1.5vmin, 22px)"
		: `${Math.min(LETTERING_SIZE, box / 7)}${unit}`;
	const authorRoom = hasAuthor(settings, item) ? authorHeight(settings) : 0;
	const captionSize = px(textSize);
	const stacked = textPosition === "above" || textPosition === "below";
	const captioned = !!item.text && settings.captionVisible;
	const frame = bgEnabled ? 2 * (bgPadding + bgBorderWidth) : 0;
	const gap = preview ? px(STACK_GAP_REM * 16) : `${STACK_GAP_REM}rem`;
	const gaps = (badge && authorRoom ? 1 : 0) + (captioned && stacked ? 1 : 0);
	/** Room for the lettering above the media, and for the caption line hanging below it. */
	const top = badge ? "0px" : `calc(${LETTERING_OUTSIDE * authorRoom} * ${authorSize})`;
	const bottom =
		captioned && textPosition === "overlay-edge" ? `calc(1.6 * ${captionSize})` : "0px";
	const reserved = [
		px(frame),
		`${gaps} * ${gap}`,
		badge ? `${authorRoom} * ${authorSize}` : top,
		captioned && stacked ? `2.8 * ${captionSize}` : bottom,
	];
	return {
		box: `${box}${unit}`,
		/** Captions keep the full width around a small sticker. */
		captionBox: `${settings.mediaSize}${unit}`,
		gap,
		px,
		authorSize,
		captionSize,
		top,
		bottom,
		availableWidth: `(${width} - ${px(frame)})`,
		/** The popup is centred: a taller stack would be cropped at both edges, author first. */
		maxHeight: `min(${box}${unit}, ${height} - ${reserved.join(" - ")})`,
	};
}

/** Large lettering hangs from the side of the media, which has to stay on the edge of the screen. */
const ALIGN = { left: "flex-start", center: "center", right: "flex-end" } as const;

function backgroundStyle(
	settings: StageSettings,
	{ px, gap }: ReturnType<typeof stageLayout>,
	preview: boolean,
): CSSProperties {
	if (!settings.bgEnabled) return { gap };
	return {
		gap,
		backgroundColor: fadedColor(settings.bgColor, settings.bgOpacity),
		border: `${px(settings.bgBorderWidth)} solid ${fadedColor(settings.bgBorderColor, settings.bgBorderOpacity)}`,
		borderRadius: px(settings.bgBorderRadius),
		padding: px(settings.bgPadding),
		maxWidth: preview ? "95cqw" : "95vw",
		maxHeight: preview ? "95cqh" : "95vh",
	};
}

/**
 * Author, background and caption around a media, a sound or a message. The settings preview renders
 * this same component, so it shows what the overlay will.
 */
export function MediaStage({
	item,
	settings,
	sized = true,
	ready = true,
	animated = true,
	maxSize,
	previewHeight,
	plain = false,
	children,
}: {
	item: StageItem;
	settings: StageSettings;
	/** The media has its final size, so the author and caption can be placed around it. */
	sized?: boolean;
	/** The first frame can be drawn. */
	ready?: boolean;
	animated?: boolean;
	/** Cap on the media size, in vmin. */
	maxSize?: number;
	previewHeight?: number;
	/** Messages and sounds: the author sits above and the content holds its own text. */
	plain?: boolean;
	children: ReactNode;
}) {
	const { textPosition, position, entrance, entranceMs, entranceScale, overlayLayout } = settings;
	const units = previewHeight ? previewLayoutUnits(previewHeight) : OVERLAY_LIVE_UNITS;
	const layout = stageLayout(settings, item, { previewHeight, maxSize });
	const edge = position.endsWith("left") ? "left" : position.endsWith("right") ? "right" : "center";
	const attached = !plain && settings.authorStyle === "lettering";
	// The lettering moves with the media. A centred one loses that room on both sides.
	const shift = `${Math.abs(settings.positionOffsetX) * (edge === "center" ? 2 : 1)}${previewHeight ? "cqw" : "vw"}`;
	const opacity = settings.mediaOpacity / 100;
	const author = sized && hasAuthor(settings, item) && (
		<OverlayAuthor
			item={item}
			settings={settings}
			units={units}
			size={layout.authorSize}
			animated={animated}
			edge={attached ? edge : undefined}
			// Attached to the stage, it already fades with it.
			opacity={attached ? undefined : opacity}
			maxWidth={
				attached && edge === "center"
					? `calc(50% + ${layout.availableWidth} / 2 - ${shift} / 2)`
					: attached
						? `calc(${layout.availableWidth} - ${shift})`
						: `min(max(${layout.box}, 10em), ${layout.availableWidth} - ${shift})`
			}
		/>
	);
	const captioned = !plain && settings.captionVisible && !!item.text;
	const overlaid = textPosition.startsWith("overlay-");
	// Under a badge, captions laid over a media stay within it, whatever side of the screen it is on.
	const inside = overlaid && textPosition !== "overlay-edge" && !attached;
	const captionWidth = inside
		? "92%"
		: `min(${layout.captionBox}, ${layout.availableWidth} - ${shift})`;
	const caption = captioned && (
		<p
			key="caption"
			data-overlay-part="caption"
			className="overlay-caption overlay-outline"
			data-caption={textPosition}
			data-edge={inside ? "center" : edge}
			data-inside={inside || undefined}
			style={{
				fontSize: layout.captionSize,
				color: settings.textColor,
				textTransform: settings.captionUppercase ? "uppercase" : undefined,
				maxWidth: captionWidth,
				width: inside ? captionWidth : undefined,
				...outlineStyle(settings.captionOutline, settings.captionOutlineColor),
				...buildTextPartWidth(overlayLayout.caption, captionWidth),
				...buildTextPartStyle(overlayLayout.caption, units, {
					x: overlaid && (inside || edge === "center") ? "-50%" : undefined,
					y: textPosition === "overlay-middle" ? "-50%" : undefined,
				}),
				// The stage already fades the captions laid over the media.
				opacity: ((overlaid ? 1 : opacity) * overlayLayout.caption.opacity) / 100,
			}}
		>
			<InlineText text={item.text ?? ""} />
		</p>
	);
	// Surge grows the media alone, between an author and a caption already in place.
	const surges = entrance === "surge" && !plain;
	return (
		<div
			className="overlay-stack"
			data-enter={(animated && sized && !surges && entrance) || undefined}
			style={
				{
					gap: layout.gap,
					visibility: sized ? "visible" : "hidden",
					"--enter-duration": `${entranceMs}ms`,
					"--enter-scale": entranceScale / 100,
				} as CSSProperties
			}
		>
			{!attached && author}
			<div
				className="overlay-background"
				style={{
					...backgroundStyle(settings, layout, !!previewHeight),
					alignItems: attached ? ALIGN[edge] : undefined,
				}}
			>
				{textPosition === "above" && caption}
				{/* On the whole group: the lettering must not stay opaque over a faded media. */}
				<div
					key="stage"
					className="overlay-stage"
					style={
						plain ? { opacity } : { opacity, marginTop: layout.top, marginBottom: layout.bottom }
					}
				>
					{attached && author}
					{/* Keyed: the player stays mounted when the author and caption move around it.
					    It waits for the first drawable frame so loading never consumes the entrance. */}
					<div
						key="media"
						className="overlay-media"
						data-overlay-part="media"
						data-enter={animated && ready && surges ? "surge" : undefined}
						style={{
							...buildBoxPartStyle(overlayLayout.media, units, layout.px(settings.mediaRadius)),
							// Still mounted: loading, the display time and the sound depend on the player.
							visibility: overlayLayout.media.hidden ? "hidden" : undefined,
						}}
					>
						{children}
					</div>
					{overlaid && caption}
				</div>
				{textPosition === "below" && caption}
			</div>
		</div>
	);
}
