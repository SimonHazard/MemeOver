import { parseReleaseLine } from "@/shared/whats-new";
import classic from "./memo-face.svg";
import acidwave from "./memo-variants/acidwave.svg";
import dreamscape from "./memo-variants/dreamscape.svg";
import halftone from "./memo-variants/halftone.svg";
import hyperbloom from "./memo-variants/hyperbloom.svg";
import kDesign from "./memo-variants/k-design.svg";
import neoBrutalism from "./memo-variants/neo-brutalism.svg";
import neoSwiss from "./memo-variants/neo-swiss.svg";
import patchwork from "./memo-variants/patchwork.svg";
import synthwave from "./memo-variants/synthwave.svg";
import vectorSurrealism from "./memo-variants/vector-surrealism.svg";
import y2k from "./memo-variants/y2k.svg";

const styles = [
	[classic, patchwork, acidwave, y2k, kDesign, dreamscape],
	[halftone, hyperbloom, neoBrutalism, neoSwiss, synthwave, vectorSurrealism],
] as const;

export function memoForVersion(version: string | undefined) {
	const line = version && parseReleaseLine(version);
	if (!line) return classic;
	const [major, minor] = line;
	// Alternate groups on major upgrades so resetting the minor version always changes the style.
	const group = styles[major % 2 === 1 ? 0 : 1];
	// The dashboard was introduced with classic Memo in 1.16.
	const index = major === 1 ? minor - 16 : minor;
	return group[((index % group.length) + group.length) % group.length];
}
