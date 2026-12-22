import { Avatar, AvatarFallback, AvatarImage } from "@memeover/ui/components/ui/avatar";
import type { CSSProperties, ReactNode } from "react";
import {
	buildBoxPartStyle,
	buildTextPartStyle,
	defaultOverlayLayout,
	OVERLAY_LIVE_UNITS,
	type OverlayLayout,
	type OverlayLayoutUnits,
	type PartStyle,
	previewLayoutUnits,
} from "@/shared/overlay-layout";
import type { DisplayQueueItem, MediaQueueItem, Settings } from "@/shared/types";
import { fallbackAvatarColor } from "./author-badge";
import { InlineText } from "./text-bubble";

// Author name in vmin, reduced along with small medias. The avatar is 1.95 times as tall.
const NAME_SIZE = 4.4;
const AVATAR_RATIO = 1.95;
const NAME_HEIGHT_RATIO = 1.54;
const LETTER_DELAY_MS = 35;

const graphemes = typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : undefined;
// One box per letter would reverse these names and unjoin their letters.
const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

type SurpriseItem = Pick<
	MediaQueueItem,
	| "author_id"
	| "author_username"
	| "author_avatar_url"
	| "author_display_name"
	| "anonymous"
	| "text"
>;
type SurpriseSettings = Pick<
	Settings,
	| "mediaSize"
	| "mediaOpacity"
	| "textSize"
	| "textPosition"
	| "textColor"
	| "position"
	| "positionOffsetX"
	| "bgEnabled"
	| "bgPadding"
	| "bgBorderWidth"
> & {
	overlayLayout?: OverlayLayout;
};

export function usesSurprise(item: DisplayQueueItem, settings: Settings) {
	return (
		settings.surpriseOverlay &&
		item.type === "MEDIA" &&
		item.media_type !== "audio" &&
		item.media_type !== "sticker"
	);
}

/**
 * CSS lengths around a Surprise media. `previewHeight` is the height of the monitor simulated by
 * the settings preview, where viewport units would resolve against the settings window.
 */
export function surpriseLayout(
	settings: SurpriseSettings,
	item: Pick<SurpriseItem, "anonymous" | "text">,
	previewHeight?: number,
) {
	const { mediaSize, textSize, textPosition, bgEnabled, bgPadding, bgBorderWidth } = settings;
	const partLayout = settings.overlayLayout ?? defaultOverlayLayout;
	const showAvatar = !item.anonymous && !partLayout.avatar.hidden;
	const showName = !item.anonymous && !partLayout.name.hidden;
	const showAuthor = showAvatar || showName;
	const showCaption = !partLayout.caption.hidden && Boolean(item.text);
	const unit = previewHeight ? "cqh" : "vmin";
	const px = (value: number) =>
		previewHeight ? `${(value * 100) / previewHeight}cqh` : `${value}px`;
	const [width, height] = previewHeight ? ["96cqw", "96cqh"] : ["(100vw - 4rem)", "(100vh - 4rem)"];
	const frame = px(bgEnabled ? 2 * (bgPadding + bgBorderWidth) : 0);
	const nameSize = Math.min(NAME_SIZE, mediaSize / 7);
	const outside = textPosition === "above" || textPosition === "below";
	// Room for the avatar and the two caption lines that extend past the media.
	const top = !showAuthor
		? "0px"
		: `${0.7 * (showAvatar ? AVATAR_RATIO : NAME_HEIGHT_RATIO) * nameSize}${unit}`;
	const caption =
		showCaption && (outside || textPosition === "overlay-bottom")
			? px((outside ? 2.8 : 1.6) * textSize)
			: "0px";
	return {
		boxSize: `${mediaSize}${unit}`,
		nameSize: `${nameSize}${unit}`,
		captionSize: px(textSize),
		top,
		caption,
		availableWidth: `(${width} - ${frame})`,
		maxHeight: `min(${mediaSize}${unit}, ${height} - ${frame} - ${top} - ${caption})`,
	};
}

function SurpriseAuthor({
	item,
	size,
	maxWidth,
	edge,
	still,
	avatarPart,
	namePart,
	units,
}: {
	item: SurpriseItem;
	size: string;
	maxWidth: string;
	edge: string;
	still: boolean;
	avatarPart: PartStyle;
	namePart: PartStyle;
	units: OverlayLayoutUnits;
}) {
	const showAvatar = !avatarPart.hidden;
	const showName = !namePart.hidden;
	if (!showAvatar && !showName) return null;

	const name = item.author_display_name ?? item.author_username;
	const reduceMotion =
		typeof window !== "undefined" &&
		typeof window.matchMedia === "function" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	const whole = still || !graphemes || RIGHT_TO_LEFT.test(name) || reduceMotion;

	const effectiveMaxWidth =
		namePart.width > 100 ? `calc((${maxWidth}) * ${namePart.width / 100})` : maxWidth;
	const avatarStyle: CSSProperties = {
		...buildBoxPartStyle(avatarPart, units, {
			outlineRadius: "9999px",
			ringColorVar: "--ring-color",
		}),
		...(avatarPart.width !== 100
			? {
					width: `${(AVATAR_RATIO * avatarPart.width) / 100}em`,
					height: `${(AVATAR_RATIO * avatarPart.width) / 100}em`,
				}
			: {}),
	};
	const nameStyle: CSSProperties = {
		...(namePart.width !== 100 || namePart.align !== "inherit"
			? {
					maxWidth: `calc((${maxWidth}) * ${namePart.width / 100})`,
					...(namePart.align !== "inherit"
						? { width: `calc((${maxWidth}) * ${namePart.width / 100})` }
						: {}),
				}
			: {}),
		...buildTextPartStyle(namePart, units, {
			defaultOutlineColor: "#000000",
			surpriseOutline: true,
			surpriseTextShadow: true,
		}),
	};

	return (
		<div
			className="surprise-author"
			data-edge={edge}
			style={{ fontSize: size, maxWidth: effectiveMaxWidth }}
		>
			{showAvatar && (
				<Avatar
					data-overlay-part="avatar"
					className="surprise-avatar"
					style={Object.keys(avatarStyle).length > 0 ? avatarStyle : undefined}
				>
					<AvatarImage src={item.author_avatar_url} alt="" />
					<AvatarFallback
						style={{ backgroundColor: fallbackAvatarColor(item.author_id), fontSize: "0.8em" }}
					>
						{name.charAt(0).toUpperCase()}
					</AvatarFallback>
				</Avatar>
			)}
			{showName && (
				<span
					data-overlay-part="name"
					className="surprise-name"
					style={Object.keys(nameStyle).length > 0 ? nameStyle : undefined}
				>
					{whole
						? name
						: Array.from(graphemes.segment(name), ({ segment, index }, order) => (
								<span
									key={index}
									style={{
										animationDelay: `${(namePart.delayMs ?? 0) + Math.min(order, 16) * LETTER_DELAY_MS}ms`,
									}}
								>
									{segment}
								</span>
							))}
				</span>
			)}
		</div>
	);
}

export function SurpriseMedia({
	item,
	settings,
	sized = true,
	ready = true,
	previewHeight,
	replay = false,
	enabled = true,
	classicCaption,
	classicMediaRadius,
	children,
}: {
	item: SurpriseItem;
	settings: SurpriseSettings;
	/** The media has its final size, so the author and caption can be placed around it. */
	sized?: boolean;
	ready?: boolean;
	previewHeight?: number;
	replay?: boolean;
	enabled?: boolean;
	classicCaption?: ReactNode;
	classicMediaRadius?: string;
	children: ReactNode;
}) {
	const partLayout = settings.overlayLayout ?? defaultOverlayLayout;
	const units = previewHeight ? previewLayoutUnits(previewHeight) : OVERLAY_LIVE_UNITS;

	// The keyed frame stays mounted when the author and caption move around the player.
	if (!enabled) {
		const classicMediaStyle = buildBoxPartStyle(partLayout.media, units, {
			outlineRadius: classicMediaRadius,
			hideWithVisibility: true,
		});
		return (
			<div className="relative inline-block">
				<div
					key="media"
					data-overlay-part="media"
					className="block"
					style={Object.keys(classicMediaStyle).length > 0 ? classicMediaStyle : undefined}
				>
					{children}
				</div>
				{classicCaption}
			</div>
		);
	}
	const { textPosition, position } = settings;
	const layout = surpriseLayout(settings, item, previewHeight);
	const edge = position.endsWith("left") ? "left" : position.endsWith("right") ? "right" : "center";
	// The lettering moves with the media. A centred one loses that room on both sides.
	const shift = `${Math.abs(settings.positionOffsetX) * (edge === "center" ? 2 : 1)}${previewHeight ? "cqw" : "vw"}`;
	const above = textPosition === "above";
	const showAuthor = !item.anonymous && !(partLayout.avatar.hidden && partLayout.name.hidden);
	const showCaption = !partLayout.caption.hidden && item.text;

	const mediaStyle = buildBoxPartStyle(partLayout.media, units, {
		outlineRadius: previewHeight ? "min(3cqh, 8%)" : "min(3vmin, 8%)",
		hideWithVisibility: true,
	});
	const baseCaptionMaxWidth = `min(${layout.boxSize}, ${layout.availableWidth} - ${shift})`;
	const captionWidthStyle: CSSProperties =
		partLayout.caption.width !== 100
			? {
					width: `calc(${baseCaptionMaxWidth} * ${partLayout.caption.width / 100})`,
					maxWidth: `calc(${layout.availableWidth} - ${shift})`,
				}
			: partLayout.caption.align !== "inherit"
				? { minWidth: "100%" }
				: {};
	const captionBaseTranslate =
		edge === "center" || textPosition === "overlay-middle"
			? {
					x: edge === "center" ? "-50%" : undefined,
					y: textPosition === "overlay-middle" ? "-50%" : undefined,
				}
			: undefined;
	const captionStyle: CSSProperties = {
		fontSize: layout.captionSize,
		maxWidth: baseCaptionMaxWidth,
		...(above ? { bottom: `calc(100% + ${layout.top})` } : {}),
		...captionWidthStyle,
		...buildTextPartStyle(partLayout.caption, units, {
			baseTranslate: captionBaseTranslate,
			defaultOutlineColor: "#000000",
			surpriseOutline: true,
			surpriseTextShadow: true,
		}),
	};

	return (
		<div
			className="surprise-stage"
			style={{
				visibility: sized ? "visible" : "hidden",
				// On the whole group: the lettering must not stay opaque over a faded media.
				opacity: settings.mediaOpacity / 100,
				color: settings.textColor,
				marginTop: above ? `calc(${layout.top} + ${layout.caption})` : layout.top,
				marginBottom: above ? 0 : layout.caption,
			}}
		>
			{sized && showAuthor && (
				<SurpriseAuthor
					item={item}
					size={layout.nameSize}
					still={!!previewHeight && !replay}
					edge={edge}
					maxWidth={
						edge === "center"
							? `calc(50% + ${layout.availableWidth} / 2 - ${shift} / 2)`
							: `calc(${layout.availableWidth} - ${shift})`
					}
					avatarPart={partLayout.avatar}
					namePart={partLayout.name}
					units={units}
				/>
			)}
			{/* Wait for the first drawable frame so loading never consumes the zoom. */}
			<div
				key="media"
				data-overlay-part="media"
				className="surprise-media"
				data-enter={(ready && (!previewHeight || replay)) || undefined}
				style={Object.keys(mediaStyle).length > 0 ? mediaStyle : undefined}
			>
				{children}
			</div>
			{showCaption && (
				<p
					data-overlay-part="caption"
					className="surprise-caption"
					data-caption={textPosition}
					data-edge={edge}
					style={captionStyle}
				>
					<InlineText text={showCaption} />
				</p>
			)}
		</div>
	);
}
