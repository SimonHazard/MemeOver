import { describe, expect, test } from "bun:test";
import { fallbackAvatarColor } from "./overlay-author";

describe("fallbackAvatarColor", () => {
	test("always returns a colour from the Discord palette", () => {
		const palette = new Set(["#5865F2", "#757E8A", "#3BA55C", "#FAA61A", "#ED4245", "#EB459F"]);
		for (const id of ["", "secret", "1", "123456789012345678", "999999999999999999999"]) {
			expect(palette.has(fallbackAvatarColor(id))).toBe(true);
		}
	});
});
