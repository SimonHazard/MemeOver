import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { lastServerName, rememberServerName } from "./use-discord-login";

const KEY = "connected-server-name";
const SERVER = "111111111111111111";
const OTHER = "222222222222222222";

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

test("the saved name belongs to one server and the last answer replaces it", () => {
	expect(lastServerName(SERVER)).toBeUndefined();
	rememberServerName(SERVER, "Club");
	expect(lastServerName(SERVER)).toBe("Club");
	expect(lastServerName(OTHER)).toBeUndefined();
	expect(lastServerName("")).toBeUndefined();

	rememberServerName(SERVER, 'New "club" 🎉');
	expect(lastServerName(SERVER)).toBe('New "club" 🎉');

	rememberServerName(OTHER, "Second");
	expect(lastServerName(OTHER)).toBe("Second");
	expect(lastServerName(SERVER)).toBeUndefined();
});

test("a server without a name in the answer is forgotten", () => {
	for (const missing of [undefined, ""]) {
		rememberServerName(SERVER, "Club");
		rememberServerName(SERVER, missing);
		expect(localStorage.getItem(KEY)).toBeNull();
	}
});

test("an unreadable saved name counts as none", () => {
	for (const saved of [
		"",
		"{",
		"null",
		"{}",
		"42",
		'"Club"',
		"[]",
		`["${SERVER}"]`,
		`["${SERVER}",7]`,
	]) {
		localStorage.setItem(KEY, saved);
		expect(lastServerName(SERVER)).toBeUndefined();
	}
});

test("blocked storage neither throws nor shows a name", () => {
	const blocked = () => {
		throw new Error("Simulated blocked storage");
	};
	const spies = (["getItem", "setItem", "removeItem"] as const).map((method) =>
		spyOn(localStorage, method).mockImplementation(blocked),
	);
	try {
		expect(lastServerName(SERVER)).toBeUndefined();
		expect(() => rememberServerName(SERVER, "Club")).not.toThrow();
		expect(() => rememberServerName(SERVER, undefined)).not.toThrow();
	} finally {
		for (const spy of spies) spy.mockRestore();
	}
});
