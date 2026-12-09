import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
	MEMO_VARIANT_IDS,
	memoVariantAssetPath,
	memoVariantForVersion,
} from "./memo-variant-selection";
import { memoForVersion } from "./memo-variants";

describe("memoVariantForVersion", () => {
	test("falls back to classic when the version is missing or unreadable", () => {
		expect(memoVariantForVersion(undefined)).toBe("classic");
		expect(memoVariantForVersion("")).toBe("classic");
		expect(memoVariantForVersion("dev")).toBe("classic");
	});

	test("rotates through group 0 on odd major lines starting at 1.16 and ignores patches", () => {
		expect(memoVariantForVersion("1.16.0")).toBe("classic");
		expect(memoVariantForVersion("1.17.0")).toBe("patchwork");
		expect(memoVariantForVersion("1.17.1")).toBe("patchwork");
		expect(memoVariantForVersion("v1.17.4-beta.1")).toBe("patchwork");
		expect(memoVariantForVersion("1.18.0")).toBe("acidwave");
		expect(memoVariantForVersion("1.19.0")).toBe("y2k");
		expect(memoVariantForVersion("1.20.0")).toBe("k-design");
		expect(memoVariantForVersion("1.21.0")).toBe("dreamscape");
		expect(memoVariantForVersion("1.22.0")).toBe("classic");
		expect(memoVariantForVersion("1.15.0")).toBe("dreamscape");
	});

	test("alternates groups on major upgrades so resetting minor always changes the style", () => {
		expect(memoVariantForVersion("2.0.0")).toBe("halftone");
		expect(memoVariantForVersion("2.0.5")).toBe("halftone");
		expect(memoVariantForVersion("2.1.0")).toBe("hyperbloom");
		expect(memoVariantForVersion("2.2.0")).toBe("neo-brutalism");
		expect(memoVariantForVersion("2.3.0")).toBe("neo-swiss");
		expect(memoVariantForVersion("2.4.0")).toBe("synthwave");
		expect(memoVariantForVersion("2.5.0")).toBe("vector-surrealism");
		expect(memoVariantForVersion("2.6.0")).toBe("halftone");
		expect(memoVariantForVersion("3.0.0")).toBe("classic");
		expect(memoVariantForVersion("3.1.0")).toBe("patchwork");
	});
});

describe("memo variant assets", () => {
	test("every declared variant exists on disk and every file in memo-variants/ is registered", () => {
		expect(new Set(MEMO_VARIANT_IDS).size).toBe(MEMO_VARIANT_IDS.length);
		for (const variant of MEMO_VARIANT_IDS) {
			expect(existsSync(join(import.meta.dir, memoVariantAssetPath(variant)))).toBe(true);
		}
		const diskVariants = readdirSync(join(import.meta.dir, "memo-variants"))
			.filter((file) => file.endsWith(".svg"))
			.map((file) => file.slice(0, -".svg".length))
			.sort();
		const registeredVariants = MEMO_VARIANT_IDS.filter((id) => id !== "classic").sort();
		expect(diskVariants).toEqual(registeredVariants);
	});

	test("memoForVersion resolves matching assets for release lines", () => {
		const classic = memoForVersion(undefined);
		const patchwork = memoForVersion("1.17.0");
		const halftone = memoForVersion("2.0.0");
		expect(memoForVersion("1.16.0")).toBe(classic);
		expect(memoForVersion("1.17.1")).toBe(patchwork);
		expect(patchwork).not.toBe(classic);
		expect(halftone).not.toBe(classic);
		expect(halftone).not.toBe(patchwork);
	});
});
