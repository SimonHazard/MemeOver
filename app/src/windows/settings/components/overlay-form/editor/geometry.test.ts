import { expect, test } from "bun:test";
import { defaultOverlayLayout } from "@/shared/overlay-layout";
import { limit, moveParts, snap } from "./geometry";

test("group movement respects locks and keeps the original draft intact", () => {
	const layout = {
		...defaultOverlayLayout,
		avatar: { ...defaultOverlayLayout.avatar, locked: true },
	};
	const moved = moveParts(layout, "caption", 12.567, -120, true);
	expect(moved.avatar).toBe(layout.avatar);
	expect(moved.media).toMatchObject({ x: 12.6, y: -100 });
	expect(moved.caption).toMatchObject({ x: 12.6, y: -100 });
	expect(layout.media.x).toBe(0);
	const separate = moveParts(moved, "name", 2, 3, false);
	expect(separate.caption).toBe(moved.caption);
	expect(separate.name).toMatchObject({ x: 14.6, y: -97 });
});
test("snap within four preview pixels, clamp corner resizing", () => {
	expect(snap(42, 160, 400)).toBe(40);
	expect(snap(48, 160, 400)).toBe(48);
	expect(limit(-50, 10, 400)).toBe(10);
	expect(limit(450, 10, 400)).toBe(400);
});
