import { describe, expect, test } from "bun:test";
import { ariaKeyshortcuts, formatShortcut } from "@ui-sdk/react/shortcuts";
import { recordedShortcut } from "./shortcut-format";
import {
	areOverlayShortcutsEqual,
	emitShortcutTriggered,
	normalizeShortcutKey,
	parseOverlayShortcut,
	subscribeShortcutTriggered,
	toTauriAccelerator,
	toUiSdkShortcut,
	useShortcutRuntimeStore,
	validateOverlayShortcut,
} from "./shortcuts";
import { DEFAULT_OVERLAY_SHORTCUTS, type OverlayShortcuts } from "./types";

describe("shortcut conversion", () => {
	for (const platform of ["mac", "windows", "linux"] as const) {
		test(`${platform} resolves AZERTY letters and punctuation to native keys and typed hints`, () => {
			const mac = platform === "mac";
			const chord = recordedShortcut("Mod+[KeyQ]", "a");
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
			const comma = recordedShortcut("Control+[KeyM]", ",");
			expect(toTauriAccelerator(comma, platform)).toBe(mac ? "Control+M" : "Control+Comma");
			expect(toUiSdkShortcut(comma)).toBe("ctrl+,");
			expect(recordedShortcut("Mod+[KeyA]", "A")).toBe("Mod+[KeyA]");
			expect(toUiSdkShortcut(recordedShortcut("Control+[Semicolon]", "m"))).toBe("ctrl+m");
			expect(toTauriAccelerator("Mod+[Enter:A]", platform)).toBeNull();
			expect(toTauriAccelerator("Mod+[KeyM:Enter]", platform)).toBeNull();
		});
		test(`${platform} validates keypad Enter against the native Return binding`, () => {
			const chord = recordedShortcut("Control+[NumpadEnter]", "Enter");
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
			expect(parseOverlayShortcut(invalid)).toBeNull();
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

	test("allows standalone function keys (F1-F24) and media keys without modifiers", () => {
		expect(validateOverlayShortcut("F8", "skipCurrent", DEFAULT_OVERLAY_SHORTCUTS)).toEqual({
			ok: true,
			accelerator: "F8",
			uiSdkKeys: "f8",
		});
		expect(
			validateOverlayShortcut("MediaTrackNext", "skipCurrent", DEFAULT_OVERLAY_SHORTCUTS),
		).toEqual({
			ok: true,
			accelerator: "MediaTrackNext",
			uiSdkKeys: "mediatracknext",
		});
		expect(validateOverlayShortcut("Shift+F9", "clearQueue", DEFAULT_OVERLAY_SHORTCUTS)).toEqual({
			ok: true,
			accelerator: "Shift+F9",
			uiSdkKeys: "shift+f9",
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
			uiSdkKeys: "mod+shift+arrowright",
		});
	});

	test("normalizes equivalent shortcut spellings to the same comparison key", () => {
		expect(normalizeShortcutKey("Mod+Shift+ArrowRight")).toBe(
			normalizeShortcutKey("CommandOrControl+Shift+Right"),
		);
		expect(normalizeShortcutKey("Alt+Shift+m")).toBe(normalizeShortcutKey("Shift+Option+M"));
	});
});

describe("shortcut runtime helpers", () => {
	test("emitShortcutTriggered notifies subscribers and updates runtime store", () => {
		const received: string[] = [];
		const unsubscribe = subscribeShortcutTriggered((action) => received.push(action));
		try {
			emitShortcutTriggered("skipCurrent");
			expect(received).toEqual(["skipCurrent"]);
			expect(useShortcutRuntimeStore.getState().lastTriggered?.action).toBe("skipCurrent");
		} finally {
			unsubscribe();
		}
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
});
