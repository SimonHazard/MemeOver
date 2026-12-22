import { DURATION, EASE_OUT, SPRING_MEDIA_POP } from "@memeover/ui/lib/motion";
import { cn } from "@memeover/ui/lib/utils";
import { useState } from "react";
import type { DisplayQueueItem, OverlayPosition, Settings } from "@/shared/types";
import { MediaDisplay } from "./media-display";
import { usesSurprise } from "./surprise-media";

// ─── Position map (Tailwind) ──────────────────────────────────────────────────

const POSITION_CLASSES: Record<OverlayPosition, string> = {
	center: "inset-0 m-auto",
	"top-left": "top-8 left-8",
	top: "top-8 left-1/2 -translate-x-1/2",
	"top-right": "top-8 right-8",
	left: "top-1/2 left-8 -translate-y-1/2",
	right: "top-1/2 right-8 -translate-y-1/2",
	"bottom-left": "bottom-8 left-8",
	bottom: "bottom-8 left-1/2 -translate-x-1/2",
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
					className={cn(
						!usesSurprise(current, settings) && "overlay-pop",
						!isVisible && "overlay-exit",
					)}
					style={
						{
							"--pop-duration": `${SPRING_MEDIA_POP.duration}s`,
							"--exit-duration": `${settings.overlayLayout?.media.exitMs ?? DURATION.exit * 1000}ms`,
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
