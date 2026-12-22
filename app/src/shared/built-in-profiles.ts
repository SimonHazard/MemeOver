import type { OverlayProfile, OverlayProfileSettings } from "./types";

export const SURPRISE_PROFILE_ID = "memeover-surprise";
/** Kept from 1.18, where it named the backup made before the first switch to Surprise. */
export const CLASSIC_PROFILE_ID = "memeover-before-surprise";

const look = { textPosition: "overlay-bottom", textColor: "#FFFFFF", bgEnabled: false } as const;

/** Only the look: size, position, opacity, sound and timing keep the user's values on apply. */
export const SURPRISE_LOOK = {
	...look,
	surpriseOverlay: true,
	textSize: 40,
} as const satisfies Partial<OverlayProfileSettings>;
const CLASSIC_LOOK = {
	...look,
	surpriseOverlay: false,
	textSize: 20,
} as const satisfies Partial<OverlayProfileSettings>;

/** The two MemeOver profiles, then the user's own. Classic is the user's last classic display. */
export function withBuiltInProfiles(saved: readonly OverlayProfile[]): OverlayProfile[] {
	const builtIn = { createdAt: 0, updatedAt: 0 };
	const classic = saved.find(
		(profile) => profile.id === CLASSIC_PROFILE_ID && !profile.settings.surpriseOverlay,
	);
	return [
		{
			...builtIn,
			id: SURPRISE_PROFILE_ID,
			name: "Surprise effect",
			settings: SURPRISE_LOOK,
		},
		classic ?? {
			...builtIn,
			id: CLASSIC_PROFILE_ID,
			name: "MemeOver Classic",
			settings: CLASSIC_LOOK,
		},
		...saved.filter(({ id }) => id !== SURPRISE_PROFILE_ID && id !== CLASSIC_PROFILE_ID),
	];
}
