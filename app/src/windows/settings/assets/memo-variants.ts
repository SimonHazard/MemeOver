import classic from "./memo-face.svg";
import { type MemoVariantId, memoVariantForVersion } from "./memo-variant-selection";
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

const variants: Record<MemoVariantId, string> = {
	classic,
	patchwork,
	acidwave,
	y2k,
	"k-design": kDesign,
	dreamscape,
	halftone,
	hyperbloom,
	"neo-brutalism": neoBrutalism,
	"neo-swiss": neoSwiss,
	synthwave,
	"vector-surrealism": vectorSurrealism,
};

export function memoForVersion(version: string | undefined): string {
	return variants[memoVariantForVersion(version)];
}
