import { expect, test } from "bun:test";
import { existsSync } from "node:fs";

test("every Tailwind @source of the site points at existing files", async () => {
	const css = await Bun.file(new URL("./global.css", import.meta.url)).text();
	const sources = [...css.matchAll(/^@source "([^"]+)";/gm)].map((match) => match[1]);
	expect(sources.length).toBeGreaterThan(0);
	// Tailwind ignores a missing path without a warning, and the shared button classes disappear.
	const missing = sources.filter(
		(source) => !existsSync(new URL(source.split(/[*{]/)[0], import.meta.url)),
	);
	expect(missing).toEqual([]);
});
