import { Avatar, AvatarFallback, AvatarImage } from "@memeover/ui/components/ui/avatar";
import type { ReactNode } from "react";
import type { DisplayQueueItem, MediaQueueItem, Settings } from "@/shared/types";
import { fallbackAvatarColor } from "./author-badge";
import { InlineText } from "./text-bubble";

// Author name in vmin, reduced along with small medias. The avatar is 1.95 times as tall.
const NAME_SIZE = 4.4;
const AVATAR_RATIO = 1.95;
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
>;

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
	const unit = previewHeight ? "cqh" : "vmin";
	const px = (value: number) =>
		previewHeight ? `${(value * 100) / previewHeight}cqh` : `${value}px`;
	const [width, height] = previewHeight ? ["96cqw", "96cqh"] : ["(100vw - 4rem)", "(100vh - 4rem)"];
	const frame = px(bgEnabled ? 2 * (bgPadding + bgBorderWidth) : 0);
	const nameSize = Math.min(NAME_SIZE, mediaSize / 7);
	const outside = textPosition === "above" || textPosition === "below";
	// Room for the avatar and the two caption lines that extend past the media.
	const top = item.anonymous ? "0px" : `${0.7 * AVATAR_RATIO * nameSize}${unit}`;
	const caption =
		item.text && (outside || textPosition === "overlay-bottom")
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
}: {
	item: SurpriseItem;
	size: string;
	maxWidth: string;
	edge: string;
	still: boolean;
}) {
	const name = item.author_display_name ?? item.author_username;
	const whole =
		still ||
		!graphemes ||
		RIGHT_TO_LEFT.test(name) ||
		window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	return (
		<div className="surprise-author" data-edge={edge} style={{ fontSize: size, maxWidth }}>
			<Avatar className="surprise-avatar">
				<AvatarImage src={item.author_avatar_url} alt="" />
				<AvatarFallback
					style={{ backgroundColor: fallbackAvatarColor(item.author_id), fontSize: "0.8em" }}
				>
					{name.charAt(0).toUpperCase()}
				</AvatarFallback>
			</Avatar>
			<span className="surprise-name">
				{whole
					? name
					: Array.from(graphemes.segment(name), ({ segment, index }, order) => (
							<span
								key={index}
								style={{ animationDelay: `${Math.min(order, 16) * LETTER_DELAY_MS}ms` }}
							>
								{segment}
							</span>
						))}
			</span>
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
	children: ReactNode;
}) {
	// The keyed frame stays mounted when the author and caption move around the player.
	if (!enabled)
		return (
			<div className="relative inline-block">
				<div key="media" className="contents">
					{children}
				</div>
				{classicCaption}
			</div>
		);
	const { textPosition, position } = settings;
	const layout = surpriseLayout(settings, item, previewHeight);
	const edge = position.endsWith("left") ? "left" : position.endsWith("right") ? "right" : "center";
	// The lettering moves with the media. A centred one loses that room on both sides.
	const shift = `${Math.abs(settings.positionOffsetX) * (edge === "center" ? 2 : 1)}${previewHeight ? "cqw" : "vw"}`;
	const above = textPosition === "above";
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
			{sized && !item.anonymous && (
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
				/>
			)}
			{/* Wait for the first drawable frame so loading never consumes the zoom. */}
			<div
				key="media"
				className="surprise-media"
				data-enter={(ready && (!previewHeight || replay)) || undefined}
			>
				{children}
			</div>
			{item.text && (
				<p
					className="surprise-caption"
					data-caption={textPosition}
					data-edge={edge}
					style={{
						fontSize: layout.captionSize,
						maxWidth: `min(${layout.boxSize}, ${layout.availableWidth} - ${shift})`,
						...(above ? { bottom: `calc(100% + ${layout.top})` } : {}),
					}}
				>
					<InlineText text={item.text} />
				</p>
			)}
		</div>
	);
}
