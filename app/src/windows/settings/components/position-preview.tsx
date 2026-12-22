import { Avatar, AvatarFallback, AvatarImage } from "@memeover/ui/components/ui/avatar";
import { EASE_OUT } from "@memeover/ui/lib/motion";
import { cn } from "@memeover/ui/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Collapsible } from "@/components/motion/collapsible";
import {
	type BaseTranslate,
	buildBoxPartStyle,
	buildTextPartStyle,
	defaultOverlayLayout,
	type OverlayLayout,
	previewLayoutUnits,
} from "@/shared/overlay-layout";
import type { OverlayPosition, Settings } from "@/shared/types";
import { fallbackAvatarColor, isAuthorDetached } from "@/windows/overlay/components/author-badge";
import { SurpriseMedia, surpriseLayout } from "@/windows/overlay/components/surprise-media";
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

// Below this, author and captions stop being readable in the small frame.
const MIN_TEXT = "7px";
const BADGE_FONT_SIZE = `max(${MIN_TEXT}, 1.5cqh)`;
const CAPTION_LINE_HEIGHT = 1.375;
const PREVIEW_CAPTION_SHADOW = "-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000";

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

function withOpacity(color: string, opacity: number) {
	return `color-mix(in srgb, ${color} ${opacity}%, transparent)`;
}

type PreviewSettings = Pick<
	Settings,
	| "position"
	| "mediaSize"
	| "surpriseOverlay"
	| "positionOffsetX"
	| "positionOffsetY"
	| "mediaOpacity"
	| "textPosition"
	| "textSize"
	| "textColor"
	| "bgEnabled"
	| "bgColor"
	| "bgOpacity"
	| "bgPadding"
	| "bgBorderColor"
	| "bgBorderOpacity"
	| "bgBorderWidth"
	| "bgBorderRadius"
> & {
	overlayLayout?: OverlayLayout;
};

interface PositionPreviewProps {
	settings: PreviewSettings;
	/** Height of the simulated monitor, to scale the settings expressed in pixels. */
	monitorHeight: number;
	author: string;
	caption: string;
	previewAspect: PreviewAspect;
	replay: number;
	sampleSrc?: string;
	sampleWidth?: number;
	video?: boolean;
	avatarUrl?: string;
	anonymous?: boolean;
}

/**
 * Local sample of an overlay item. It mirrors `MediaDisplay` with container units, because the
 * overlay's own viewport units would resolve against the settings window.
 */
export function PositionPreview({
	settings,
	monitorHeight,
	author,
	caption,
	previewAspect,
	replay,
	sampleSrc,
	sampleWidth,
	video,
	avatarUrl,
	anonymous,
}: PositionPreviewProps) {
	const { t } = useTranslation();
	const reduced = useReducedMotion();
	const { position, mediaSize, positionOffsetX, positionOffsetY, textPosition } = settings;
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
				for (const entry of entries) {
					if (
						entry.intersectionRatio < 0.995 &&
						root.contains(entry.target) &&
						getComputedStyle(entry.target).visibility !== "hidden"
					)
						clipped.add(entry.target);
					else clipped.delete(entry.target);
				}
				setSampleCut(clipped.size > 0);
			},
			{ root: stage.current, threshold: [0, 0.995, 1] },
		);
		function observeParts() {
			observer.disconnect();
			clipped.clear();
			observer.observe(root);
			for (const part of root.querySelectorAll("[data-overlay-part]")) {
				if (
					!settings.overlayLayout?.media.hidden ||
					part.getAttribute("data-overlay-part") !== "media"
				)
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
	}, [settings.overlayLayout?.media.hidden]);

	const anchor = anchorOf(position);
	const offscreen =
		isFitBoxOffscreen(position, mediaSize, positionOffsetX, positionOffsetY) || sampleCut;
	const glide = gliding && !reduced ? "transform 220ms var(--ease-in-out)" : "none";
	const ownAnchor: CSSProperties = {
		transform: `translate(${-anchor.x * 100}%, ${-anchor.y * 100}%)`,
		transition: glide,
	};

	const layout = settings.overlayLayout ?? defaultOverlayLayout;
	const units = previewLayoutUnits(monitorHeight);
	const mediaSrc = sampleSrc || sampleUrl;
	const showClassicAvatar = !anonymous && !layout.avatar.hidden;
	const showClassicName = !anonymous && !layout.name.hidden;
	const showClassicAuthor = !settings.surpriseOverlay && (showClassicAvatar || showClassicName);
	const classicAuthorDetached = isAuthorDetached(
		layout.avatar,
		layout.name,
		showClassicAvatar,
		showClassicName,
	);
	const px = (value: number) => `${value} * 100cqh / ${monitorHeight}`;
	const overlaid = textPosition.startsWith("overlay-");
	const fontSize = `max(${MIN_TEXT}, ${px(settings.textSize)})`;
	const frame = settings.bgEnabled ? 2 * (settings.bgPadding + settings.bgBorderWidth) : 0;
	const badgeRoom = showClassicAuthor ? `2.1 * ${BADGE_FONT_SIZE}` : "0px";
	const captionRoom =
		overlaid || layout.caption.hidden || !caption
			? "0px"
			: `2 * ${CAPTION_LINE_HEIGHT} * ${fontSize}`;
	const classicRoom = `100cqh - ${2 * EDGE_INSET_PCT}cqh - ${badgeRoom} - ${captionRoom} - ${px(frame)} - ${px(16)}`;
	const ratio = ASPECT_RATIO[previewAspect];
	const room = settings.surpriseOverlay
		? surpriseLayout(settings, { text: caption, anonymous }, monitorHeight).maxHeight
		: classicRoom;
	const baseMediaWidth = `min(${sampleWidth ? `${px(sampleWidth)}, ` : ""}${mediaSize}cqh, ${mediaSize * ratio}cqh, (${room}) * ${ratio})`;
	const previewMediaWidth =
		layout.media.width === 100
			? baseMediaWidth
			: `calc((${baseMediaWidth}) * ${layout.media.width / 100})`;
	const mediaStyle: CSSProperties = {
		width: previewMediaWidth,
		aspectRatio: ratio,
	};
	const classicMediaStyle = buildBoxPartStyle(layout.media, units, {
		outlineRadius: "1cqh",
		hideWithVisibility: true,
	});
	const authorBaseMaxWidth = `max(${mediaSize}cqh, 8em)`;
	const authorContainerMaxWidth =
		layout.name.width > 100
			? `calc(${authorBaseMaxWidth} * ${layout.name.width / 100})`
			: authorBaseMaxWidth;
	const classicAvatarStyle: CSSProperties = {
		...(layout.avatar.width !== 100
			? {
					width: `${(1.6 * layout.avatar.width) / 100}em`,
					height: `${(1.6 * layout.avatar.width) / 100}em`,
				}
			: {}),
		...buildBoxPartStyle(layout.avatar, units, { outlineRadius: "9999px" }),
	};
	const classicNameStyle: CSSProperties = {
		...(layout.name.width !== 100 || layout.name.align !== "inherit"
			? {
					maxWidth: `calc(${authorBaseMaxWidth} * ${layout.name.width / 100})`,
					...(layout.name.align !== "inherit"
						? { width: `calc(${authorBaseMaxWidth} * ${layout.name.width / 100})` }
						: {}),
				}
			: {}),
		...buildTextPartStyle(layout.name, units),
	};
	const captionBaseTranslate: BaseTranslate | undefined = overlaid
		? layout.caption.width !== 100
			? {
					x: "-50%",
					y: textPosition === "overlay-middle" ? "-50%" : undefined,
					force: true,
				}
			: textPosition === "overlay-middle"
				? { y: "-50%" }
				: undefined
		: undefined;
	const captionWidthStyle: CSSProperties = overlaid
		? layout.caption.width !== 100
			? {
					left: "50%",
					right: "auto",
					width: `${(92 * layout.caption.width) / 100}%`,
				}
			: {}
		: layout.caption.width !== 100
			? {
					maxWidth: `calc(${mediaSize}cqh * ${layout.caption.width / 100})`,
					width: `calc(${mediaSize}cqh * ${layout.caption.width / 100})`,
				}
			: layout.caption.align !== "inherit"
				? { width: `${mediaSize}cqh` }
				: { maxWidth: `${mediaSize}cqh` };

	const captionNode =
		!layout.caption.hidden && caption ? (
			<p
				data-overlay-part="caption"
				className={cn(
					"memo-preview-caption",
					overlaid ? "line-clamp-3 font-black uppercase" : "line-clamp-2 font-semibold",
				)}
				data-caption={textPosition}
				style={{
					color: settings.textColor,
					fontSize,
					...captionWidthStyle,
					...buildTextPartStyle(layout.caption, units, {
						baseTranslate: captionBaseTranslate,
						defaultTextShadow: PREVIEW_CAPTION_SHADOW,
					}),
				}}
			>
				{caption}
			</p>
		) : null;

	const renderPreviewMedia = (style?: CSSProperties) =>
		video ? (
			<video src={mediaSrc} autoPlay loop muted playsInline draggable={false} style={style} />
		) : (
			<img src={mediaSrc} alt="" draggable={false} style={style} />
		);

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
							{showClassicAuthor && (
								<span
									className="memo-preview-author"
									data-detached={classicAuthorDetached || undefined}
									data-parts={
										showClassicAvatar && showClassicName
											? undefined
											: showClassicAvatar
												? "avatar"
												: "name"
									}
									style={{ fontSize: BADGE_FONT_SIZE, maxWidth: authorContainerMaxWidth }}
								>
									{showClassicAvatar && (
										<span
											data-overlay-part="avatar"
											className="memo-preview-avatar"
											style={
												Object.keys(classicAvatarStyle).length > 0 ? classicAvatarStyle : undefined
											}
										>
											<Avatar className="size-full ring-1 ring-white/15">
												<AvatarImage src={avatarUrl ?? ""} alt="" />
												<AvatarFallback
													className="font-bold text-[0.7em] text-white"
													style={{ backgroundColor: fallbackAvatarColor("preview") }}
												>
													{author.charAt(0).toUpperCase()}
												</AvatarFallback>
											</Avatar>
										</span>
									)}
									{showClassicName && (
										<span
											data-overlay-part="name"
											className="memo-preview-name"
											style={
												Object.keys(classicNameStyle).length > 0 ? classicNameStyle : undefined
											}
										>
											{author}
										</span>
									)}
								</span>
							)}
							<div
								className="memo-preview-content"
								style={
									settings.bgEnabled
										? {
												backgroundColor: withOpacity(settings.bgColor, settings.bgOpacity),
												border: `calc(${px(settings.bgBorderWidth)}) solid ${withOpacity(settings.bgBorderColor, settings.bgBorderOpacity)}`,
												borderRadius: `calc(${px(settings.bgBorderRadius)})`,
												padding: `calc(${px(settings.bgPadding)})`,
											}
										: undefined
								}
							>
								{settings.surpriseOverlay ? (
									<SurpriseMedia
										key={replay}
										replay={replay > 0}
										item={{
											author_username: author,
											author_id: "preview",
											author_avatar_url: avatarUrl ?? "",
											anonymous,
											text: caption,
										}}
										settings={settings}
										previewHeight={monitorHeight}
									>
										<div className="memo-preview-media" style={mediaStyle}>
											{renderPreviewMedia()}
										</div>
									</SurpriseMedia>
								) : (
									<>
										{textPosition === "above" && captionNode}
										<div className="relative inline-block">
											<div
												data-overlay-part="media"
												className="memo-preview-media"
												style={{ ...mediaStyle, ...classicMediaStyle }}
											>
												{renderPreviewMedia({ opacity: settings.mediaOpacity / 100 })}
											</div>
											{overlaid && captionNode}
										</div>
										{textPosition === "below" && captionNode}
									</>
								)}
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
