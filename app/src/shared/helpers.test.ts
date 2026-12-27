import { expect, test } from "bun:test";
import {
	emojiUrl,
	enabledTypesToList,
	formatDate,
	formatTime,
	listToEnabledTypes,
	nameInitial,
	parseInlineEmojis,
	sameMonitorPosition,
} from "./helpers";

test("monitor match depends only on coordinates", () => {
	expect(sameMonitorPosition({ x: 1, y: 2 }, { x: 1, y: 2 })).toBe(true);
	expect(sameMonitorPosition({ x: 1, y: 2 }, { x: 1, y: 3 })).toBe(false);
});
test("emoji transport extensions", () => {
	expect(emojiUrl('123"><img>', false)).toBe("");
	expect(emojiUrl("123", true)).toBe("https://cdn.discordapp.com/emojis/123.gif");
	expect(emojiUrl("123", false)).toBe("https://cdn.discordapp.com/emojis/123.webp");
});
test("inline animated emoji offsets", () =>
	expect(parseInlineEmojis("hi <a:dance:123>!")).toEqual([
		{ kind: "text", value: "hi ", offset: 0 },
		{ kind: "emoji", id: "123", name: "dance", animated: true, offset: 3 },
		{ kind: "text", value: "!", offset: 16 },
	]));
test("adjacent and boundary emojis", () =>
	expect(parseInlineEmojis("<:x:1><:y:2>")).toEqual([
		{ kind: "emoji", id: "1", name: "x", animated: false, offset: 0 },
		{ kind: "emoji", id: "2", name: "y", animated: false, offset: 6 },
	]));
test("type list conversion ignores unknown names", () => {
	const types = listToEnabledTypes(["image", "text", "alien"]);
	expect(enabledTypesToList(types)).toEqual(["image", "text"]);
});
test("dates and times follow the language of the app, not of the computer", () => {
	const evening = new Date(2026, 11, 24, 21, 5).getTime();
	expect(formatDate(evening, "fr")).toBe("24 déc.");
	expect(formatTime(evening, "fr")).toBe("21:05");
	expect(formatDate(evening, "en")).toBe("Dec 24");
	expect(formatTime(evening, "en")).toMatch(/^09:05\sPM$/);
});
test("an avatar placeholder keeps an emoji whole", () => {
	expect(nameInitial("🐸 Pepe")).toBe("🐸");
	expect(nameInitial("👨‍👩‍👧 Famille")).toBe("👨‍👩‍👧");
	expect(nameInitial("élodie")).toBe("É");
	expect(nameInitial("")).toBe("");
});
