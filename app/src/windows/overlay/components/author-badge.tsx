import { Avatar, AvatarFallback, AvatarImage } from "@memeover/ui/components/ui/avatar";
import { DURATION } from "@memeover/ui/lib/motion";

import type { CSSProperties } from "react";
import {
	buildBoxPartStyle,
	buildTextPartStyle,
	defaultPartStyle,
	OVERLAY_LIVE_UNITS,
	type OverlayLayoutUnits,
	type PartStyle,
} from "@/shared/overlay-layout";
import { BADGE_ENTER_DELAY_S } from "./overlay-motion";

// Lands just after the media pop has started: the media reads first, then who sent it.

// Sized in em from a viewport-relative base so the badge stays legible from 1080p to 4K.
export const AUTHOR_BADGE_FONT_SIZE = "clamp(12px, 1.5vmin, 22px)";
/** Rendered badge height: 1.6em avatar + 2 × 0.25em vertical padding. */
export const AUTHOR_BADGE_HEIGHT = `calc(2.1 * ${AUTHOR_BADGE_FONT_SIZE})`;

// Discord's default avatar palette — a familiar colour while the avatar loads (or if it fails).
const FALLBACK_COLORS = ["#5865F2", "#757E8A", "#3BA55C", "#FAA61A", "#ED4245", "#EB459F"] as const;

/** Stable fallback colour per author, so the same friend always gets the same placeholder. */
export function fallbackAvatarColor(authorId: string): string {
	let hash = 0;
	for (let i = 0; i < authorId.length; i++) {
		hash = (hash * 31 + authorId.charCodeAt(i)) | 0;
	}
	return FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length];
}

/**
 * True when moving, scaling or fading either classic author part would leave the shared dark pill
 * behind as an orphan backdrop. Detached parts drop the shared pill and let the name carry its own.
 */
export function isAuthorDetached(
	avatarPart: PartStyle,
	namePart: PartStyle,
	showAvatar: boolean,
	showName: boolean,
): boolean {
	return (
		(showAvatar &&
			(avatarPart.x !== 0 ||
				avatarPart.y !== 0 ||
				avatarPart.scale !== 100 ||
				avatarPart.opacity !== 100)) ||
		(showName &&
			(namePart.x !== 0 || namePart.y !== 0 || namePart.scale !== 100 || namePart.opacity !== 100))
	);
}

interface AuthorBadgeProps {
	authorId: string;
	username: string;
	displayName?: string;
	avatarUrl: string;
	/** Caps the badge to the media box so long names truncate instead of overflowing. */
	maxWidth: string;
	avatarPart?: PartStyle;
	namePart?: PartStyle;
	units?: OverlayLayoutUnits;
}

export function AuthorBadge({
	authorId,
	username,
	displayName,
	avatarUrl,
	maxWidth,
	avatarPart = defaultPartStyle,
	namePart = defaultPartStyle,
	units = OVERLAY_LIVE_UNITS,
}: AuthorBadgeProps) {
	const name = displayName ?? username;
	const showAvatar = !avatarPart.hidden;
	const showName = !namePart.hidden;
	if (!showAvatar && !showName) return null;

	const detached = isAuthorDetached(avatarPart, namePart, showAvatar, showName);
	const effectiveMaxWidth =
		namePart.width > 100 ? `calc((${maxWidth}) * ${namePart.width / 100})` : maxWidth;
	const avatarStyle = buildBoxPartStyle(avatarPart, units, { outlineRadius: "9999px" });
	const avatarSizeStyle: CSSProperties | undefined =
		avatarPart.width !== 100
			? {
					width: `${(1.6 * avatarPart.width) / 100}em`,
					height: `${(1.6 * avatarPart.width) / 100}em`,
				}
			: undefined;
	const nameWidthStyle: CSSProperties =
		namePart.width !== 100
			? {
					maxWidth: `calc((${maxWidth}) * ${namePart.width / 100})`,
					...(namePart.align !== "inherit"
						? { width: `calc((${maxWidth}) * ${namePart.width / 100})` }
						: {}),
				}
			: {};
	const nameStyle: CSSProperties = {
		...nameWidthStyle,
		...buildTextPartStyle(namePart, units),
	};

	const wrapperAppearance = detached
		? `gap-[0.25em] bg-transparent ${showAvatar ? "p-[0.25em]" : "p-0"}`
		: `gap-[0.45em] rounded-full bg-black/65 ${
				showAvatar && showName
					? "py-[0.25em] pr-[0.85em] pl-[0.25em]"
					: showAvatar
						? "p-[0.25em]"
						: "py-[0.25em] px-[0.85em]"
			}`;
	const nameAppearance = detached
		? "rounded-full bg-black/65 px-[0.75em] py-[0.175em]"
		: namePart.outline > 0 || namePart.shadow > 0
			? "px-[0.15em]"
			: "";

	return (
		<div
			data-detached={detached || undefined}
			style={
				{
					fontSize: AUTHOR_BADGE_FONT_SIZE,
					maxWidth: effectiveMaxWidth,
					"--badge-enter-delay": `${BADGE_ENTER_DELAY_S}s`,
					"--badge-reduced-duration": `${DURATION.reduced}s`,
				} as CSSProperties
			}
			className={`overlay-author-badge relative z-10 flex min-w-0 items-center self-center ${wrapperAppearance}`}
		>
			{showAvatar && (
				<span
					data-overlay-part="avatar"
					className="overlay-avatar flex shrink-0"
					style={Object.keys(avatarStyle).length > 0 ? avatarStyle : undefined}
				>
					<Avatar className="size-[1.6em] ring-1 ring-white/15" style={avatarSizeStyle}>
						<AvatarImage src={avatarUrl} alt="" />
						<AvatarFallback
							className="font-bold text-[0.7em] text-white"
							style={{ backgroundColor: fallbackAvatarColor(authorId) }}
						>
							{name.charAt(0).toUpperCase()}
						</AvatarFallback>
					</Avatar>
				</span>
			)}
			{showName && (
				<span
					data-overlay-part="name"
					className={`min-w-0 truncate font-semibold text-white leading-[1.25] ${nameAppearance}`.trim()}
					style={Object.keys(nameStyle).length > 0 ? nameStyle : undefined}
				>
					{name}
				</span>
			)}
		</div>
	);
}
