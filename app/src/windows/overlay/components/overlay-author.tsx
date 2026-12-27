import { Avatar, AvatarFallback, AvatarImage } from "@memeover/ui/components/ui/avatar";
import type { CSSProperties } from "react";
import { nameInitial } from "@/shared/helpers";
import {
	buildBoxPartStyle,
	buildTextPartStyle,
	buildTextPartWidth,
	type OverlayLayout,
	type OverlayLayoutUnits,
} from "@/shared/overlay-layout";
import type { OverlayStyle } from "@/shared/overlay-style";
import type { MediaQueueItem } from "@/shared/types";

/** Avatar height in em of the author's base size. */
const AVATAR_EM = { badge: 1.6, lettering: 1.95 } as const;
const NAME_LINE_HEIGHT = 1.3;
const LETTERING_PADDING_EM = 0.24;
const BADGE_PADDING_EM = 0.5;
// Later letters rise together, so a long name never outlasts a short media.
const MAX_WAVE_STEPS = 16;

// Discord's default avatar palette — a familiar colour while the avatar loads (or if it fails).
const FALLBACK_COLORS = ["#5865F2", "#757E8A", "#3BA55C", "#FAA61A", "#ED4245", "#EB459F"] as const;

const graphemes = typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : undefined;
// One box per letter would reverse these names and unjoin their letters.
const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

/** Stable fallback colour per author, so the same friend always gets the same placeholder. */
export function fallbackAvatarColor(authorId: string): string {
	let hash = 0;
	for (let i = 0; i < authorId.length; i++) {
		hash = (hash * 31 + authorId.charCodeAt(i)) | 0;
	}
	return FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length];
}

export type AuthorItem = Pick<
	MediaQueueItem,
	"author_id" | "author_username" | "author_avatar_url" | "author_display_name"
>;

export function hasAuthor(style: OverlayStyle, item: { anonymous?: boolean }) {
	return !item.anonymous && (style.nameVisible || style.avatarVisible);
}

/** Rendered height, in em of the author's base size. */
export function authorHeight(style: OverlayStyle): number {
	const avatar = style.avatarVisible ? (AVATAR_EM[style.authorStyle] * style.avatarSize) / 100 : 0;
	const name = style.nameVisible ? style.nameSize / 100 : 0;
	return style.authorStyle === "badge"
		? Math.max(avatar, NAME_LINE_HEIGHT * name) + BADGE_PADDING_EM
		: Math.max(avatar, (NAME_LINE_HEIGHT + LETTERING_PADDING_EM) * name);
}

/** Plain `rgba()`: OBS can embed a Chromium without `color-mix()`. */
export function fadedColor(hex: string, opacity: number): string {
	const [r, g, b] = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
	return `rgba(${r}, ${g}, ${b}, ${opacity / 100})`;
}

export function outlineStyle(width: number, color: string): CSSProperties {
	return { "--outline": `${width / 100}em`, "--outline-color": color } as CSSProperties;
}

/** One part moved, scaled or faded alone would leave the shared pill behind: the name takes it. */
function isBadgeSplit(
	settings: OverlayStyle & { overlayLayout: OverlayLayout },
	group: { avatar: boolean; name: boolean },
) {
	const { avatar, name } = settings.overlayLayout;
	if (settings.authorStyle !== "badge") return false;
	if (settings.avatarVisible && settings.nameVisible && !(group.avatar && group.name)) return true;
	return (
		(group.avatar && group.name && (avatar.dx !== name.dx || avatar.dy !== name.dy)) ||
		(group.avatar && (avatar.scale !== 100 || avatar.opacity !== 100)) ||
		(group.name && (name.scale !== 100 || name.opacity !== 100))
	);
}

export function OverlayAuthor({
	item,
	settings,
	units,
	group,
	size,
	maxWidth,
	opacity,
	animated,
	style,
}: {
	item: AuthorItem;
	/** Sizes include the scale of each part. */
	settings: OverlayStyle & { overlayLayout: OverlayLayout };
	/** Parts shown here. The other one can be attached elsewhere on the media. */
	group: { avatar: boolean; name: boolean };
	units: OverlayLayoutUnits;
	size: string;
	maxWidth: string;
	opacity?: number;
	animated: boolean;
	style?: CSSProperties;
}) {
	const name = item.author_display_name ?? item.author_username;
	const { authorStyle, overlayLayout } = settings;
	const split = isBadgeSplit(settings, group);
	const pill =
		authorStyle === "badge" ? fadedColor(settings.badgeColor, settings.badgeOpacity) : undefined;
	const avatar = settings.avatarSize / 100;
	const wave =
		animated &&
		settings.nameWave &&
		graphemes &&
		!RIGHT_TO_LEFT.test(name) &&
		!window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	return (
		<div
			className={`overlay-author ${authorStyle === "badge" ? "overlay-author-badge" : "overlay-author-lettering"}`}
			data-split={split || undefined}
			data-enter={
				(animated && !wave && (settings.entrance === "surge" || settings.entrance === "bounce")) ||
				undefined
			}
			style={{
				fontSize: size,
				maxWidth:
					overlayLayout.name.width > 100
						? `calc((${maxWidth}) * ${overlayLayout.name.width / 100})`
						: maxWidth,
				opacity,
				backgroundColor: split ? undefined : pill,
				...style,
			}}
		>
			{group.avatar && (
				<Avatar
					className="overlay-avatar"
					data-overlay-part="avatar"
					style={
						{
							width: `${AVATAR_EM[authorStyle] * avatar}em`,
							height: `${AVATAR_EM[authorStyle] * avatar}em`,
							border: settings.ringWidth
								? `${(settings.ringWidth / 100) * avatar}em solid ${settings.ringColor}`
								: undefined,
							boxShadow: settings.haloSize
								? `0 0 ${(settings.haloSize / 100) * avatar}em ${settings.haloColor}`
								: undefined,
							borderRadius:
								overlayLayout.avatar.radius === undefined
									? undefined
									: `${overlayLayout.avatar.radius}%`,
							...buildBoxPartStyle(overlayLayout.avatar, units),
						} as CSSProperties
					}
				>
					<AvatarImage src={item.author_avatar_url} alt="" />
					<AvatarFallback
						className="font-bold text-white"
						style={{
							backgroundColor: fallbackAvatarColor(item.author_id),
							fontSize: `${0.8 * avatar}em`,
						}}
					>
						{nameInitial(name)}
					</AvatarFallback>
				</Avatar>
			)}
			{group.name && (
				<span
					className="overlay-author-name overlay-outline"
					data-overlay-part="name"
					style={
						{
							fontSize: `${settings.nameSize / 100}em`,
							color: settings.nameColor,
							textTransform: settings.nameUppercase ? "uppercase" : undefined,
							backgroundColor: split ? pill : undefined,
							...outlineStyle(settings.nameOutline, settings.nameOutlineColor),
							...buildTextPartWidth(overlayLayout.name, maxWidth),
							...buildTextPartStyle(overlayLayout.name, units),
							"--wave-duration": `${settings.waveMs}ms`,
							"--wave-height": `${settings.waveHeight / 100}em`,
						} as CSSProperties
					}
				>
					{wave
						? Array.from(graphemes.segment(name), ({ segment, index }, order) => (
								<span
									key={index}
									style={{
										animationDelay: `${Math.min(order, MAX_WAVE_STEPS) * settings.waveDelay}ms`,
									}}
								>
									{segment}
								</span>
							))
						: name}
				</span>
			)}
		</div>
	);
}
