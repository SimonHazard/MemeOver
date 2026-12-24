import { DURATION, EASE_OUT } from "@memeover/ui/lib/motion";
import { cn } from "@memeover/ui/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Collapsible } from "@/components/motion/collapsible";
import type { OverlayPosition, Settings } from "@/shared/types";
import {
	MediaStage,
	type StageSettings,
	stageLayout,
} from "@/windows/overlay/components/media-stage";
import sampleUrl from "../assets/preview-sample.png";

export type PreviewAspect = "9:16" | "16:9" | "1:1";

const ASPECT_RATIO: Record<PreviewAspect, number> = {
	"9:16": 9 / 16,
	"16:9": 16 / 9,
	"1:1": 1,
};

// Approximate the overlay's edge inset as a % of the preview frame. Exact value depends on the
// monitor, but ~2% is visually close enough for the off-screen detection below.
const EDGE_INSET_PCT = 2;

// The preview frame simulates a 16:9 monitor. In fit-box, the media occupies a
// `mediaSize × mediaSize` vmin square. Converted to the preview frame, that's
// `mediaSize%` of the frame height on BOTH axes — which means the horizontal
// footprint in the preview is (mediaSize * 9/16)% of the frame width.
const PREVIEW_ASPECT_H_W_RATIO = 9 / 16;

/** Which part of the media sits on the anchor point: 0 = start edge, 0.5 = centre, 1 = end edge. */
function anchorOf(position: OverlayPosition) {
	return {
		x: position.endsWith("left") ? 0 : position.endsWith("right") ? 1 : 0.5,
		y: position.startsWith("top") ? 0 : position.startsWith("bottom") ? 1 : 0.5,
	};
}

function isFitBoxOffscreen(
	position: OverlayPosition,
	mediaSize: number,
	offsetX: number,
	offsetY: number,
) {
	const anchor = anchorOf(position);
	const w = mediaSize * PREVIEW_ASPECT_H_W_RATIO;
	const h = mediaSize;
	const x = EDGE_INSET_PCT + anchor.x * (100 - 2 * EDGE_INSET_PCT - w) + offsetX;
	const y = EDGE_INSET_PCT + anchor.y * (100 - 2 * EDGE_INSET_PCT - h) + offsetY;
	return x < 0 || y < 0 || x + w > 100 || y + h > 100;
}

interface PositionPreviewProps {
	settings: StageSettings & Pick<Settings, "positionOffsetY">;
	/** Height of the simulated monitor, to scale the settings expressed in pixels. */
	monitorHeight: number;
	author: string;
	caption: string;
	previewAspect: PreviewAspect;
	/** Changes to play the entrance again. */
	replay: number;
	/** Plays the exit, then calls `onLeft`. */
	leaving?: boolean;
	onLeft?: () => void;
	sampleSrc?: string;
	/** Natural width of the sample: a small media is never stretched. */
	sampleWidth?: number;
	video?: boolean;
	avatarUrl?: string;
	anonymous?: boolean;
}

/** Local sample of an overlay item, rendered by the overlay's own component. */
export function PositionPreview({
	settings,
	monitorHeight,
	author,
	caption,
	previewAspect,
	replay,
	leaving,
	onLeft,
	sampleSrc = sampleUrl,
	sampleWidth,
	video,
	avatarUrl = "",
	anonymous,
}: PositionPreviewProps) {
	const { t } = useTranslation();
	const reduced = useReducedMotion();
	const { position, mediaSize, positionOffsetX, positionOffsetY } = settings;
	const mediaHidden = settings.overlayLayout.media.hidden;
	const stage = useRef<HTMLDivElement>(null);
	const sample = useRef<HTMLDivElement>(null);
	const [sampleCut, setSampleCut] = useState(false);
	const [previous, setPrevious] = useState(settings);
	const [gliding, setGliding] = useState(false);
	if (previous !== settings) {
		const moved =
			previous.position !== position ||
			previous.mediaSize !== mediaSize ||
			previous.positionOffsetX !== positionOffsetX ||
			previous.positionOffsetY !== positionOffsetY;
		if (moved) setGliding(previous.position !== position);
		setPrevious(settings);
	}

	// The author and the caption extend the sample past the media box measured by isFitBoxOffscreen.
	useEffect(() => {
		if (!stage.current || !sample.current) return;
		const root = sample.current;
		// Moving a child with translate or scale leaves the stack's bounds unchanged.
		const clipped = new Set<Element>();
		const observer = new IntersectionObserver(
			(entries) => {
				for (const { target, intersectionRatio } of entries) {
					if (
						intersectionRatio < 0.995 &&
						root.contains(target) &&
						getComputedStyle(target).visibility !== "hidden"
					)
						clipped.add(target);
					else clipped.delete(target);
				}
				setSampleCut(clipped.size > 0);
			},
			{ root: stage.current, threshold: [0, 0.5, 0.9, 0.97, 0.99, 0.995, 1] },
		);
		function observeParts() {
			observer.disconnect();
			clipped.clear();
			observer.observe(root);
			for (const part of root.querySelectorAll("[data-overlay-part]")) {
				if (!mediaHidden || part.getAttribute("data-overlay-part") !== "media")
					observer.observe(part);
			}
		}
		observeParts();
		const mounted = new MutationObserver(observeParts);
		mounted.observe(root, { subtree: true, childList: true });
		return () => {
			mounted.disconnect();
			observer.disconnect();
		};
	}, [mediaHidden]);

	const anchor = anchorOf(position);
	const offscreen =
		isFitBoxOffscreen(position, mediaSize, positionOffsetX, positionOffsetY) || sampleCut;
	const glide = gliding && !reduced ? "transform 220ms var(--ease-in-out)" : "none";
	const ownAnchor: CSSProperties = {
		transform: `translate(${-anchor.x * 100}%, ${-anchor.y * 100}%)`,
		transition: glide,
	};

	const ratio = ASPECT_RATIO[previewAspect];
	const layout = stageLayout(
		settings,
		{ text: caption, anonymous },
		{ previewHeight: monitorHeight },
	);
	const mediaStyle: CSSProperties = {
		width: `min(${sampleWidth ? `${layout.px(sampleWidth * layout.scale)}, ` : ""}${layout.box}, ${layout.box} * ${ratio}, (${layout.maxHeight}) * ${ratio})`,
		aspectRatio: ratio,
		borderRadius: layout.px(settings.mediaRadius * layout.scale),
	};

	return (
		<div className="space-y-2">
			<div
				ref={stage}
				data-offscreen={offscreen || undefined}
				className={cn(
					"memo-preview-stage relative w-full aspect-video overflow-hidden",
					"border transition-colors",
					offscreen ? "border-destructive" : "border-border",
				)}
			>
				{/* Full-size layer carrying the offset translate. `translate(%,%)` resolves
				    to % of this layer's own size — which equals the preview frame, mirroring
				    the overlay's % of viewport semantics. */}
				<div
					className="absolute inset-0"
					style={{ transform: `translate(${positionOffsetX}%, ${positionOffsetY}%)` }}
				>
					<div
						className="absolute inset-0"
						style={{
							transform: `translate(${EDGE_INSET_PCT + anchor.x * (100 - 2 * EDGE_INSET_PCT)}%, ${EDGE_INSET_PCT + anchor.y * (100 - 2 * EDGE_INSET_PCT)}%)`,
							transition: glide,
						}}
					>
						<div
							aria-hidden="true"
							className={cn(
								"absolute top-0 left-0 border border-dashed rounded transition-colors",
								offscreen ? "border-destructive" : "border-white/35",
							)}
							style={{ height: `${mediaSize}%`, aspectRatio: "1 / 1", ...ownAnchor }}
						/>
						<div ref={sample} className="memo-preview-sample" style={ownAnchor}>
							<div
								className={leaving ? "overlay-exit" : undefined}
								style={
									{
										"--exit-duration": `${settings.exitMs}ms`,
										"--reduced-duration": `${DURATION.reduced}s`,
										"--popup-ease": `cubic-bezier(${EASE_OUT})`,
									} as CSSProperties
								}
								onAnimationEnd={(event) => {
									if (leaving && event.target === event.currentTarget) onLeft?.();
								}}
							>
								<MediaStage
									key={replay}
									animated={replay > 0}
									item={{
										author_username: author,
										author_id: "preview",
										author_avatar_url: avatarUrl,
										anonymous,
										text: caption,
									}}
									settings={settings}
									previewHeight={monitorHeight}
								>
									<div className="memo-preview-media" style={mediaStyle}>
										{video ? (
											<video src={sampleSrc} autoPlay loop muted playsInline draggable={false} />
										) : (
											<img src={sampleSrc} alt="" draggable={false} />
										)}
									</div>
								</MediaStage>
							</div>
						</div>
					</div>
				</div>

				{/* Off-screen badge — floats in the top-right corner of the preview */}
				<AnimatePresence>
					{offscreen && (
						<motion.div
							key="offscreen-badge"
							initial={{ opacity: 0, scale: reduced ? 1 : 0.92 }}
							animate={{
								opacity: 1,
								scale: 1,
								transition: { duration: reduced ? 0.12 : 0.16, ease: EASE_OUT },
							}}
							exit={{
								opacity: 0,
								scale: reduced ? 1 : 0.94,
								transition: { duration: 0.11, ease: EASE_OUT },
							}}
							className={cn(
								"absolute top-1.5 right-1.5 flex items-center gap-1",
								"bg-destructive text-destructive-foreground rounded px-1.5 py-0.5",
								"text-[10px] font-medium tracking-wide uppercase shadow-sm",
							)}
						>
							<AlertTriangle className="h-3 w-3" />
							{t("display.preview_offscreen_badge")}
						</motion.div>
					)}
				</AnimatePresence>
			</div>

			<Collapsible open={offscreen}>
				<p className="text-xs text-destructive flex items-center gap-1.5">
					<AlertTriangle className="h-3.5 w-3.5 shrink-0" />
					{t("display.preview_offscreen_hint")}
				</p>
			</Collapsible>
		</div>
	);
}
