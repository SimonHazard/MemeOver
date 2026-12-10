import { parseReleaseLine } from "../../../shared/whats-new.ts";

export const MEMO_VARIANT_GROUPS = [
	["classic", "patchwork", "acidwave", "y2k", "k-design", "dreamscape"],
	["halftone", "hyperbloom", "neo-brutalism", "neo-swiss", "synthwave", "vector-surrealism"],
] as const;

export type MemoVariantId = (typeof MEMO_VARIANT_GROUPS)[number][number];

export const MEMO_VARIANT_IDS: readonly MemoVariantId[] = MEMO_VARIANT_GROUPS.flat();

/** Path relative to `app/src/windows/settings/assets/`. */
export function memoVariantAssetPath(variant: MemoVariantId): string {
	return variant === "classic" ? "./memo-face.svg" : `./memo-variants/${variant}.svg`;
}

export function memoVariantForVersion(version: string | undefined): MemoVariantId {
	const line = version && parseReleaseLine(version);
	if (!line) return "classic";
	const [major, minor] = line;
	// Alternate groups on major upgrades so resetting the minor version always changes the style.
	const group = MEMO_VARIANT_GROUPS[major % 2 === 1 ? 0 : 1];
	// The dashboard was introduced with classic Memo in 1.16.
	const index = major === 1 ? minor - 16 : minor;
	return group[((index % group.length) + group.length) % group.length];
}
