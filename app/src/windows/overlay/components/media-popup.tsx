import { DURATION, EASE_OUT } from "@memeover/ui/lib/motion";
import { useState } from "react";
import type { DisplayQueueItem, OverlayPosition, Settings } from "@/shared/types";
import { freshUrl } from "../hooks/media-display-decisions";
import { MediaDisplay } from "./media-display";

// `transform`, not the `translate` utilities: OBS 30 embeds a Chromium without that property.
// ─── Position map (Tailwind) ──────────────────────────────────────────────────

const POSITION_CLASSES: Record<OverlayPosition, string> = {
	center: "inset-0 m-auto",
	"top-left": "top-8 left-8",
	top: "top-8 left-1/2 [transform:translateX(-50%)]",
	"top-right": "top-8 right-8",
	left: "top-1/2 left-8 [transform:translateY(-50%)]",
	right: "top-1/2 right-8 [transform:translateY(-50%)]",
	"bottom-left": "bottom-8 left-8",
	bottom: "bottom-8 left-1/2 [transform:translateX(-50%)]",
	"bottom-right": "bottom-8 right-8",
};

// ─── Props ────────────────────────────────────────────────────────────────────

interface MediaPopupProps {
	current: DisplayQueueItem | null;
	/** Loads out of sight, in the element that will show it. */
	preload?: DisplayQueueItem | null;
	onLoaded?: () => void;
	onPreloadError?: (queueId: string) => void;
	isVisible: boolean;
	settings: Settings;
	onExitComplete: () => void;
	onVideoEnd: () => void;
	startTimer: () => void;
	onMediaError: () => void;
	/** Mutes media sound on this surface (desktop overlay mute, browser source preview before a gesture). */
	muted?: boolean;
}

// ─── Component ────────────────────────────────────────────────────────────────

const noop = () => {};

export function MediaPopup({ current, preload, onPreloadError, ...props }: MediaPopupProps) {
	// One keyed list: the element that loaded an item is the one that shows it. WebKit would
	// download a video again for another element.
	return [
		current && <PopupItem key={current.queueId} {...props} item={current} active />,
		preload && (
			<PopupItem
				key={preload.queueId}
				{...props}
				item={preload}
				active={false}
				isVisible
				startTimer={noop}
				onMediaError={() => onPreloadError?.(preload.queueId)}
			/>
		),
	];
}

function PopupItem({
	item,
	active,
	isVisible,
	settings,
	onExitComplete,
	onVideoEnd,
	startTimer,
	onLoaded,
	onMediaError,
	muted = false,
}: Omit<MediaPopupProps, "current" | "preload" | "onPreloadError"> & {
	item: DisplayQueueItem;
	/** False while it loads, waiting for its turn. */
	active: boolean;
}) {
	// The player retains current until the exit completes. Ignore bubbled badge animations.
	const [exited, setExited] = useState(false);
	const [dead, setDead] = useState(false);
	// Linux WebKit drops what a waiting player has loaded when its sound is switched, and only
	// notices once it plays: load it again right away.
	const hasSound =
		item.type === "MEDIA" && (item.media_type === "video" || item.media_type === "audio");
	const silent = hasSound && (muted || settings.volume === 0);
	const [loadedSilent, setLoadedSilent] = useState(silent);
	if (!active && silent !== loadedSilent) setLoadedSilent(silent);
	if (!isVisible && exited) return null;
	return (
		// `display: none` rather than `visibility`: the CSS entrances start when its turn comes.
		<div
			data-preload={active ? undefined : ""}
			className={`fixed ${active ? "flex" : "hidden"} items-center justify-center ${POSITION_CLASSES[settings.position]}`}
		>
			<div
				style={{
					transform: `translate(${settings.positionOffsetX}vw, ${settings.positionOffsetY}vh)`,
				}}
			>
				<div
					className={isVisible ? undefined : "overlay-exit"}
					style={
						{
							"--exit-duration": `${settings.exitMs}ms`,
							"--reduced-duration": `${DURATION.reduced}s`,
							"--popup-ease": `cubic-bezier(${EASE_OUT})`,
						} as React.CSSProperties
					}
					onAnimationEnd={(event) => {
						if (
							event.target !== event.currentTarget ||
							isVisible ||
							!event.animationName.startsWith("overlay-exit")
						)
							return;
						setExited(true);
						onExitComplete();
					}}
				>
					<MediaDisplay
						key={`${loadedSilent}-${dead}`}
						item={
							dead && item.type === "MEDIA"
								? { ...item, media_url: freshUrl(item.media_url) }
								: item
						}
						active={active}
						settings={settings}
						onVideoEnd={onVideoEnd}
						startTimer={startTimer}
						onLoaded={onLoaded}
						onDead={() => setDead(true)}
						onMediaError={onMediaError}
						muted={muted}
					/>
				</div>
			</div>
		</div>
	);
}
