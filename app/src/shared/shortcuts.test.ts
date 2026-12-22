import { describe, expect, test } from "bun:test";
import { ariaKeyshortcuts, formatShortcut } from "@ui-sdk/react/shortcuts";
import {
	areOverlayShortcutsEqual,
	normalizeShortcutKey,
	recordedShortcut,
	toTauriAccelerator,
	toUiSdkShortcut,
	validateOverlayShortcut,
} from "./shortcut-format";
import { DEFAULT_OVERLAY_SHORTCUTS, type OverlayShortcuts } from "./types";

describe("shortcut conversion", () => {
	for (const platform of ["mac", "windows", "linux"] as const) {
		test(`${platform} resolves AZERTY letters and punctuation to native keys and typed hints`, () => {
			const mac = platform === "mac";
			const chord = recordedShortcut("Mod+[KeyQ]", "a", platform);
			expect(toTauriAccelerator(chord, platform)).toBe(
				mac ? "CommandOrControl+Q" : "CommandOrControl+A",
			);
			expect(toUiSdkShortcut(chord)).toBe("mod+a");
			expect(normalizeShortcutKey(chord, platform)).toBe(
				normalizeShortcutKey(mac ? "Mod+Q" : "Mod+A", platform),
			);
			expect(normalizeShortcutKey(chord, platform)).not.toBe(
				normalizeShortcutKey(mac ? "Mod+A" : "Mod+Q", platform),
			);
			const comma = recordedShortcut("Control+[KeyM]", ",", platform);
			expect(toTauriAccelerator(comma, platform)).toBe(mac ? "Control+M" : "Control+Comma");
			expect(toUiSdkShortcut(comma)).toBe("ctrl+,");
			expect(recordedShortcut("Mod+[KeyA]", "A", platform)).toBe("Mod+[KeyA]");
			expect(toUiSdkShortcut(recordedShortcut("Control+[Semicolon]", "m", platform))).toBe(
				"ctrl+m",
			);
			expect(toTauriAccelerator("Mod+[Enter:A]", platform)).toBeNull();
			expect(toTauriAccelerator("Mod+[KeyM:Enter]", platform)).toBeNull();
		});
		test(`${platform} validates keypad Enter against the native Return binding`, () => {
			const chord = recordedShortcut("Control+[NumpadEnter]", "Enter", platform);
			expect(toTauriAccelerator(chord, platform)).toBe(
				platform === "mac"
					? "Control+NumpadEnter"
					: platform === "windows"
						? "Control+Enter"
						: null,
			);
			const result = validateOverlayShortcut(
				chord,
				"clearQueue",
				{ ...DEFAULT_OVERLAY_SHORTCUTS, skipCurrent: "Control+Enter" },
				platform,
			);
			if (platform === "mac") expect(result.ok).toBe(true);
			else if (platform === "linux") expect(result).toEqual({ ok: false, code: "unsupported_key" });
			else expect(result).toEqual({ ok: false, code: "duplicate", conflictAction: "skipCurrent" });
		});
	}
	// global-hotkey turns these positions into US virtual keys (Windows) or keysyms (X11), while
	// macOS registers the position itself.
	test("rejects keys that would register another one outside macOS", () => {
		for (const [chord, key] of [
			// AZERTY: ² ù ! : ; ) ^ ? and * on their US positions.
			["Control+[Backquote]", "²"],
			["Control+[Quote]", "ù"],
			["Control+[Slash]", "!"],
			["Control+[Period]", ":"],
			["Control+[Comma]", ";"],
			["Control+[Minus]", ")"],
			["Control+[BracketLeft]", "^"],
			["Control+[BracketLeft]", "Dead"],
			["Control+Shift+[KeyM]", "?"],
			["Control+[Backslash]", "*"],
			// QWERTZ: ü + # and ß.
			["Control+[BracketLeft]", "ü"],
			["Control+[BracketRight]", "+"],
			["Control+[Backslash]", "#"],
			["Control+[Minus]", "ß"],
			// UK keyboards swap these two virtual keys, and X11 has no plain quote keysym here.
			["Control+[Quote]", "'"],
			["Control+[Backquote]", "`"],
		]) {
			for (const platform of ["windows", "linux"] as const) {
				expect(
					validateOverlayShortcut(
						recordedShortcut(chord, key, platform),
						"skipCurrent",
						DEFAULT_OVERLAY_SHORTCUTS,
						platform,
					),
				).toEqual({ ok: false, code: "unsupported_key" });
			}
			expect(toTauriAccelerator(recordedShortcut(chord, key, "mac"), "mac")).not.toBeNull();
		}
	});

	test("registers the typed letter, digit or layout-independent key outside macOS", () => {
		for (const [chord, key, accelerator] of [
			// AZERTY.
			["Control+[KeyW]", "z", "Control+Z"],
			["Control+[Digit6]", "-", "Control+6"],
			["Control+[Digit2]", "é", "Control+2"],
			["Control+[KeyM]", ",", "Control+Comma"],
			["Control+Shift+[Comma]", ".", "Control+Shift+Period"],
			["Control+[Equal]", "=", "Control+Equal"],
			["Control+Shift+[Equal]", "+", "Control+Shift+Equal"],
			// QWERTZ.
			["Control+[KeyZ]", "y", "Control+Y"],
			["Control+[Slash]", "-", "Control+Minus"],
			["Control+[Digit7]", "7", "Control+7"],
			// QWERTY.
			["Control+[BracketLeft]", "[", "Control+BracketLeft"],
			["Control+Shift+[BracketLeft]", "{", "Control+Shift+BracketLeft"],
			["Control+[Semicolon]", ";", "Control+Semicolon"],
			["Control+Shift+[Slash]", "?", "Control+Shift+Slash"],
			["Control+[Space]", " ", "Control+Space"],
			// Cyrillic.
			["Control+[KeyS]", "ы", "Control+S"],
		]) {
			for (const platform of ["windows", "linux"] as const) {
				expect(toTauriAccelerator(recordedShortcut(chord, key, platform), platform)).toBe(
					accelerator,
				);
			}
		}
	});

	test("converts TanStack Hotkeys chords to Tauri global-hotkey accelerators", () => {
		expect(toTauriAccelerator("Mod+Shift+ArrowRight")).toBe("CommandOrControl+Shift+Right");
		expect(toTauriAccelerator("Mod+Alt+M")).toBe("CommandOrControl+Alt+M");
		expect(toTauriAccelerator("Control+Shift+Space")).toBe("Control+Shift+Space");
		expect(toTauriAccelerator("Meta+Alt+K")).toBe("Alt+Super+K");
		expect(toTauriAccelerator("Shift+Mod+a")).toBe("CommandOrControl+Shift+A");
		expect(toTauriAccelerator("F8")).toBe("F8");
		expect(toTauriAccelerator("F24")).toBe("F24");
		expect(toTauriAccelerator("MediaPlayPause")).toBe("MediaPlayPause");
		expect(toTauriAccelerator("Mod+[KeyS]")).toBe("CommandOrControl+S");
		expect(toTauriAccelerator("Mod+[Digit1]")).toBe("CommandOrControl+1");
		expect(toTauriAccelerator("Mod+Shift+[BracketLeft]")).toBe(
			"CommandOrControl+Shift+BracketLeft",
		);
		expect(toTauriAccelerator("Alt+[Slash]")).toBe("Alt+Slash");
		expect(toTauriAccelerator("Mod+[Numpad5]")).toBe("CommandOrControl+Numpad5");
	});

	test("rejects empty, modifier-only, multi-key or unsupported shortcuts", () => {
		for (const invalid of [
			"",
			"   ",
			null,
			undefined,
			"Mod",
			"Control+Shift",
			"Mod+A+B",
			"Mod+?",
			"Mod+é",
			"Mod+",
			"+A",
		]) {
			expect(toTauriAccelerator(invalid)).toBeNull();
			expect(toUiSdkShortcut(invalid)).toBeNull();
		}
	});

	test("converts stored hotkeys to @ui-sdk/react/shortcuts format with platform formatting", () => {
		const uiKeys = toUiSdkShortcut("Mod+Shift+ArrowRight");
		expect(uiKeys).toBe("mod+shift+arrowright");
		if (!uiKeys) throw new Error("Expected ui-sdk shortcut keys");
		expect(formatShortcut(uiKeys, true)).toContain("⇧⌘→");
		expect(formatShortcut(uiKeys, false)).toContain("Ctrl+Shift+Right");
		expect(ariaKeyshortcuts(uiKeys, true)).toBe("Meta+Shift+ArrowRight");
		expect(ariaKeyshortcuts(uiKeys, false)).toBe("Control+Shift+ArrowRight");

		expect(toUiSdkShortcut("Control+Alt+M")).toBe("ctrl+alt+m");
		expect(toUiSdkShortcut("Mod+Shift+[BracketLeft]")).toBe("mod+shift+[");
		expect(toUiSdkShortcut("Alt+[Slash]")).toBe("alt+/");
		expect(toUiSdkShortcut("F12")).toBe("f12");
	});
});

describe("shortcut validation", () => {
	test("requires a non-Shift modifier for regular keys so typing is never hijacked", () => {
		for (const bare of ["A", "Space", "ArrowRight", "1", "Shift+A", "Shift+Space"]) {
			expect(validateOverlayShortcut(bare, "skipCurrent", DEFAULT_OVERLAY_SHORTCUTS)).toEqual({
				ok: false,
				code: "modifier_required",
			});
		}
	});

	test("requires Cmd or Ctrl on macOS, where Option types characters", () => {
		const validate = (shortcut: string, platform: "mac" | "windows" | "linux") =>
			validateOverlayShortcut(shortcut, "skipCurrent", DEFAULT_OVERLAY_SHORTCUTS, platform);
		// AZERTY: Option+5 types {, Option+Shift+5 types [.
		for (const typing of ["Alt+[Digit5]", "Alt+Shift+[Digit5]", "Alt+[KeyL]"]) {
			expect(validate(typing, "mac")).toEqual({ ok: false, code: "modifier_required" });
			expect(validate(typing, "windows").ok).toBe(true);
			expect(validate(typing, "linux").ok).toBe(true);
		}
		expect(validate("Mod+Alt+[Digit5]", "mac").ok).toBe(true);
		expect(validate("Alt+F8", "mac").ok).toBe(true);
	});

	test("rejects shortcuts every application relies on, by typed key", () => {
		const validate = (shortcut: string | null, platform: "mac" | "windows" | "linux") =>
			validateOverlayShortcut(shortcut, "skipCurrent", DEFAULT_OVERLAY_SHORTCUTS, platform);
		const reserved = { ok: false, code: "reserved" } as const;
		for (const platform of ["mac", "windows", "linux"] as const) {
			for (const letter of "ACVXZQW") {
				expect(validate(`Mod+[Key${letter}]`, platform)).toEqual(reserved);
				expect(validate(`Control+${letter}`, platform)).toEqual(reserved);
				expect(validate(`Mod+Shift+${letter}`, platform).ok).toBe(true);
				expect(validate(`Mod+Alt+${letter}`, platform).ok).toBe(true);
			}
			expect(validate("Alt+[F4]", platform)).toEqual(reserved);
			expect(validate("Alt+Tab", platform)).toEqual(reserved);
			expect(validate("Mod+F4", platform).ok).toBe(true);
			// QWERTZ undo sits on KeyY, and its KeyZ types Y.
			expect(validate(recordedShortcut("Mod+[KeyY]", "z", platform), platform)).toEqual(reserved);
			expect(validate(recordedShortcut("Mod+[KeyZ]", "y", platform), platform).ok).toBe(true);
		}
	});

	test("allows standalone function keys (F1-F24) and media keys without modifiers", () => {
		expect(validateOverlayShortcut("F8", "skipCurrent", DEFAULT_OVERLAY_SHORTCUTS)).toEqual({
			ok: true,
			accelerator: "F8",
		});
		expect(
			validateOverlayShortcut("MediaTrackNext", "skipCurrent", DEFAULT_OVERLAY_SHORTCUTS),
		).toEqual({
			ok: true,
			accelerator: "MediaTrackNext",
		});
		expect(validateOverlayShortcut("Shift+F9", "clearQueue", DEFAULT_OVERLAY_SHORTCUTS)).toEqual({
			ok: true,
			accelerator: "Shift+F9",
		});
	});

	test("detects duplicate bindings across actions regardless of spelling or modifier order", () => {
		const existing: OverlayShortcuts = {
			...DEFAULT_OVERLAY_SHORTCUTS,
			skipCurrent: "Mod+Shift+ArrowRight",
		};
		expect(validateOverlayShortcut("CommandOrControl+Shift+Right", "clearQueue", existing)).toEqual(
			{
				ok: false,
				code: "duplicate",
				conflictAction: "skipCurrent",
			},
		);
		expect(validateOverlayShortcut("Shift+Mod+arrowright", "toggleLocalPause", existing)).toEqual({
			ok: false,
			code: "duplicate",
			conflictAction: "skipCurrent",
		});
		// Re-binding the same action to its current shortcut is allowed.
		expect(validateOverlayShortcut("Mod+Shift+ArrowRight", "skipCurrent", existing)).toEqual({
			ok: true,
			accelerator: "CommandOrControl+Shift+Right",
		});
	});

	test("normalizes equivalent shortcut spellings to the same comparison key", () => {
		expect(normalizeShortcutKey("Mod+Shift+ArrowRight")).toBe(
			normalizeShortcutKey("CommandOrControl+Shift+Right"),
		);
		expect(normalizeShortcutKey("Alt+Shift+m")).toBe(normalizeShortcutKey("Shift+Option+M"));
	});
});

test("areOverlayShortcutsEqual detects exact equality across all actions", () => {
	expect(
		areOverlayShortcutsEqual(DEFAULT_OVERLAY_SHORTCUTS, { ...DEFAULT_OVERLAY_SHORTCUTS }),
	).toBe(true);
	expect(
		areOverlayShortcutsEqual(DEFAULT_OVERLAY_SHORTCUTS, {
			...DEFAULT_OVERLAY_SHORTCUTS,
			reloadOverlay: "Mod+Shift+R",
		}),
	).toBe(false);
});
