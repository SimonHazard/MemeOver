import type { CSSProperties, ReactNode } from "react";
import {
	buildBoxPartStyle,
	buildGroupOffset,
	buildTextPartStyle,
	buildTextPartWidth,
	OVERLAY_LIVE_UNITS,
	type OverlayLayout,
	type PartAtX,
	type PartAtY,
	previewLayoutUnits,
	withoutOffsets,
} from "@/shared/overlay-layout";
import type { OverlayStyle } from "@/shared/overlay-style";
import type { MediaQueueItem, Settings } from "@/shared/types";
import {
	type AuthorItem,
	authorHeight,
	fadedColor,
	hasAuthor,
	OverlayAuthor,
	outlineStyle,
} from "./overlay-author";
import { InlineText } from "./text-bubble";

// Lettering size in vmin, reduced along with small medias.
const LETTERING_SIZE = 4.4;
// Part of the lettering above the media. The rest covers its top edge.
const LETTERING_OUTSIDE = 0.7;
// In rem, like the screen margin: the browser source scales the root font size.
const STACK_GAP_REM = 0.5;
// Part of the first caption line that stays over the bottom edge of the media.
const EDGE_OVERLAP_EM = 1.2;
// On the side of the screen, a caption wraps to the width of the media, but never below this one.
const MIN_CAPTION_EM = 9;
const BESIDE_CAPTION_EM = 12;

type StageItem = AuthorItem & Pick<MediaQueueItem, "anonymous" | "text">;
export type StageSettings = OverlayStyle &
	Pick<
		Settings,
		| "overlayLayout"
		| "mediaSize"
		| "mediaOpacity"
		| "textSize"
		| "textPosition"
		| "textColor"
		| "position"
		| "positionOffsetX"
		| "bgEnabled"
		| "bgColor"
		| "bgOpacity"
		| "bgPadding"
		| "bgBorderColor"
		| "bgBorderOpacity"
		| "bgBorderWidth"
		| "bgBorderRadius"
	>;

type Edge = "left" | "center" | "right";
const edgeOf = (position: Settings["position"]): Edge =>
	position.endsWith("left") ? "left" : position.endsWith("right") ? "right" : "center";

const beside = (atX: PartAtX) => atX === "before" || atX === "after";

/**
 * The scale of a part multiplies its size setting. Resizing it for real, instead of stretching the
 * result, keeps it attached to the media and lets its text wrap.
 */
export function withPartScales<
	T extends { overlayLayout: OverlayLayout; textSize: number } & Pick<
		OverlayStyle,
		"nameSize" | "avatarSize"
	>,
>(settings: T): T {
	const { avatar, name, caption } = settings.overlayLayout;
	return {
		...settings,
		avatarSize: (settings.avatarSize * avatar.scale) / 100,
		nameSize: (settings.nameSize * name.scale) / 100,
		textSize: (settings.textSize * caption.scale) / 100,
	};
}

export interface AuthorGroup {
	avatar: boolean;
	name: boolean;
	atX: PartAtX;
	atY: PartAtY;
}

/** The avatar and the name stay in one row until they are attached to different places. */
export function authorGroups(settings: StageSettings, item: { anonymous?: boolean }) {
	if (!hasAuthor(settings, item)) return [];
	const { avatar, name } = settings.overlayLayout;
	const { avatarVisible, nameVisible } = settings;
	const at = ({ atX, atY }: typeof avatar) => ({ atX, atY });
	const groups: AuthorGroup[] = [];
	if (avatarVisible && nameVisible && avatar.atX === name.atX && avatar.atY === name.atY)
		groups.push({ avatar: true, name: true, ...at(avatar) });
	else {
		if (avatarVisible) groups.push({ avatar: true, name: false, ...at(avatar) });
		if (nameVisible) groups.push({ avatar: false, name: true, ...at(name) });
	}
	return groups;
}

const tallest = (settings: OverlayStyle, groups: AuthorGroup[]) =>
	Math.max(
		0,
		...groups.map(({ avatar, name }) =>
			authorHeight({ ...settings, avatarVisible: avatar, nameVisible: name }),
		),
	);

/**
 * CSS lengths of an overlay item. `previewHeight` is the height of the monitor simulated by the
 * settings preview, where viewport units would resolve against the settings window.
 */
export function stageLayout(
	unscaled: StageSettings,
	item: Pick<StageItem, "anonymous" | "text">,
	{ previewHeight, maxSize = 100 }: { previewHeight?: number; maxSize?: number } = {},
) {
	const settings = withPartScales(unscaled);
	const { textSize, textPosition, bgEnabled, bgPadding, bgBorderWidth, overlayLayout } = settings;
	const preview = !!previewHeight;
	const scale = overlayLayout.media.scale / 100;
	const usualBox = Math.min(settings.mediaSize, maxSize);
	const box = usualBox * scale;
	const unit = preview ? "cqh" : "vmin";
	const px = (value: number) => (preview ? `${(value * 100) / previewHeight}cqh` : `${value}px`);
	const [width, height] = preview ? ["96cqw", "96cqh"] : ["(100vw - 4rem)", "(100vh - 4rem)"];
	const badge = settings.authorStyle === "badge";
	const authorSize = badge
		? // Legible from 1080p to 4K.
			preview
			? "1.5cqh"
			: "clamp(12px, 1.5vmin, 22px)"
		: `${Math.min(LETTERING_SIZE, usualBox / 7)}${unit}`;
	const groups = authorGroups(settings, item);
	const authorRoom = tallest(
		settings,
		groups.filter(({ atX, atY }) => !atY && !beside(atX)),
	);
	const belowRoom = tallest(
		settings,
		groups.filter(({ atX, atY }) => atY === "below" && !beside(atX)),
	);
	const captionSize = px(textSize);
	const captioned =
		!!item.text && settings.captionVisible && !beside(settings.overlayLayout.caption.atX);
	const stacked = captioned && (textPosition === "above" || textPosition === "below");
	// A narrower or larger text needs more lines for the same words.
	const narrow = edgeOf(settings.position) !== "center" && !bgEnabled;
	const captionLines = narrow || overlayLayout.caption.scale > 100 ? 3 : 2;
	const captionRoom = Math.round((1.3 * captionLines + 0.2) * 10) / 10;
	const hanging = Math.round((captionRoom - EDGE_OVERLAP_EM) * 10) / 10;
	const frame = bgEnabled ? 2 * (bgPadding + bgBorderWidth) : 0;
	const gap = preview ? px(STACK_GAP_REM * 16) : `${STACK_GAP_REM}rem`;
	const gaps = (badge && authorRoom ? 1 : 0) + (stacked ? 1 : 0) + (belowRoom ? 1 : 0);
	/** Room for the lettering above the media. */
	const top = badge ? "0px" : `calc(${LETTERING_OUTSIDE * authorRoom} * ${authorSize})`;
	const reserved = [
		px(frame),
		`${gaps} * ${gap}`,
		badge ? `${authorRoom} * ${authorSize}` : top,
		stacked
			? `${captionRoom} * ${captionSize}`
			: captioned && textPosition === "overlay-edge"
				? `${hanging} * ${captionSize}`
				: "0px",
		...(belowRoom ? [`${belowRoom} * ${authorSize}`] : []),
	];
	return {
		box: `${box}${unit}`,
		/** Of a media smaller than its box, which keeps its natural size. */
		scale,
		/** Captions keep the full width around a small sticker. */
		captionBox: `${settings.mediaSize * scale}${unit}`,
		captionLines,
		gap,
		px,
		authorSize,
		authorRoom,
		captionSize,
		top,
		availableWidth: `(${width} - ${px(frame)})`,
		/** The popup is centred: a taller stack would be cropped at both edges, author first. */
		maxHeight: `min(${box}${unit}, ${height} - ${reserved.join(" - ")})`,
	};
}

/**
 * What does not fit the width of the media overflows away from the side of the screen: the media
 * has to stay on it. Otherwise, margins place the part, and vanish when it does not fit.
 */
const OVERFLOW = { left: "flex-start", center: "center", right: "flex-end" } as const;
const VERTICAL = { top: "flex-start", middle: "center", bottom: "flex-end" } as const;

function alongMedia(atX: PartAtX, usual: "left" | "center"): CSSProperties {
	const place = atX || usual;
	return {
		marginLeft: place === "center" || place === "right" ? "auto" : undefined,
		marginRight: place === "center" || place === "left" ? "auto" : undefined,
	};
}

/** Covers the media, or the strip beside it. */
function onMedia(atX: PartAtX, vertical: keyof typeof VERTICAL, gap: string): CSSProperties {
	return {
		position: "absolute",
		top: 0,
		bottom: 0,
		alignItems: VERTICAL[vertical],
		...(atX === "before"
			? { right: "100%", width: "max-content", paddingRight: gap }
			: atX === "after"
				? { left: "100%", width: "max-content", paddingLeft: gap }
				: { left: 0, width: "100%" }),
	};
}

const CAPTION_VERTICAL = {
	above: "top",
	"overlay-top": "top",
	"overlay-middle": "middle",
	"overlay-bottom": "bottom",
	"overlay-edge": "bottom",
	below: "bottom",
} as const satisfies Record<Settings["textPosition"], keyof typeof VERTICAL>;

function backgroundStyle(
	settings: StageSettings,
	{ px }: ReturnType<typeof stageLayout>,
	preview: boolean,
): CSSProperties {
	if (!settings.bgEnabled) return {};
	return {
		backgroundColor: fadedColor(settings.bgColor, settings.bgOpacity),
		border: `${px(settings.bgBorderWidth)} solid ${fadedColor(settings.bgBorderColor, settings.bgBorderOpacity)}`,
		borderRadius: px(settings.bgBorderRadius),
		padding: px(settings.bgPadding),
		maxWidth: preview ? "95cqw" : "95vw",
		maxHeight: preview ? "95cqh" : "95vh",
	};
}

/**
 * Author, background and caption around a media, a sound or a message. The settings preview renders
 * this same component, so it shows what the overlay will.
 */
export function MediaStage({
	item,
	settings,
	sized = true,
	ready = true,
	animated = true,
	maxSize,
	previewHeight,
	plain = false,
	children,
}: {
	item: StageItem;
	settings: StageSettings;
	/** The media has its final size, so the author and caption can be placed around it. */
	sized?: boolean;
	/** The first frame can be drawn. */
	ready?: boolean;
	animated?: boolean;
	/** Cap on the media size, in vmin. */
	maxSize?: number;
	previewHeight?: number;
	/** Messages and sounds: the author sits above and the content holds its own text. */
	plain?: boolean;
	children: ReactNode;
}) {
	const { textPosition, position, entrance, entranceMs, entranceScale } = settings;
	const units = previewHeight ? previewLayoutUnits(previewHeight) : OVERLAY_LIVE_UNITS;
	const overlayLayout = plain ? withoutOffsets(settings.overlayLayout) : settings.overlayLayout;
	const layout = stageLayout(settings, item, { previewHeight, maxSize });
	const scaled = withPartScales({ ...settings, overlayLayout });
	const edge = edgeOf(position);
	const lettering = !plain && settings.authorStyle === "lettering";
	// The lettering moves with the media. A centred one loses that room on both sides.
	const shift = `${Math.abs(settings.positionOffsetX) * (edge === "center" ? 2 : 1)}${previewHeight ? "cqw" : "vw"}`;
	const room = `${layout.availableWidth} - ${shift}`;
	const opacity = settings.mediaOpacity / 100;

	const groups = sized ? authorGroups(scaled, item) : [];
	const author = (group: AuthorGroup, faded = false) => (
		<OverlayAuthor
			key={group.avatar ? "avatar" : "name"}
			item={item}
			settings={scaled}
			group={group}
			units={units}
			size={layout.authorSize}
			animated={animated}
			// Inside the stage, it already fades with it.
			opacity={faded ? opacity : undefined}
			maxWidth={
				lettering || group.atY
					? `calc(${room})`
					: `min(max(${layout.box}, ${layout.captionBox}, 10em), ${room})`
			}
			style={alongMedia(group.atX, lettering ? "left" : "center")}
		/>
	);
	const usual = groups.filter(({ atX, atY }) => !atY && !beside(atX));
	const below = groups.filter(({ atX, atY }) => atY === "below" && !beside(atX));
	const attached = groups.filter((group) => !usual.includes(group) && !below.includes(group));

	const captioned = !plain && settings.captionVisible && !!item.text;
	const { caption: captionPart } = overlayLayout;
	const captionBeside = beside(captionPart.atX);
	const overlaid =
		!captionBeside && textPosition.startsWith("overlay-") && textPosition !== "overlay-edge";
	// Under a badge, captions laid over a media stay within it, whatever side of the screen it is on.
	const inside = overlaid && !lettering;
	// Around a media on the side of the screen, or in a background, the caption makes the room it
	// needs. In the middle of the screen it can simply be wider than the media.
	const grows = !inside && (settings.bgEnabled || edge !== "center");
	const captionWidth = captionBeside
		? `min(${layout.captionBox}, ${BESIDE_CAPTION_EM}em)`
		: inside
			? "92%"
			: grows
				? "100%"
				: `min(${layout.captionBox}, ${room})`;
	const captionStyle: CSSProperties = captionBeside
		? onMedia(captionPart.atX, CAPTION_VERTICAL[textPosition], layout.gap)
		: {
				// Percentages do not count when the media sets the width of the stage.
				width: grows ? "max-content" : 0,
				minWidth: "100%",
				maxWidth: !grows
					? undefined
					: settings.bgEnabled
						? `min(${layout.captionBox}, ${room})`
						: `min(${layout.captionBox}, ${room}, ${MIN_CAPTION_EM}em)`,
				alignSelf: overlaid ? VERTICAL[CAPTION_VERTICAL[textPosition]] : undefined,
				marginTop:
					textPosition === "overlay-edge"
						? `-${EDGE_OVERLAP_EM}em`
						: textPosition === "below"
							? layout.gap
							: undefined,
				marginBottom: textPosition === "above" ? layout.gap : undefined,
			};
	const textAlign = {
		before: "right",
		left: "left",
		center: "center",
		right: "right",
		after: "left",
	};
	const caption = captioned && (
		<div
			key="caption"
			className="overlay-slot"
			data-over-media={overlaid || undefined}
			style={{
				justifyContent: OVERFLOW[edge],
				fontSize: layout.captionSize,
				...captionStyle,
			}}
		>
			<p
				data-overlay-part="caption"
				className="overlay-caption overlay-outline"
				data-caption={textPosition}
				data-inside={inside || undefined}
				style={{
					color: settings.textColor,
					textTransform: settings.captionUppercase ? "uppercase" : undefined,
					textAlign: textAlign[captionPart.atX || "center"] as CSSProperties["textAlign"],
					WebkitLineClamp: inside ? undefined : layout.captionLines,
					maxWidth: captionWidth,
					...alongMedia(captionPart.atX, "center"),
					...outlineStyle(settings.captionOutline, settings.captionOutlineColor),
					...buildTextPartWidth(captionPart, captionWidth),
					...buildTextPartStyle(captionPart, units),
				}}
			>
				<InlineText text={item.text ?? ""} />
			</p>
		</div>
	);
	const captionOnMedia = overlaid || captionBeside;
	// Surge grows the media alone, between an author and a caption already in place.
	const surges = entrance === "surge" && !plain;
	const slot = { justifyContent: OVERFLOW[edge], fontSize: layout.authorSize };
	return (
		<div
			className="overlay-stack"
			data-enter={(animated && sized && !surges && entrance) || undefined}
			style={
				{
					gap: layout.gap,
					visibility: sized ? "visible" : "hidden",
					"--enter-duration": `${entranceMs}ms`,
					"--enter-scale": entranceScale / 100,
					...buildGroupOffset(overlayLayout.media, units),
				} as CSSProperties
			}
		>
			{!lettering && usual.length > 0 && (
				<div className="overlay-badges">
					{usual.map((group) => (
						<div key={group.avatar ? "avatar" : "name"} className="overlay-slot" style={slot}>
							{author(group, true)}
						</div>
					))}
				</div>
			)}
			<div
				className="overlay-background"
				style={backgroundStyle(settings, layout, !!previewHeight)}
			>
				{/* On the whole group: the lettering must not stay opaque over a faded media. */}
				<div key="stage" className="overlay-stage" style={{ opacity }}>
					{textPosition === "above" && !captionOnMedia && caption}
					<div
						key="frame"
						className="overlay-frame"
						style={{ marginTop: lettering ? layout.top : undefined }}
					>
						{lettering &&
							usual.map((group) => (
								<div
									key={group.avatar ? "avatar" : "name"}
									className="overlay-slot"
									style={{
										...slot,
										position: "absolute",
										left: 0,
										width: "100%",
										bottom: "100%",
										height: `${layout.authorRoom}em`,
										marginBottom: `${(LETTERING_OUTSIDE - 1) * layout.authorRoom}em`,
										alignItems: "center",
									}}
								>
									{author(group)}
								</div>
							))}
						{attached.map((group) => (
							<div
								key={group.avatar ? "avatar" : "name"}
								className="overlay-slot"
								style={{
									...slot,
									...onMedia(
										group.atX,
										group.atY === "below" ? "bottom" : group.atY || "top",
										layout.gap,
									),
									paddingTop: "0.3em",
									paddingBottom: "0.3em",
								}}
							>
								{author(group)}
							</div>
						))}
						{/* Keyed: the player stays mounted when the author and caption move around it.
						    It waits for the first drawable frame so loading never consumes the entrance. */}
						<div
							key="media"
							className="overlay-media"
							data-overlay-part="media"
							data-enter={animated && ready && surges ? "surge" : undefined}
							style={{
								...buildBoxPartStyle(
									overlayLayout.media,
									units,
									layout.px(settings.mediaRadius * layout.scale),
								),
								// Still mounted: loading, the display time and the sound depend on the player.
								visibility: overlayLayout.media.hidden ? "hidden" : undefined,
							}}
						>
							{children}
						</div>
						{captionOnMedia && caption}
					</div>
					{!captionOnMedia && textPosition !== "above" && caption}
					{below.length > 0 && (
						<div className="overlay-badges" style={{ marginTop: layout.gap, minWidth: "100%" }}>
							{below.map((group) => (
								<div
									key={group.avatar ? "avatar" : "name"}
									className="overlay-slot"
									style={{ ...slot, width: settings.bgEnabled ? undefined : 0 }}
								>
									{author(group)}
								</div>
							))}
						</div>
					)}
				</div>
			</div>
		</div>
	);
}
