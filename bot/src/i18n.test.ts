import { expect, test } from "bun:test";
import { resolveBotLocale, translations } from "./i18n";

for (const [locale, expected] of [
	["fr", "fr"],
	["fr-FR", "fr"],
	["FR", "fr"],
	["en-US", "en"],
	["de", "en"],
	[null, "en"],
] as const)
	test(`locale ${locale}`, () => expect(resolveBotLocale(locale)).toBe(expected));
test("bot translations use the same placeholders in both languages", () => {
	for (const key of Object.keys(translations.en) as (keyof typeof translations.en)[]) {
		expect([...translations.en[key].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()).toEqual(
			[...translations.fr[key].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(),
		);
	}
});
