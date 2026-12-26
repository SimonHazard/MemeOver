import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
	MEMO_VARIANT_IDS,
	memoVariantAssetPath,
	memoVariantForVersion,
} from "./memo-variant-selection";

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
		expect(memoVariantForVersion("1.22.0")).toBe("classic");
		expect(memoVariantForVersion("1.15.0")).toBe("dreamscape");
	});

	test("alternates groups on major upgrades so resetting minor always changes the style", () => {
		expect(memoVariantForVersion("2.0.0")).toBe("halftone");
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
});
