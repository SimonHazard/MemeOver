import type React from "react";
import { useCallback, useMemo, useState } from "react";
import type { DisplayQueueItem, Settings, TextPosition } from "@/shared/types";
import { isVideoBackedGif } from "../media/media-kind";
import { AudioEqualizer } from "./audio-equalizer";
import { AUTHOR_BADGE_HEIGHT, AuthorBadge } from "./author-badge";
import { SurpriseMedia, usesSurprise } from "./surprise-media";
import { InlineText, TextDisplay } from "./text-bubble";

const CAPTION_SHADOW = "-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000";
// Impact-style stroke — a denser 4-directional outline for overlay captions
const OVERLAY_CAPTION_SHADOW =
	"-2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 2px 2px 0 #000, -2px 0 0 #000, 2px 0 0 #000, 0 -2px 0 #000, 0 2px 0 #000";
// Stickers use fit-box too but capped smaller — Discord sticker assets lose fidelity past ~25vmin.
const STICKER_MAX_VMIN = 25;
// Edge positions sit 2rem from the screen border; keep the same room on both sides.
const VIEWPORT_MARGIN = "4rem";
// Matches the `gap-2` between the badge, caption and media.
const STACK_GAP_PX = 8;
// Inline captions are `line-clamp-2 leading-snug`.
const CAPTION_LINES = 2;
const CAPTION_LINE_HEIGHT = 1.375;
const SLOW_IMAGE_POLL_MS = 500;

export { isVideoBackedGif } from "../media/media-kind";

function hexToRgba(hex: string, opacity: number): string {
	const r = parseInt(hex.slice(1, 3), 16);
	const g = parseInt(hex.slice(3, 5), 16);
	const b = parseInt(hex.slice(5, 7), 16);
	return `rgba(${r}, ${g}, ${b}, ${opacity / 100})`;
}

function isOverlayMode(pos: TextPosition): boolean {
	return pos === "overlay-top" || pos === "overlay-middle" || pos === "overlay-bottom";
}

function overlayAnchorClass(pos: TextPosition): string {
	if (pos === "overlay-top") return "top-2 left-1/2 -translate-x-1/2";
	if (pos === "overlay-middle") return "top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2";
	return "bottom-2 left-1/2 -translate-x-1/2"; // overlay-bottom
}

interface MediaHeightLayout {
	boxSize: string;
	hasBadge: boolean;
	bgEnabled: boolean;
	bgPadding: number;
	bgBorderWidth: number;
	/** Font size of the inline caption in px, or null when there is none. */
	inlineCaptionSize: number | null;
}

/**
 * Caps the media height so the whole stack (author badge, background, caption,
 * media) fits the screen. The popup is centred, so any overflow would be split
 * between the top and bottom edges and crop the badge first.
 */
export function mediaMaxHeight({
	boxSize,
	hasBadge,
	bgEnabled,
	bgPadding,
	bgBorderWidth,
	inlineCaptionSize,
}: MediaHeightLayout): string {
	let reservedPx = 0;
	if (bgEnabled) reservedPx += 2 * (bgPadding + bgBorderWidth);
	if (inlineCaptionSize !== null) {
		reservedPx += Math.ceil(inlineCaptionSize * CAPTION_LINE_HEIGHT * CAPTION_LINES) + STACK_GAP_PX;
	}
	if (hasBadge) reservedPx += STACK_GAP_PX;
	const badge = hasBadge ? ` - ${AUTHOR_BADGE_HEIGHT}` : "";
	return `min(${boxSize}, calc(100vh - ${VIEWPORT_MARGIN}${badge} - ${reservedPx}px))`;
}

/** Set by the browser source only, to keep the desktop's proportions at another size. */
export const NATURAL_SIZE_ZOOM_VAR = "--source-natural-size-zoom";
const NATURAL_SIZE_ZOOM = `var(${NATURAL_SIZE_ZOOM_VAR}, 1)`;

/**
 * Lets a media shrink to fit the limits. One smaller than them keeps its natural size, in pixels,
 * which only `zoom` can scale. `zoom` multiplies the limits as well, hence the division.
 */
function fitBox(maxWidth: string, maxHeight: string): React.CSSProperties {
	return {
		zoom: NATURAL_SIZE_ZOOM,
		maxWidth: `calc(${maxWidth} / ${NATURAL_SIZE_ZOOM})`,
		maxHeight: `calc(${maxHeight} / ${NATURAL_SIZE_ZOOM})`,
		width: "auto",
		height: "auto",
	};
}

// ─── Caption variants ─────────────────────────────────────────────────────────

function InlineCaption({
	text,
	width,
	color,
	fontSize,
}: {
	text: string;
	width: string;
	color: string;
	fontSize: number;
}) {
	return (
		<p
			style={{ maxWidth: width, textShadow: CAPTION_SHADOW, color, fontSize }}
			className="font-semibold text-center leading-snug line-clamp-2 overflow-hidden px-2"
		>
			<InlineText text={text} />
		</p>
	);
}

function OverlayCaption({
	text,
	color,
	fontSize,
	anchorClass,
}: {
	text: string;
	color: string;
	fontSize: number;
	anchorClass: string;
}) {
	return (
		<p
			style={{
				textShadow: OVERLAY_CAPTION_SHADOW,
				color,
				fontSize,
			}}
			className={`absolute ${anchorClass} w-[92%] font-black uppercase text-center leading-tight tracking-wide line-clamp-3 overflow-hidden pointer-events-none`}
		>
			<InlineText text={text} emojiHeight={`${fontSize * 1.1}px`} />
		</p>
	);
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface MediaDisplayProps {
	item: DisplayQueueItem;
	settings: Settings;
	onVideoEnd: () => void;
	startTimer: () => void;
	onMediaError: () => void;
	muted: boolean;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function MediaDisplay({
	item,
	settings,
	onVideoEnd,
	startTimer,
	onMediaError,
	muted,
}: MediaDisplayProps) {
	const [ratio, setRatio] = useState(0);
	const [ready, setReady] = useState(false);
	const surprise = usesSurprise(item, settings);
	const videoBackedGif = item.type === "MEDIA" && isVideoBackedGif(item.media_type, item.media_url);
	const soundMuted = muted || videoBackedGif || settings.volume === 0;
	// A live profile change keeps the same player, so metadata will not load again.
	const volume = videoBackedGif ? 0 : settings.volume / 100;
	const applyVolume = useCallback(
		(player: HTMLMediaElement | null) => {
			if (player) player.volume = volume;
		},
		[volume],
	);
	// A slow image knows its size long before `load`: show its author and caption meanwhile.
	const watchSlowImage = useCallback((image: HTMLImageElement | null) => {
		if (!image) return;
		const poll = setInterval(() => {
			if (!image.naturalHeight) return;
			setRatio(image.naturalWidth / image.naturalHeight);
			clearInterval(poll);
		}, SLOW_IMAGE_POLL_MS);
		return () => clearInterval(poll);
	}, []);

	// Fit-box model: the media fits a `mediaSize × mediaSize` vmin square,
	// preserving its aspect ratio. vmin (vs vw) keeps the visual size consistent
	// across monitor orientations and caps height automatically for portrait content.
	const boxSize = `${settings.mediaSize}vmin`;
	const {
		bgEnabled,
		bgColor,
		bgOpacity,
		bgBorderColor,
		bgBorderOpacity,
		bgBorderWidth,
		bgBorderRadius,
		bgPadding,
		textPosition,
		textSize,
		textColor,
	} = settings;

	const bgWrapperStyle: React.CSSProperties = useMemo(() => {
		if (!bgEnabled) return {};
		return {
			backgroundColor: hexToRgba(bgColor, bgOpacity),
			borderColor: hexToRgba(bgBorderColor, bgBorderOpacity),
			borderWidth: bgBorderWidth,
			borderStyle: "solid",
			borderRadius: bgBorderRadius,
			padding: bgPadding,
			maxWidth: "95vw",
			maxHeight: "95vh",
			boxSizing: "border-box",
		};
	}, [
		bgEnabled,
		bgColor,
		bgOpacity,
		bgBorderColor,
		bgBorderOpacity,
		bgBorderWidth,
		bgBorderRadius,
		bgPadding,
	]);

	// The author has its own readable pill; the configurable background belongs
	// only to the content, avoiding two stacked backgrounds around the badge.
	const hasBadge = item.type === "TEXT" || !item.anonymous;
	const authorBadge = hasBadge && (
		<AuthorBadge
			authorId={item.author_id}
			username={item.author_username}
			displayName={item.author_display_name}
			avatarUrl={item.author_avatar_url}
			maxWidth={boxSize}
		/>
	);
	function withBackground(content: React.ReactNode) {
		return bgEnabled ? (
			<div style={bgWrapperStyle} className="flex flex-col items-center gap-2">
				{content}
			</div>
		) : (
			content
		);
	}

	// TEXT branch — opacity intentionally not applied: text must stay fully readable
	if (item.type === "TEXT") {
		return (
			<div className="flex flex-col items-center gap-2">
				{authorBadge}
				{withBackground(
					<TextDisplay
						text={item.text}
						width={boxSize}
						textSize={textSize}
						textColor={textColor}
					/>,
				)}
			</div>
		);
	}

	// MEDIA branch — item is narrowed to MediaQueueItem here
	const opacity = settings.mediaOpacity / 100;
	const caption = item.text ?? "";
	// Audio has its own layout with an integrated caption — external caption modes don't apply.
	const hasCaption = item.media_type !== "audio" && caption.length > 0;
	const useOverlay = hasCaption && isOverlayMode(textPosition);
	const useInlineCaption = hasCaption && !useOverlay;
	const fitBoxStyle = surprise
		? { width: "100%", height: "auto" }
		: fitBox(
				boxSize,
				mediaMaxHeight({
					boxSize,
					hasBadge,
					bgEnabled,
					bgPadding,
					bgBorderWidth,
					inlineCaptionSize: useInlineCaption ? textSize : null,
				}),
			);

	const mediaNode = (() => {
		if (item.media_type === "video" || videoBackedGif) {
			return (
				<video
					src={item.media_url}
					autoPlay
					loop={videoBackedGif}
					muted={soundMuted}
					ref={applyVolume}
					onLoadedData={(e) => {
						const { videoWidth, videoHeight } = e.currentTarget;
						// A file with sound but no picture still shows its author and caption.
						setRatio(videoWidth / videoHeight || 16 / 9);
						setReady(true);
					}}
					onPlay={startTimer}
					onEnded={videoBackedGif ? undefined : onVideoEnd}
					onError={onMediaError}
					style={{ ...fitBoxStyle, background: "transparent", opacity }}
					className="rounded-xl block"
				/>
			);
		}
		if (item.media_type === "image" || item.media_type === "gif") {
			return (
				<img
					ref={watchSlowImage}
					src={item.media_url}
					alt=""
					onLoad={(e) => {
						const { naturalWidth, naturalHeight } = e.currentTarget;
						if (naturalHeight) setRatio(naturalWidth / naturalHeight);
						setReady(true);
						startTimer();
					}}
					onError={onMediaError}
					style={{ ...fitBoxStyle, opacity }}
					className="rounded-xl block"
					draggable={false}
				/>
			);
		}
		if (item.media_type === "audio") {
			return (
				<div
					style={{ maxWidth: boxSize, opacity }}
					className={
						bgEnabled
							? "rounded-xl flex flex-col items-center gap-3"
							: "rounded-xl bg-black/70 backdrop-blur-lg p-6 flex flex-col items-center gap-3"
					}
				>
					<AudioEqualizer />
					<audio
						src={item.media_url}
						autoPlay
						muted={soundMuted}
						className="hidden"
						ref={applyVolume}
						onPlay={startTimer}
						onEnded={onVideoEnd}
						onError={onMediaError}
					/>
					{caption && (
						<p
							style={{ textShadow: CAPTION_SHADOW, color: textColor, fontSize: textSize }}
							className="font-semibold text-center leading-snug line-clamp-2 overflow-hidden w-full"
						>
							<InlineText text={caption} />
						</p>
					)}
				</div>
			);
		}
		// Sticker — fit-box with a tighter cap to preserve Discord sticker fidelity
		const stickerBox = `${Math.min(settings.mediaSize, STICKER_MAX_VMIN)}vmin`;
		return (
			<img
				src={item.media_url}
				alt=""
				onLoad={startTimer}
				onError={onMediaError}
				style={{ ...fitBox(stickerBox, stickerBox), opacity }}
				className="block"
				draggable={false}
			/>
		);
	})();

	// Keep the player under the same elements across live style, caption and background edits.
	const inlineCaption =
		!surprise && useInlineCaption ? (
			<InlineCaption text={caption} width={boxSize} color={textColor} fontSize={textSize} />
		) : null;
	const overlayCaption =
		!surprise && useOverlay ? (
			<OverlayCaption
				text={caption}
				color={textColor}
				fontSize={textSize}
				anchorClass={overlayAnchorClass(textPosition)}
			/>
		) : null;
	return (
		<div className="flex flex-col items-center gap-2">
			{!surprise && authorBadge}
			<div style={bgWrapperStyle} className="flex flex-col items-center gap-2">
				{textPosition === "above" && inlineCaption}
				<SurpriseMedia
					item={item}
					settings={settings}
					ratio={ratio}
					ready={ready}
					enabled={surprise}
					classicCaption={overlayCaption}
				>
					{mediaNode}
				</SurpriseMedia>
				{textPosition === "below" && inlineCaption}
			</div>
		</div>
	);
}
