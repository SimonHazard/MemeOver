import { detectPlatform } from "@tanstack/react-hotkeys";
import { isTauri } from "@tauri-apps/api/core";
import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { register, unregisterAll } from "@tauri-apps/plugin-global-shortcut";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import { useEffect, useState } from "react";
import { create } from "zustand";
import {
	clearQueue,
	quitOverlay,
	reloadOverlay,
	showOverlay,
	skipCurrentItem,
} from "./overlay-window";
import { loadSettings } from "./settings";
import {
	areOverlayShortcutsEqual,
	hasGlobalModifier,
	normalizeShortcutKey,
	parseOverlayShortcut,
	toTauriAccelerator,
	validateOverlayShortcut,
} from "./shortcut-format";
import { useAppStore } from "./store";
import { setDesktopOverlayMuted } from "./stream-controls";
import {
	DEFAULT_OVERLAY_SHORTCUTS,
	OVERLAY_SHORTCUT_ACTIONS,
	type OverlayShortcutAction,
	type OverlayShortcuts,
	type Settings,
} from "./types";

export {
	areOverlayShortcutsEqual,
	type CanonicalShortcutModifier,
	hasGlobalModifier,
	normalizeShortcutKey,
	type ParsedOverlayShortcut,
	parseOverlayShortcut,
	type ShortcutValidationError,
	type ShortcutValidationResult,
	toTauriAccelerator,
	toUiSdkShortcut,
	validateOverlayShortcut,
} from "./shortcut-format";
export {
	type OverlayShortcutHint,
	ShortcutKbd,
	type ShortcutKbdProps,
	useOverlayShortcutHint,
} from "./shortcut-kbd";

export const SHORTCUT_TRIGGERED_EVENT = "memeover:shortcut-triggered";
export const SHORTCUT_PRESSED_FEEDBACK_MS = 150;

export type ShortcutRegistrationErrorCode = "conflict_os" | "conflict_internal" | "invalid";

export interface ShortcutRegistrationError {
	code: ShortcutRegistrationErrorCode;
	accelerator?: string;
	detail?: string;
}

export interface ShortcutRuntimeState {
	/** Registration errors returned by Tauri / OS per action, displayed inline in the UI. */
	errors: Partial<Record<OverlayShortcutAction, ShortcutRegistrationError>>;
	/** True while global and in-app shortcuts are suspended (e.g. recording a new hotkey). */
	paused: boolean;
	/** Most recently triggered action, used for `data-pressed` visual feedback on Dock controls. */
	lastTriggered: { action: OverlayShortcutAction; at: number } | null;
}

export const useShortcutRuntimeStore = create<ShortcutRuntimeState>(() => ({
	errors: {},
	paused: false,
	lastTriggered: null,
}));

// ─── Shortcut trigger feedback ────────────────────────────────────────────────

type TriggerListener = (action: OverlayShortcutAction) => void;
const triggerListeners = new Set<TriggerListener>();

export function subscribeShortcutTriggered(listener: TriggerListener): () => void {
	triggerListeners.add(listener);
	return () => {
		triggerListeners.delete(listener);
	};
}

export function emitShortcutTriggered(action: OverlayShortcutAction): void {
	useShortcutRuntimeStore.setState({ lastTriggered: { action, at: Date.now() } });
	for (const listener of triggerListeners) {
		listener(action);
	}
	if (typeof window !== "undefined" && typeof CustomEvent === "function") {
		window.dispatchEvent(
			new CustomEvent<OverlayShortcutAction>(SHORTCUT_TRIGGERED_EVENT, { detail: action }),
		);
	}
}

/**
 * Returns `true` for ~150 ms whenever `action` is triggered by a keyboard shortcut
 * so matching Dock buttons can set `data-pressed` without losing it to a React re-render.
 */
export function useShortcutPressed(action: OverlayShortcutAction): boolean {
	const [pressed, setPressed] = useState(false);

	useEffect(() => {
		let timeout: ReturnType<typeof setTimeout> | null = null;
		const unsubscribe = subscribeShortcutTriggered((triggered) => {
			if (triggered !== action) return;
			setPressed(true);
			if (timeout) clearTimeout(timeout);
			timeout = setTimeout(() => {
				setPressed(false);
				timeout = null;
			}, SHORTCUT_PRESSED_FEEDBACK_MS);
		});
		return () => {
			unsubscribe();
			if (timeout) clearTimeout(timeout);
		};
	}, [action]);

	return pressed;
}

// ─── Action execution ─────────────────────────────────────────────────────────

export async function executeShortcutAction(action: OverlayShortcutAction): Promise<void> {
	emitShortcutTriggered(action);
	if (isGlobalShortcutsOwner && isTauri()) {
		void emit("shortcut-triggered", action);
	}
	switch (action) {
		case "skipCurrent":
			await skipCurrentItem();
			return;
		case "clearQueue":
			await clearQueue();
			return;
		case "toggleLocalPause":
			await emit("toggle-local-pause");
			return;
		case "toggleOverlayMute":
			await setDesktopOverlayMuted((s) => !s.desktopOverlayMuted);
			return;
		case "toggleOverlayVisibility":
			if (useAppStore.getState().overlayHealth === "alive") {
				await quitOverlay();
			} else {
				await showOverlay();
			}
			return;
		case "reloadOverlay":
			await reloadOverlay();
			return;
	}
}

// ─── Global Tauri shortcut synchronization ────────────────────────────────────

let latestShortcuts: OverlayShortcuts = { ...DEFAULT_OVERLAY_SHORTCUTS };
let pauseCount = 0;
let globalShortcutsRegistered = false;
let syncQueue: Promise<void> = Promise.resolve();
/** True only in the persistent overlay window that owns OS global shortcuts. */
let isGlobalShortcutsOwner = false;

function enqueueSync(work: () => Promise<void>): Promise<void> {
	const next = syncQueue.then(work);
	syncQueue = next.then(
		() => undefined,
		() => undefined,
	);
	return next;
}

async function applyGlobalShortcuts(shortcuts: OverlayShortcuts): Promise<void> {
	if (!isTauri() || !isGlobalShortcutsOwner) {
		useShortcutRuntimeStore.setState({ errors: {} });
		return;
	}

	try {
		await unregisterAll();
		globalShortcutsRegistered = false;
	} catch (err) {
		console.warn("[Shortcuts] Failed to unregister existing global shortcuts:", err);
	}

	const errors: Partial<Record<OverlayShortcutAction, ShortcutRegistrationError>> = {};
	const claimed = new Set<string>();

	for (const action of OVERLAY_SHORTCUT_ACTIONS) {
		const raw = shortcuts[action];
		if (!raw) continue;

		const parsed = parseOverlayShortcut(raw);
		const accelerator = toTauriAccelerator(raw);
		if (
			!parsed ||
			!accelerator ||
			(!parsed.standaloneAllowed && !hasGlobalModifier(parsed.modifiers))
		) {
			errors[action] = { code: "invalid", accelerator: accelerator ?? raw };
			continue;
		}

		const canonical = normalizeShortcutKey(raw);
		if (canonical && claimed.has(canonical)) {
			errors[action] = { code: "conflict_internal", accelerator };
			continue;
		}

		try {
			await register(accelerator, (event) => {
				if (event.state !== "Pressed") return;
				void executeShortcutAction(action).catch((err) =>
					console.warn(`[Shortcuts] Action "${action}" failed:`, err),
				);
			});
			if (canonical) claimed.add(canonical);
			globalShortcutsRegistered = true;
		} catch (err) {
			const detail = err instanceof Error ? err.message : String(err);
			console.warn(`[Shortcuts] Could not register "${accelerator}" for "${action}":`, err);
			errors[action] = { code: "conflict_os", accelerator, detail };
		}
	}

	useShortcutRuntimeStore.setState({ errors });
	void emit("shortcuts-errors-changed", errors);
}

export function syncGlobalShortcuts(shortcuts: OverlayShortcuts): Promise<void> {
	latestShortcuts = { ...shortcuts };
	if (isTauri() && !isGlobalShortcutsOwner) return Promise.resolve();
	return enqueueSync(async () => {
		if (pauseCount > 0) return;
		await applyGlobalShortcuts(latestShortcuts);
	});
}

export function pauseGlobalShortcuts(): Promise<void> {
	pauseCount += 1;
	useShortcutRuntimeStore.setState({ paused: true });
	if (isTauri() && !isGlobalShortcutsOwner) {
		if (pauseCount !== 1) return Promise.resolve();
		return emit("shortcuts-pause-requested").catch((err) => {
			console.warn("[Shortcuts] Failed to request global shortcut pause:", err);
		});
	}
	return enqueueSync(async () => {
		if (!isTauri() || !isGlobalShortcutsOwner || pauseCount === 0 || !globalShortcutsRegistered)
			return;
		try {
			await unregisterAll();
			globalShortcutsRegistered = false;
		} catch (err) {
			console.warn("[Shortcuts] Failed to pause global shortcuts:", err);
		}
	});
}

export function resumeGlobalShortcuts(): Promise<void> {
	if (pauseCount === 0) return Promise.resolve();
	pauseCount -= 1;
	if (pauseCount === 0) {
		useShortcutRuntimeStore.setState({ paused: false });
	}
	if (isTauri() && !isGlobalShortcutsOwner) {
		if (pauseCount > 0) return Promise.resolve();
		return emit("shortcuts-resume-requested").catch((err) => {
			console.warn("[Shortcuts] Failed to request global shortcut resume:", err);
		});
	}
	return enqueueSync(async () => {
		if (pauseCount > 0) return;
		await applyGlobalShortcuts(latestShortcuts);
	});
}

const initUnlistens: UnlistenFn[] = [];
let initialized = false;

/**
 * Loads saved shortcuts and keeps Tauri global shortcuts synced across `settings-changed`.
 * Called only by the persistent desktop overlay (`desktop-background.ts`) so global hotkeys
 * remain active after the Settings window is closed and destroyed.
 */
export async function initGlobalShortcuts(): Promise<void> {
	if (initialized || !isTauri()) return;
	initialized = true;
	isGlobalShortcutsOwner = true;

	// Attach listeners before initial registration so early Settings requests are never missed.
	try {
		initUnlistens.push(
			await listen<Settings>("settings-changed", (event) => {
				if (areOverlayShortcutsEqual(latestShortcuts, event.payload.shortcuts)) return;
				void syncGlobalShortcuts(event.payload.shortcuts);
			}),
			await listen("shortcuts-pause-requested", () => {
				void pauseGlobalShortcuts();
			}),
			await listen("shortcuts-resume-requested", () => {
				void resumeGlobalShortcuts();
			}),
			await listen("shortcuts-force-resume", () => {
				if (pauseCount === 0) return;
				pauseCount = 0;
				useShortcutRuntimeStore.setState({ paused: false });
				void enqueueSync(async () => {
					if (pauseCount > 0) return;
					await applyGlobalShortcuts(latestShortcuts);
				});
			}),
			await listen("shortcuts-errors-requested", () => {
				void emit("shortcuts-errors-changed", useShortcutRuntimeStore.getState().errors);
			}),
		);
	} catch (err) {
		console.warn("[Shortcuts] Could not listen for shortcut sync events:", err);
	}

	try {
		const settings = await loadSettings();
		await syncGlobalShortcuts(settings.shortcuts);
	} catch (err) {
		console.warn("[Shortcuts] Could not load initial shortcuts:", err);
	}
}

/**
 * Bridges global shortcut status, persisted shortcuts and trigger feedback into the
 * ephemeral Settings window. Returns a cleanup callback for unmount.
 */
export function initSettingsShortcutsBridge(): () => void {
	let disposed = false;
	const stops: UnlistenFn[] = [];

	void loadSettings()
		.then((settings) => {
			if (!disposed) {
				useAppStore.getState().updateSettings({ shortcuts: settings.shortcuts });
			}
		})
		.catch((err) => {
			console.warn("[Shortcuts] Could not hydrate shortcuts in settings:", err);
		});

	if (!isTauri()) {
		return () => {
			disposed = true;
		};
	}

	void Promise.all([
		listen<Settings>("settings-changed", (event) => {
			if (event.payload?.shortcuts) {
				useAppStore.getState().updateSettings({ shortcuts: event.payload.shortcuts });
			}
		}),
		listen<Partial<Record<OverlayShortcutAction, ShortcutRegistrationError>>>(
			"shortcuts-errors-changed",
			(event) => {
				if (event.payload && typeof event.payload === "object") {
					useShortcutRuntimeStore.setState({ errors: event.payload });
				}
			},
		),
		listen<OverlayShortcutAction>("shortcut-triggered", (event) => {
			if (OVERLAY_SHORTCUT_ACTIONS.includes(event.payload)) {
				emitShortcutTriggered(event.payload);
			}
		}),
	])
		.then((unlistens) => {
			if (disposed) {
				for (const stop of unlistens) stop();
				return;
			}
			stops.push(...unlistens);
			void emit("shortcuts-errors-requested");
		})
		.catch((err) => {
			console.warn("[Shortcuts] Could not connect settings shortcut bridge:", err);
		});

	return () => {
		disposed = true;
		for (const stop of stops) stop();
	};
}

export function teardownGlobalShortcuts(): void {
	for (const stop of initUnlistens) stop();
	initUnlistens.length = 0;
	initialized = false;
	isGlobalShortcutsOwner = false;
	globalShortcutsRegistered = false;
}

// ─── In-app shortcuts via @ui-sdk/react/shortcuts ─────────────────────────────

export interface UseInAppOverlayShortcutsOptions {
	/**
	 * Inside Tauri, global OS shortcuts already fire when the window is focused.
	 * In-app bindings therefore default to `!isTauri()` (browser preview/tests) to avoid double execution.
	 */
	enabled?: boolean;
}

/**
 * Registers the user's configured overlay shortcuts in-app using `@ui-sdk/react/shortcuts`.
 * Automatically suspended while a shortcut recorder is active.
 */
export function useInAppOverlayShortcuts(
	shortcuts: OverlayShortcuts,
	options?: UseInAppOverlayShortcutsOptions,
): void {
	const paused = useShortcutRuntimeStore((s) => s.paused);
	const enabled = (options?.enabled ?? !isTauri()) && !paused;

	// ui-sdk matches event.key ("Enter" for both keys). Register once per
	// modifier combination and route by event.code inside that binding.
	const platform = detectPlatform();
	const bindings = new Map<OverlayShortcutAction, string>();
	const enterActions = new Map<
		string,
		{ Enter?: OverlayShortcutAction; NumpadEnter?: OverlayShortcutAction }
	>();
	if (enabled) {
		for (const action of OVERLAY_SHORTCUT_ACTIONS) {
			const validation = validateOverlayShortcut(shortcuts[action], action, shortcuts, platform);
			if (!validation.ok) continue;
			const keys = validation.uiSdkKeys.replace(/\+numpadenter$/, "+enter");
			if (platform !== "windows" && keys.endsWith("+enter")) {
				const pair = enterActions.get(keys) ?? {};
				const code = validation.uiSdkKeys === keys ? "Enter" : "NumpadEnter";
				pair[code] = action;
				if (enterActions.has(keys)) continue;
				enterActions.set(keys, pair);
			}
			bindings.set(action, keys);
		}
	}

	const resolveKeys = (action: OverlayShortcutAction) => bindings.get(action) ?? null;
	const run = (binding: OverlayShortcutAction) => (event: KeyboardEvent) => {
		const keys = bindings.get(binding);
		if (!keys) return;
		const pair = enterActions.get(keys);
		const action = pair ? pair[event.code === "NumpadEnter" ? "NumpadEnter" : "Enter"] : binding;
		if (!action) return;
		void executeShortcutAction(action).catch((err) =>
			console.warn(`[Shortcuts] In-app action "${action}" failed:`, err),
		);
	};

	useShortcut(resolveKeys("skipCurrent"), run("skipCurrent"), {
		allowInInput: false,
		description: "Skip current media",
	});
	useShortcut(resolveKeys("clearQueue"), run("clearQueue"), {
		allowInInput: false,
		description: "Clear queue",
	});
	useShortcut(resolveKeys("toggleLocalPause"), run("toggleLocalPause"), {
		allowInInput: false,
		description: "Pause or resume overlay",
	});
	useShortcut(resolveKeys("toggleOverlayMute"), run("toggleOverlayMute"), {
		allowInInput: false,
		description: "Mute or unmute overlay",
	});
	useShortcut(resolveKeys("toggleOverlayVisibility"), run("toggleOverlayVisibility"), {
		allowInInput: false,
		description: "Show or hide overlay",
	});
	useShortcut(resolveKeys("reloadOverlay"), run("reloadOverlay"), {
		allowInInput: false,
		description: "Reload overlay",
	});
}
