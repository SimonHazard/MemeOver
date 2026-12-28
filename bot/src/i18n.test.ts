import { expect, test } from "bun:test";
import { resolveBotLocale } from "./i18n";

for (const [locale, expected] of [
	["fr", "fr"],
	["fr-FR", "fr"],
	["FR", "fr"],
	["en-US", "en"],
	["de", "en"],
	[null, "en"],
] as const)
	test(`locale ${locale}`, () => expect(resolveBotLocale(locale)).toBe(expected));
