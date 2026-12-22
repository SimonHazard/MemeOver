import type { CSSProperties, ReactNode } from "react";
import type { DisplayQueueItem, MediaQueueItem, Settings } from "@/shared/types";
import { AuthorBadge } from "./author-badge";
import { InlineText } from "./text-bubble";

export function usesSurprise(item: DisplayQueueItem, settings: Settings) {
	return (
		settings.surpriseOverlay &&
		item.type === "MEDIA" &&
		item.media_type !== "audio" &&
		item.media_type !== "sticker"
	);
}

export function SurpriseMedia({
	item,
	settings,
	ratio,
	ready = true,
	previewHeight,
	replay = false,
	enabled = true,
	classicCaption,
	children,
}: {
	item: Pick<
		MediaQueueItem,
		| "author_id"
		| "author_username"
		| "author_avatar_url"
		| "author_display_name"
		| "anonymous"
		| "text"
	>;
	previewHeight?: number;
	replay?: boolean;
	enabled?: boolean;
	classicCaption?: ReactNode;
	settings: Pick<
		Settings,
		| "mediaSize"
		| "surpriseStyle"
		| "textSize"
		| "textPosition"
		| "position"
		| "positionOffsetX"
		| "bgEnabled"
		| "bgPadding"
		| "bgBorderWidth"
		| "textColor"
	>;
	ratio: number;
	ready?: boolean;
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
	const { mediaSize, textSize, textPosition, position, bgEnabled, bgPadding, bgBorderWidth } =
		settings;
	const style = settings.surpriseStyle;
	const showAuthor = !item.anonymous && (style.name || style.avatar);
	const showCaption = style.caption && item.text;
	const frame = bgEnabled ? 2 * (bgPadding + bgBorderWidth) : 0;
	const edge = position.endsWith("left") ? "left" : position.endsWith("right") ? "right" : "center";
	const outside = textPosition === "above" || textPosition === "below";
	const unit = previewHeight ? "cqh" : "vmin";
	const px = (value: number) =>
		previewHeight ? `(${(value * 100) / previewHeight}cqh)` : `${value}px`;
	const viewport = previewHeight ? ["96cqw", "96cqh"] : ["100vw - 4rem", "100vh - 4rem"];
	// Enlarge captions only. Standalone messages and audio keep their configured size.
	const captionSize = `min(${px((textSize * style.captionScale) / 100)}, 8${unit}, ${mediaSize / 6}${unit})`;
	const badgeSize = `min(${(4.4 * style.nameSize) / 100}${unit}, ${mediaSize / 7}${unit})`;
	// Reserve the parts of the avatar and two caption lines that extend past the image.
	const avatarSize = `min(${(8.58 * style.avatarSize) / 100}${unit}, ${(mediaSize * 1.95) / 7}${unit})`;
	const top = !showAuthor
		? "0px"
		: `calc(0.7 * max(${style.avatar ? avatarSize : "0px"}, ${style.name ? `1.54 * ${badgeSize}` : "0px"}))`;
	const bottom =
		showCaption && (outside || textPosition === "overlay-bottom")
			? `calc(${outside ? 2.8 : 1.6} * ${captionSize})`
			: "0px";
	const available = `calc(${viewport[0]} - ${px(frame)})`;
	// The caption moves with the media. A centred one loses that room on both sides.
	const shift = `${Math.abs(settings.positionOffsetX) * (edge === "center" ? 2 : 1)}${previewHeight ? "cqw" : "vw"}`;
	const height = `min(${mediaSize}${unit}, ${viewport[1]} - ${px(frame)} - ${top} - ${bottom})`;
	return (
		<div
			className="relative"
			style={
				{
					"--zoom-duration": `${style.zoomMs}ms`,
					"--zoom-delay": `${style.delayMs}ms`,
					"--avatar-size": avatarSize,
					"--ring-width": `${style.ringWidth / 100}em`,
					"--zoom-start": style.startScale / 100,
					"--wave-duration": `${style.waveMs}ms`,
					"--wave-rise": `${-style.waveHeight / 100}em`,
					"--ring-color": style.ringColor,
					"--ring-glow": `${style.glow / 100}em`,
					"--name-color": style.nameColor,
					"--outline": `${style.outline / 100}em`,
					"--outline-color": style.outlineColor,
					"--corners": `min(${style.corners}${unit},8%)`,
					visibility: ratio ? "visible" : "hidden",
					width: `min(${available}, ${height} * ${ratio})`,
					marginTop: `calc(${top} + ${textPosition === "above" ? bottom : "0px"})`,
					marginBottom: textPosition === "above" ? 0 : bottom,
				} as CSSProperties
			}
		>
			{ratio > 0 && showAuthor && (
				<AuthorBadge
					surpriseSize={badgeSize}
					surprise={style}
					still={!!previewHeight && !replay}
					edge={edge}
					maxWidth={
						edge === "center"
							? `calc(50% + ${available} / 2 - ${shift} / 2)`
							: `calc(${available} - ${shift})`
					}
					authorId={item.author_id}
					username={item.author_username}
					displayName={item.author_display_name}
					avatarUrl={item.author_avatar_url}
				/>
			)}
			{/* Wait for the first drawable frame so loading never consumes the zoom. */}
			<div
				key="media"
				className="surprise-media"
				data-enter={(ready && style.zoomMs > 0 && (!previewHeight || replay)) || undefined}
			>
				{children}
			</div>
			{showCaption && (
				<p
					className="surprise-caption"
					data-caption={textPosition}
					data-edge={edge}
					style={{
						color: settings.textColor,
						fontSize: captionSize,
						maxWidth: `calc(${available} - ${shift})`,
						...(textPosition === "above" ? { bottom: `calc(100% + ${top})` } : {}),
					}}
				>
					<InlineText text={showCaption} />
				</p>
			)}
		</div>
	);
}
