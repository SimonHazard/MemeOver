import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { DURATION, EASE_OUT, SPRING_MEDIA_POP } from "./motion";

test("CSS and JavaScript use the same easing curves", () => {
	const theme = readFileSync(new URL("../theme.css", import.meta.url), "utf8");
	const cssCurve = theme.match(/--ease-out:\s*cubic-bezier\(([^)]+)\)/);
	expect(cssCurve?.[1].split(",").map(Number)).toEqual([...EASE_OUT]);
});

test("shared motion vocabulary", () => {
	for (const duration of Object.values(DURATION)) expect(duration).toBeLessThan(0.3);
	expect(DURATION.exit).toBeLessThan(DURATION.modal);
	expect(SPRING_MEDIA_POP).toEqual({ type: "spring", duration: 0.28, bounce: 0.2 });
});
