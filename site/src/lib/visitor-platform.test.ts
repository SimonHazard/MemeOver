import { expect, test } from "bun:test";
import { visitorPlatform } from "./visitor-platform";

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15";

test("an iPad that introduces itself as a Mac gets no download recommendation", () => {
	expect(visitorPlatform({ userAgent: MAC, maxTouchPoints: 5 })).toBeNull();
	expect(visitorPlatform({ userAgent: MAC, maxTouchPoints: 0 })).toBe("macos");
});
test("desktop systems are recognized and phones are not", () => {
	const cases = [
		["Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "windows"],
		["Mozilla/5.0 (X11; Linux x86_64)", "linux"],
		["Mozilla/5.0 (Linux; Android 15)", null],
		["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", null],
	] as const;
	// A Windows laptop with a touch screen is still a Windows computer.
	for (const [userAgent, expected] of cases)
		expect(visitorPlatform({ userAgent, maxTouchPoints: 10 })).toBe(expected);
	expect(visitorPlatform({ userAgent: "Mozilla", platform: "macOS", maxTouchPoints: 0 })).toBe(
		"macos",
	);
});
