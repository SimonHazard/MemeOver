import type React from "react";
import { useCallback, useRef, useState } from "react";
import {
	buildTextPartStyle,
	defaultPartStyle,
	OVERLAY_LIVE_UNITS,
	withoutOffsets,
} from "@/shared/overlay-layout";
import type { DisplayQueueItem, Settings } from "@/shared/types";
import { displayTimerMs, shouldArmDisplayTimer } from "../hooks/media-display-decisions";
import { useFrozenDownload } from "../hooks/useFrozenDownload";
import { useMediaElement } from "../hooks/useMediaElement";
import { isVideoBackedGif } from "../media/media-kind";
import { AudioEqualizer } from "./audio-equalizer";
import { MediaStage, stageLayout } from "./media-stage";
import { outlineStyle } from "./overlay-author";
import { OverlayImage } from "./overlay-image";
import { InlineText, TextDisplay } from "./text-bubble";

// Stickers use fit-box too but capped smaller — Discord sticker assets lose fidelity past ~25vmin.
const STICKER_MAX_VMIN = 25;

export { isVideoBackedGif } from "../media/media-kind";

/** Set by the browser source only, to keep the desktop's proportions at another size. */
export const NATURAL_SIZE_ZOOM_VAR = "--source-natural-size-zoom";
const NATURAL_SIZE_ZOOM = `var(${NATURAL_SIZE_ZOOM_VAR}, 1)`;

/**
 * Lets a media shrink to fit the limits. One smaller than them keeps its natural size, in pixels,
 * which only `zoom` can scale. `zoom` multiplies the limits as well, hence the division.
 */
function fitBox(maxWidth: string, maxHeight: string, scale: number): React.CSSProperties {
	const zoom = scale === 1 ? NATURAL_SIZE_ZOOM : `calc(${NATURAL_SIZE_ZOOM} * ${scale})`;
	return {
		zoom,
		maxWidth: `calc(${maxWidth} / ${zoom})`,
		maxHeight: `calc(${maxHeight} / ${zoom})`,
		width: "auto",
		height: "auto",
	};
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface MediaDisplayProps {
	item: DisplayQueueItem;
	/** False while it loads out of sight, waiting for its turn. */
	active?: boolean;
	settings: Settings;
	onVideoEnd: () => void;
	startTimer: () => void;
	/** The media no longer needs the connection. */
	onLoaded?: () => void;
	/** Its early download died: mount it again. */
	onDead?: () => void;
	onMediaError: () => void;
	muted: boolean;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function MediaDisplay({
	item,
	active = true,
	settings,
	onVideoEnd,
	startTimer,
	onLoaded,
	onDead,
	onMediaError,
	muted,
}: MediaDisplayProps) {
	const [sized, setSized] = useState(false);
	const [ready, setReady] = useState(false);
	const element = useRef<HTMLImageElement | HTMLMediaElement | null>(null);
	// An image has no element until its file is chosen.
	const [lateImage, setLateImage] = useState<HTMLImageElement | null>(null);
	const displayMs = displayTimerMs(item, settings, "started");
	useMediaElement(element, { lateImage, active, displayMs, startTimer, onLoaded, onDead });
	useFrozenDownload(
		element,
		active && !shouldArmDisplayTimer(item, settings.syncMediaDuration),
		onMediaError,
	);
	const videoBackedGif = item.type === "MEDIA" && isVideoBackedGif(item.media_type, item.media_url);
	const soundMuted = muted || videoBackedGif || settings.volume === 0;
	// A live profile change keeps the same player, so metadata will not load again.
	const volume = videoBackedGif ? 0 : settings.volume / 100;
	const applyVolume = useCallback(
		(player: HTMLMediaElement | null) => {
			element.current = player;
			if (player) player.volume = volume;
		},
		[volume],
	);
	// A slow image knows its size long before `load`: show its author and caption meanwhile.
	const showAuthor = useCallback(() => setSized(true), []);
	const watchImage = useCallback((image: HTMLImageElement) => {
		element.current = image;
		setLateImage(image);
	}, []);

	if (item.type === "TEXT") {
		const message = {
			...settings,
			// Intentionally not applied: messages must stay fully readable.
			mediaOpacity: 100,
			// A message has no media to outline or resize, but appears where the group was moved.
			overlayLayout: {
				...settings.overlayLayout,
				media: {
					...defaultPartStyle,
					x: settings.overlayLayout.media.x,
					y: settings.overlayLayout.media.y,
				},
			},
		};
		return (
			<MediaStage item={item} settings={message} plain>
				<TextDisplay text={item.text} width={`${settings.mediaSize}vmin`} settings={message} />
			</MediaStage>
		);
	}

	// Fit-box model: the media fits a `mediaSize × mediaSize` vmin square,
	// preserving its aspect ratio. vmin (vs vw) keeps the visual size consistent
	// across monitor orientations and caps height automatically for portrait content.
	const maxSize = item.media_type === "sticker" ? STICKER_MAX_VMIN : undefined;
	const layout = stageLayout(settings, item, { maxSize });
	const mediaStyle: React.CSSProperties = {
		...fitBox(layout.box, layout.maxHeight, layout.scale),
		borderRadius:
			item.media_type === "sticker"
				? undefined
				: `calc(${settings.mediaRadius}px / ${NATURAL_SIZE_ZOOM})`,
	};

	if (item.media_type === "audio") {
		const caption = withoutOffsets(settings.overlayLayout).caption;
		return (
			<MediaStage item={item} settings={settings} plain>
				<div
					style={{ maxWidth: layout.box }}
					className={
						settings.bgEnabled
							? "flex flex-col items-center gap-3"
							: "rounded-xl bg-black/70 p-6 flex flex-col items-center gap-3"
					}
				>
					<div style={{ zoom: layout.scale }}>
						<AudioEqualizer />
					</div>
					<audio
						src={item.media_url}
						autoPlay={active}
						preload="auto"
						muted={soundMuted}
						className="hidden"
						ref={applyVolume}
						onPlay={startTimer}
						onEnded={onVideoEnd}
						onError={onMediaError}
					/>
					{settings.captionVisible && item.text && (
						<p
							data-overlay-part="caption"
							style={{
								color: settings.textColor,
								fontSize: layout.captionSize,
								...outlineStyle(settings.captionOutline, settings.captionOutlineColor),
								width: `${caption.width}%`,
								...buildTextPartStyle(caption, OVERLAY_LIVE_UNITS),
								// Readable even when the player around it is hidden.
								visibility: settings.overlayLayout.media.hidden ? "visible" : undefined,
							}}
							className="overlay-outline font-bold text-center leading-snug line-clamp-2"
						>
							<InlineText text={item.text} />
						</p>
					)}
				</div>
			</MediaStage>
		);
	}

	return (
		<MediaStage item={item} settings={settings} sized={sized} ready={ready} maxSize={maxSize}>
			{item.media_type === "video" || videoBackedGif ? (
				<video
					src={item.media_url}
					autoPlay={active}
					preload="auto"
					loop={videoBackedGif || item.replayOf === "screen-test"}
					muted={soundMuted}
					ref={applyVolume}
					onLoadedData={() => {
						setSized(true);
						setReady(true);
					}}
					onPlay={startTimer}
					onEnded={videoBackedGif ? undefined : onVideoEnd}
					onError={onMediaError}
					style={{ ...mediaStyle, background: "transparent" }}
					className="block"
				/>
			) : (
				<OverlayImage
					item={item}
					boxVmin={Number.parseFloat(layout.box)}
					onElement={watchImage}
					onSized={showAuthor}
					onLoad={() => {
						setSized(true);
						setReady(true);
						startTimer();
					}}
					onError={onMediaError}
					style={mediaStyle}
				/>
			)}
		</MediaStage>
	);
}
