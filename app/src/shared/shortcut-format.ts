import { detectPlatform, type HotkeyPlatform } from "@tanstack/react-hotkeys";
import {
	OVERLAY_SHORTCUT_ACTIONS,
	type OverlayShortcutAction,
	type OverlayShortcuts,
} from "./types";

type CanonicalShortcutModifier = "Mod" | "Control" | "Alt" | "Shift" | "Meta";

interface ParsedOverlayShortcut {
	modifiers: CanonicalShortcutModifier[];
	/** Canonical key token matching `global-hotkey` / Tauri accelerator naming. */
	tauriKey: string;
	/** Canonical key token matching `@ui-sdk/react/shortcuts` naming. */
	uiSdkKey: string;
	/** True for keys that can safely be registered globally without a modifier (F1-F24, Media/Volume keys). */
	standaloneAllowed: boolean;
}

export type ShortcutValidationError =
	| { code: "unsupported_key" }
	| { code: "modifier_required" }
	| { code: "reserved" }
	| { code: "duplicate"; conflictAction: OverlayShortcutAction };

type ShortcutValidationResult =
	{ ok: true; accelerator: string } | ({ ok: false } & ShortcutValidationError);

// A system-wide shortcut takes these from every application, so copying or closing would stop working.
const RESERVED_SHORTCUTS = [
	"mod+a",
	"mod+c",
	"mod+v",
	"mod+x",
	"mod+z",
	"mod+q",
	"mod+w",
	"alt+f4",
	"alt+tab",
];

const MODIFIER_ORDER: readonly CanonicalShortcutModifier[] = [
	"Mod",
	"Control",
	"Alt",
	"Shift",
	"Meta",
];

const MODIFIER_ALIASES: Record<string, CanonicalShortcutModifier> = {
	mod: "Mod",
	commandorcontrol: "Mod",
	commandorctrl: "Mod",
	cmdorctrl: "Mod",
	cmdorcontrol: "Mod",
	control: "Control",
	ctrl: "Control",
	alt: "Alt",
	option: "Alt",
	shift: "Shift",
	meta: "Meta",
	command: "Meta",
	cmd: "Meta",
	super: "Meta",
};

const TAURI_MODIFIER_MAP: Record<CanonicalShortcutModifier, string> = {
	Mod: "CommandOrControl",
	Control: "Control",
	Alt: "Alt",
	Shift: "Shift",
	// global-hotkey 0.8.0 accepts Super/Command/Cmd (not Meta).
	Meta: "Super",
};

const UISDK_MODIFIER_MAP: Record<CanonicalShortcutModifier, string> = {
	Mod: "mod",
	Control: "ctrl",
	Alt: "alt",
	Shift: "shift",
	Meta: "meta",
};

interface KeyMapping {
	tauri: string;
	uiSdk: string;
	standalone?: boolean;
}

const KEY_MAPPINGS: Record<string, KeyMapping> = {
	// Arrows
	arrowup: { tauri: "Up", uiSdk: "arrowup" },
	up: { tauri: "Up", uiSdk: "arrowup" },
	arrowdown: { tauri: "Down", uiSdk: "arrowdown" },
	down: { tauri: "Down", uiSdk: "arrowdown" },
	arrowleft: { tauri: "Left", uiSdk: "arrowleft" },
	left: { tauri: "Left", uiSdk: "arrowleft" },
	arrowright: { tauri: "Right", uiSdk: "arrowright" },
	right: { tauri: "Right", uiSdk: "arrowright" },

	// Navigation & editing
	space: { tauri: "Space", uiSdk: "space" },
	enter: { tauri: "Enter", uiSdk: "enter" },
	escape: { tauri: "Escape", uiSdk: "escape" },
	esc: { tauri: "Escape", uiSdk: "escape" },
	backspace: { tauri: "Backspace", uiSdk: "backspace" },
	delete: { tauri: "Delete", uiSdk: "delete" },
	del: { tauri: "Delete", uiSdk: "delete" },
	tab: { tauri: "Tab", uiSdk: "tab" },
	home: { tauri: "Home", uiSdk: "home" },
	end: { tauri: "End", uiSdk: "end" },
	pageup: { tauri: "PageUp", uiSdk: "pageup" },
	pagedown: { tauri: "PageDown", uiSdk: "pagedown" },
	insert: { tauri: "Insert", uiSdk: "insert" },
	pause: { tauri: "Pause", uiSdk: "pause" },
	pausebreak: { tauri: "Pause", uiSdk: "pause" },
	printscreen: { tauri: "PrintScreen", uiSdk: "printscreen" },
	scrolllock: { tauri: "ScrollLock", uiSdk: "scrolllock" },
	numlock: { tauri: "NumLock", uiSdk: "numlock" },
	capslock: { tauri: "CapsLock", uiSdk: "capslock" },

	// Punctuation / US code symbols supported by global-hotkey 0.8.0
	backquote: { tauri: "Backquote", uiSdk: "`" },
	"`": { tauri: "Backquote", uiSdk: "`" },
	backslash: { tauri: "Backslash", uiSdk: "\\" },
	"\\": { tauri: "Backslash", uiSdk: "\\" },
	bracketleft: { tauri: "BracketLeft", uiSdk: "[" },
	"[": { tauri: "BracketLeft", uiSdk: "[" },
	bracketright: { tauri: "BracketRight", uiSdk: "]" },
	"]": { tauri: "BracketRight", uiSdk: "]" },
	comma: { tauri: "Comma", uiSdk: "," },
	",": { tauri: "Comma", uiSdk: "," },
	equal: { tauri: "Equal", uiSdk: "=" },
	"=": { tauri: "Equal", uiSdk: "=" },
	minus: { tauri: "Minus", uiSdk: "-" },
	"-": { tauri: "Minus", uiSdk: "-" },
	period: { tauri: "Period", uiSdk: "." },
	".": { tauri: "Period", uiSdk: "." },
	quote: { tauri: "Quote", uiSdk: "'" },
	"'": { tauri: "Quote", uiSdk: "'" },
	semicolon: { tauri: "Semicolon", uiSdk: ";" },
	";": { tauri: "Semicolon", uiSdk: ";" },
	slash: { tauri: "Slash", uiSdk: "/" },
	"/": { tauri: "Slash", uiSdk: "/" },

	// Numpad
	numpadadd: { tauri: "NumpadAdd", uiSdk: "numpadadd" },
	numadd: { tauri: "NumpadAdd", uiSdk: "numpadadd" },
	numpaddecimal: { tauri: "NumpadDecimal", uiSdk: "numpaddecimal" },
	numdecimal: { tauri: "NumpadDecimal", uiSdk: "numpaddecimal" },
	numpaddivide: { tauri: "NumpadDivide", uiSdk: "numpaddivide" },
	numdivide: { tauri: "NumpadDivide", uiSdk: "numpaddivide" },
	numpadenter: { tauri: "NumpadEnter", uiSdk: "numpadenter" },
	numenter: { tauri: "NumpadEnter", uiSdk: "numpadenter" },
	numpadequal: { tauri: "NumpadEqual", uiSdk: "numpadequal" },
	numequal: { tauri: "NumpadEqual", uiSdk: "numpadequal" },
	numpadmultiply: { tauri: "NumpadMultiply", uiSdk: "numpadmultiply" },
	nummultiply: { tauri: "NumpadMultiply", uiSdk: "numpadmultiply" },
	numpadsubtract: { tauri: "NumpadSubtract", uiSdk: "numpadsubtract" },
	numsubtract: { tauri: "NumpadSubtract", uiSdk: "numpadsubtract" },

	// Media / volume keys (safe without modifiers)
	audiovolumedown: { tauri: "AudioVolumeDown", uiSdk: "audiovolumedown", standalone: true },
	volumedown: { tauri: "AudioVolumeDown", uiSdk: "audiovolumedown", standalone: true },
	audiovolumeup: { tauri: "AudioVolumeUp", uiSdk: "audiovolumeup", standalone: true },
	volumeup: { tauri: "AudioVolumeUp", uiSdk: "audiovolumeup", standalone: true },
	audiovolumemute: { tauri: "AudioVolumeMute", uiSdk: "audiovolumemute", standalone: true },
	volumemute: { tauri: "AudioVolumeMute", uiSdk: "audiovolumemute", standalone: true },
	mediaplay: { tauri: "MediaPlay", uiSdk: "mediaplay", standalone: true },
	mediapause: { tauri: "MediaPause", uiSdk: "mediapause", standalone: true },
	mediaplaypause: { tauri: "MediaPlayPause", uiSdk: "mediaplaypause", standalone: true },
	mediastop: { tauri: "MediaStop", uiSdk: "mediastop", standalone: true },
	mediatracknext: { tauri: "MediaTrackNext", uiSdk: "mediatracknext", standalone: true },
	mediatrackprevious: {
		tauri: "MediaTrackPrevious",
		uiSdk: "mediatrackprevious",
		standalone: true,
	},
	mediatrackprev: { tauri: "MediaTrackPrevious", uiSdk: "mediatrackprevious", standalone: true },
};

function unwrapPhysicalToken(token: string): string {
	if (token.length >= 3 && token.startsWith("[") && token.endsWith("]")) {
		return token.slice(1, -1);
	}
	return token;
}

// US characters of the positions global-hotkey turns into a US virtual key or keysym. Backquote and
// Quote are absent: UK keyboards swap their virtual keys, and X11 looks Quote up as a curly quote.
const US_PUNCTUATION: Record<string, string> = {
	BracketLeft: "[{",
	BracketRight: "]}",
	Backslash: "\\|",
	Semicolon: ";:",
	Slash: "/?",
	Comma: "<",
	Period: ">",
	Minus: "_",
	Equal: "+",
};

/** Whether Windows and X11 would register the key that was pressed, whatever the keyboard layout. */
function registersPressedKey(physical: string, key: string): boolean {
	return (
		// These virtual keys and keysyms follow the typed character.
		/^[a-z0-9,.=-]$/i.test(key) ||
		US_PUNCTUATION[physical]?.includes(key) ||
		// Cyrillic, Greek and other letters keep the Latin letter of their position.
		(/^[A-Z]$/.test(physical) && /^\p{L}$/u.test(key))
	);
}

// Save both the US position and the typed key when they differ, e.g.
// [KeyQ:A] and [KeyM:Comma] on AZERTY. Named tokens keep separators unambiguous.
// Returns null for a key that would register another one.
export function recordedShortcut(
	chord: string,
	key: string,
	platform: HotkeyPlatform = detectPlatform(),
): string | null {
	const code = /\[([a-z]+)\]$/i.exec(chord)?.[1];
	const physical = code ? resolvePhysicalKey(code) : null;
	if (physical?.uiSdk.length !== 1) return chord;
	if (platform !== "mac" && !registersPressedKey(physical.tauri, key)) return null;
	const typed = key.length === 1 ? resolvePhysicalKey(key) : null;
	if (!typed || typed.tauri === physical.tauri) return chord;
	return chord.replace(`[${code}]`, `[${code}:${typed.tauri}]`);
}

function resolveKeyMapping(rawToken: string, platform: HotkeyPlatform): KeyMapping | null {
	const labeled = /^\[([a-z]+):([a-z0-9]+)\]$/i.exec(rawToken);
	const physical = resolvePhysicalKey(labeled?.[1] ?? unwrapPhysicalToken(rawToken));
	if (!physical) return null;
	// Windows maps both keys to VK_RETURN and X11 has no keypad Enter binding.
	if (physical.tauri === "NumpadEnter" && !labeled) {
		if (platform === "linux") return null;
		if (platform === "windows") return KEY_MAPPINGS.enter;
	}
	// They would register E on Windows and F1 on X11.
	if (physical.tauri === "NumpadEqual" && platform === "windows") return null;
	if (physical.tauri === "NumLock" && platform === "linux") return null;
	if (!labeled) return physical;
	const typed = resolvePhysicalKey(labeled[2]);
	if (physical.uiSdk.length !== 1 || typed?.uiSdk.length !== 1) return null;
	// macOS registers hardware positions, Windows and X11 use virtual keys / symbols.
	return platform === "mac" ? { ...physical, uiSdk: typed.uiSdk } : typed;
}

function resolvePhysicalKey(token: string): KeyMapping | null {
	const lower = token.toLowerCase();

	const mapped = KEY_MAPPINGS[lower];
	if (mapped?.uiSdk) return mapped;

	// Letters: A-Z or KeyA-KeyZ
	const letterMatch = /^(?:key)?([a-z])$/i.exec(token);
	if (letterMatch) {
		const upper = letterMatch[1].toUpperCase();
		return { tauri: upper, uiSdk: upper.toLowerCase() };
	}

	// Digits: 0-9 or Digit0-Digit9
	const digitMatch = /^(?:digit)?([0-9])$/i.exec(token);
	if (digitMatch) {
		return { tauri: digitMatch[1], uiSdk: digitMatch[1] };
	}

	// Numpad digits: Numpad0-Numpad9 / Num0-Num9
	const numpadDigitMatch = /^num(?:pad)?([0-9])$/i.exec(token);
	if (numpadDigitMatch) {
		return { tauri: `Numpad${numpadDigitMatch[1]}`, uiSdk: `numpad${numpadDigitMatch[1]}` };
	}

	// Function keys: F1-F24 (safe without modifiers)
	const fnMatch = /^f([1-9]|1[0-9]|2[0-4])$/i.exec(token);
	if (fnMatch) {
		return { tauri: `F${fnMatch[1]}`, uiSdk: `f${fnMatch[1]}`, standalone: true };
	}

	return null;
}

function parseOverlayShortcut(
	shortcut: string | null | undefined,
	platform: HotkeyPlatform = detectPlatform(),
): ParsedOverlayShortcut | null {
	if (typeof shortcut !== "string") return null;
	const trimmed = shortcut.trim();
	if (!trimmed) return null;

	const rawTokens = trimmed.split("+");
	const modifierSet = new Set<CanonicalShortcutModifier>();
	let keyMapping: KeyMapping | null = null;

	for (const raw of rawTokens) {
		const token = raw.trim();
		if (!token) return null;
		const mod = MODIFIER_ALIASES[token.toLowerCase()];
		if (mod) {
			modifierSet.add(mod);
			continue;
		}
		if (keyMapping !== null) {
			// Only one non-modifier key per chord is valid.
			return null;
		}
		keyMapping = resolveKeyMapping(token, platform);
		if (!keyMapping) return null;
	}

	if (!keyMapping) return null;

	const modifiers = MODIFIER_ORDER.filter((mod) => modifierSet.has(mod));
	return {
		modifiers,
		tauriKey: keyMapping.tauri,
		uiSdkKey: keyMapping.uiSdk,
		standaloneAllowed: keyMapping.standalone === true,
	};
}

/** Converts a stored hotkey (e.g. `Mod+Shift+ArrowRight`) to a Tauri `global-hotkey` accelerator (`CommandOrControl+Shift+Right`). */
export function toTauriAccelerator(
	shortcut: string | null | undefined,
	platform: HotkeyPlatform = detectPlatform(),
): string | null {
	const parsed = parseOverlayShortcut(shortcut, platform);
	if (!parsed) return null;
	return [...parsed.modifiers.map((mod) => TAURI_MODIFIER_MAP[mod]), parsed.tauriKey].join("+");
}

/** Converts a stored hotkey (e.g. `Mod+Shift+ArrowRight`) to `@ui-sdk/react/shortcuts` syntax (`mod+shift+arrowright`). */
export function toUiSdkShortcut(
	shortcut: string | null | undefined,
	platform: HotkeyPlatform = detectPlatform(),
): string | null {
	const parsed = parseOverlayShortcut(shortcut, platform);
	if (!parsed) return null;
	return [...parsed.modifiers.map((mod) => UISDK_MODIFIER_MAP[mod]), parsed.uiSdkKey].join("+");
}

/** Canonical comparison key so equivalent spellings (e.g. `Mod+Shift+Right` and `CommandOrControl+Shift+ArrowRight`) match. */
export function normalizeShortcutKey(
	shortcut: string | null | undefined,
	platform: HotkeyPlatform = detectPlatform(),
): string | null {
	return toTauriAccelerator(shortcut, platform)?.toLowerCase() ?? null;
}

/**
 * True when a chord has a modifier that never types, so a global shortcut cannot hijack typing.
 * On macOS, Option types characters such as `{` or `@`.
 */
function hasGlobalModifier(
	modifiers: readonly CanonicalShortcutModifier[],
	platform: HotkeyPlatform,
): boolean {
	return modifiers.some((mod) => mod !== "Shift" && !(platform === "mac" && mod === "Alt"));
}

export function validateOverlayShortcut(
	shortcut: string | null | undefined,
	action: OverlayShortcutAction,
	currentShortcuts: OverlayShortcuts,
	platform: HotkeyPlatform = detectPlatform(),
): ShortcutValidationResult {
	const parsed = parseOverlayShortcut(shortcut, platform);
	if (!parsed) {
		return { ok: false, code: "unsupported_key" };
	}

	const typedKeys = toUiSdkShortcut(shortcut, platform)?.replace(/^ctrl\+/, "mod+");
	if (typedKeys && RESERVED_SHORTCUTS.includes(typedKeys)) {
		return { ok: false, code: "reserved" };
	}

	if (!parsed.standaloneAllowed && !hasGlobalModifier(parsed.modifiers, platform)) {
		return { ok: false, code: "modifier_required" };
	}

	const accelerator = [
		...parsed.modifiers.map((mod) => TAURI_MODIFIER_MAP[mod]),
		parsed.tauriKey,
	].join("+");
	const candidateKey = accelerator.toLowerCase();

	for (const otherAction of OVERLAY_SHORTCUT_ACTIONS) {
		if (otherAction === action) continue;
		const existing = normalizeShortcutKey(currentShortcuts[otherAction], platform);
		if (existing && existing === candidateKey) {
			return { ok: false, code: "duplicate", conflictAction: otherAction };
		}
	}

	return { ok: true, accelerator };
}

export function areOverlayShortcutsEqual(a: OverlayShortcuts, b: OverlayShortcuts): boolean {
	for (const action of OVERLAY_SHORTCUT_ACTIONS) {
		if (a[action] !== b[action]) return false;
	}
	return true;
}
