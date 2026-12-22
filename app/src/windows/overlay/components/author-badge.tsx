import { Avatar, AvatarFallback, AvatarImage } from "@memeover/ui/components/ui/avatar";
import { DURATION } from "@memeover/ui/lib/motion";

import type { CSSProperties } from "react";
import type { SurpriseStyle } from "@/shared/surprise-style";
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

const graphemes = typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : undefined;
// One box per letter would reverse these names and unjoin their letters.
const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

interface AuthorBadgeProps {
	surpriseSize?: string;
	surprise?: SurpriseStyle;
	still?: boolean;
	edge?: string;
	authorId: string;
	username: string;
	displayName?: string;
	avatarUrl: string;
	/** Caps the badge to the media box so long names truncate instead of overflowing. */
	maxWidth: string;
}

export function AuthorBadge({
	surpriseSize,
	surprise,
	still,
	edge,
	authorId,
	username,
	displayName,
	avatarUrl,
	maxWidth,
}: AuthorBadgeProps) {
	const name = displayName ?? username;
	const reduceMotion =
		typeof window !== "undefined" &&
		typeof window.matchMedia === "function" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches;

	if (surpriseSize && surprise) {
		return (
			<div
				className="surprise-author"
				data-edge={edge}
				style={{ fontSize: surpriseSize, maxWidth }}
			>
				{surprise.avatar && (
					<Avatar className="surprise-avatar">
						<AvatarImage src={avatarUrl} alt="" />
						<AvatarFallback
							style={{ backgroundColor: fallbackAvatarColor(authorId), fontSize: "0.8em" }}
						>
							{name.charAt(0).toUpperCase()}
						</AvatarFallback>
					</Avatar>
				)}
				{surprise.name && (
					<span
						className="surprise-name"
						style={{ textTransform: surprise.caps ? "uppercase" : "none" }}
					>
						{still ||
						!surprise.waveMs ||
						!surprise.waveHeight ||
						reduceMotion ||
						!graphemes ||
						RIGHT_TO_LEFT.test(name)
							? name
							: Array.from(graphemes.segment(name), ({ segment, index }, order) => (
									<span
										key={index}
										style={{ animationDelay: `${Math.min(order, 16) * surprise.staggerMs}ms` }}
									>
										{segment}
									</span>
								))}
					</span>
				)}
			</div>
		);
	}

	return (
		<div
			style={
				{
					fontSize: AUTHOR_BADGE_FONT_SIZE,
					maxWidth,
					"--badge-enter-delay": `${BADGE_ENTER_DELAY_S}s`,
					"--badge-reduced-duration": `${DURATION.reduced}s`,
				} as CSSProperties
			}
			className="overlay-author-badge flex min-w-0 items-center gap-[0.45em] self-center
			           rounded-full bg-black/65 py-[0.25em] pr-[0.85em] pl-[0.25em]"
		>
			<span className="overlay-avatar flex shrink-0">
				<Avatar className="size-[1.6em] ring-1 ring-white/15">
					<AvatarImage src={avatarUrl} alt="" />
					<AvatarFallback
						className="font-bold text-[0.7em] text-white"
						style={{ backgroundColor: fallbackAvatarColor(authorId) }}
					>
						{name.charAt(0).toUpperCase()}
					</AvatarFallback>
				</Avatar>
			</span>
			<span className="min-w-0 truncate font-semibold text-white leading-none">{name}</span>
		</div>
	);
}
