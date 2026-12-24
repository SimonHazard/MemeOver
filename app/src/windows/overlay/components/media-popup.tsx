import { DURATION, EASE_OUT } from "@memeover/ui/lib/motion";
import { useState } from "react";
import type { DisplayQueueItem, OverlayPosition, Settings } from "@/shared/types";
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

export function MediaPopup({
	current,
	isVisible,
	settings,
	onExitComplete,
	onVideoEnd,
	startTimer,
	onMediaError,
	muted = false,
}: MediaPopupProps) {
	// The player retains current until the exit completes. Ignore bubbled badge animations.
	const [exited, setExited] = useState<string | null>(null);
	if (!current || (!isVisible && exited === current.queueId)) return null;
	return (
		<div
			key={current.queueId}
			className={`fixed flex items-center justify-center ${POSITION_CLASSES[settings.position]}`}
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
						setExited(current.queueId);
						onExitComplete();
					}}
				>
					<MediaDisplay
						item={current}
						settings={settings}
						onVideoEnd={onVideoEnd}
						startTimer={startTimer}
						onMediaError={onMediaError}
						muted={muted}
					/>
				</div>
			</div>
		</div>
	);
}
