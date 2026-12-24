import { describe, expect, test } from "bun:test";
import { defaultOverlayLayout } from "@/shared/overlay-layout";
import type { TextPosition } from "@/shared/types";
import { type AttachedPart, attach, type Box, limit, moveParts, snap } from "./geometry";

test("the media moves alone, and carries the parts attached to it", () => {
	const moved = moveParts(defaultOverlayLayout, "media", 12.567, -120, true);
	expect(moved.media).toMatchObject({ x: 12.6, y: -100 });
	expect(moved.caption).toBe(defaultOverlayLayout.caption);
	expect(defaultOverlayLayout.media.x).toBe(0);
});

test("the avatar and the name move together, except when one is locked or they are separated", () => {
	const together = moveParts(defaultOverlayLayout, "name", 2, 3, true);
	expect(together.name).toMatchObject({ dx: 2, dy: 3 });
	expect(together.avatar).toMatchObject({ dx: 2, dy: 3 });
	expect(together.caption).toBe(defaultOverlayLayout.caption);
	const locked = {
		...defaultOverlayLayout,
		avatar: { ...defaultOverlayLayout.avatar, locked: true },
	};
	expect(moveParts(locked, "name", 2, 3, true).avatar).toBe(locked.avatar);
	expect(moveParts(locked, "avatar", 2, 3, true)).toBe(locked);
	expect(moveParts(defaultOverlayLayout, "name", 2, 3, false).avatar.dx).toBe(0);
});

test("snaps near the middle of the screen, clamps corner resizing", () => {
	expect(snap(42, 160, 400)).toBe(40);
	expect(snap(48, 160, 400)).toBe(48);
	expect(limit(-50, 10, 400)).toBe(10);
	expect(limit(450, 10, 400)).toBe(400);
});

describe("a dropped part is attached to the closest side of the media", () => {
	const media: Box = { left: 100, top: 100, right: 420, bottom: 280 };
	const at = (
		part: AttachedPart,
		[x, y]: [number, number],
		{ lettering = true, textPosition = "overlay-edge" as TextPosition } = {},
	) => {
		const { textPosition: vertical, ...place } = attach({
			part,
			box: { left: x - 40, right: x + 40, top: y - 10, bottom: y + 10 },
			media,
			gap: 4,
			lettering,
			font: 15,
			current: { atX: "", atY: "", textPosition },
		});
		return part === "caption" ? [place.atX, vertical] : [place.atX, place.atY];
	};

	test("caption", () => {
		expect(at("caption", [260, 295])).toEqual(["", "below"]);
		expect(at("caption", [260, 272])).toEqual(["", "overlay-edge"]);
		expect(at("caption", [262, 190])).toEqual(["", "overlay-middle"]);
		expect(at("caption", [145, 80])).toEqual(["left", "above"]);
		expect(at("caption", [470, 115])).toEqual(["after", "overlay-top"]);
		expect(at("caption", [50, 190])).toEqual(["before", "overlay-middle"]);
	});

	test("name, from its usual place in each author style", () => {
		expect(at("name", [142, 96])).toEqual(["", ""]);
		expect(at("name", [260, 86], { lettering: false })).toEqual(["", ""]);
		expect(at("name", [258, 300])).toEqual(["center", "below"]);
		expect(at("name", [378, 264])).toEqual(["right", "bottom"]);
		expect(at("name", [470, 190])).toEqual(["after", "middle"]);
	});
});
