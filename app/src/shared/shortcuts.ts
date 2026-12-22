import { isTauri } from "@tauri-apps/api/core";
import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { register, unregisterAll } from "@tauri-apps/plugin-global-shortcut";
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
import { areOverlayShortcutsEqual, validateOverlayShortcut } from "./shortcut-format";
import { useAppStore } from "./store";
import { setDesktopOverlayMuted } from "./stream-controls";
import {
	DEFAULT_OVERLAY_SHORTCUTS,
	OVERLAY_SHORTCUT_ACTIONS,
	type OverlayShortcutAction,
	type OverlayShortcuts,
	type Settings,
} from "./types";

const SHORTCUT_PRESSED_FEEDBACK_MS = 150;

export interface ShortcutRegistrationError {
	code: "conflict_os" | "conflict_internal" | "invalid";
}

type ShortcutRegistrationErrors = Partial<Record<OverlayShortcutAction, ShortcutRegistrationError>>;

/** Registration errors returned by Tauri / OS per action, displayed inline in the UI. */
export const useShortcutRuntimeStore = create<{ errors: ShortcutRegistrationErrors }>(() => ({
	errors: {},
}));

// ─── Shortcut trigger feedback ────────────────────────────────────────────────

const triggerListeners = new Set<(action: OverlayShortcutAction) => void>();

/**
 * Returns `true` for ~150 ms whenever `action` is triggered by a keyboard shortcut
 * so matching Dock buttons can set `data-pressed` without losing it to a React re-render.
 */
export function useShortcutPressed(action: OverlayShortcutAction): boolean {
	const [pressed, setPressed] = useState(false);

	useEffect(() => {
		let timeout: ReturnType<typeof setTimeout> | null = null;
		const onTriggered = (triggered: OverlayShortcutAction) => {
			if (triggered !== action) return;
			setPressed(true);
			if (timeout) clearTimeout(timeout);
			timeout = setTimeout(() => {
				setPressed(false);
				timeout = null;
			}, SHORTCUT_PRESSED_FEEDBACK_MS);
		};
		triggerListeners.add(onTriggered);
		return () => {
			triggerListeners.delete(onTriggered);
			if (timeout) clearTimeout(timeout);
		};
	}, [action]);

	return pressed;
}

// ─── Action execution ─────────────────────────────────────────────────────────

async function executeShortcutAction(action: OverlayShortcutAction): Promise<void> {
	void emit("shortcut-triggered", action);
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
			// Reloading a hidden overlay would show it again.
			if (useAppStore.getState().overlayHealth === "alive") await reloadOverlay();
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

// Both reload the page, which registers every shortcut again. On X11 the plugin deadlocks when a
// key event arrives meanwhile, so wait until the key is up.
const ON_RELEASE: readonly OverlayShortcutAction[] = ["toggleOverlayVisibility", "reloadOverlay"];

async function applyGlobalShortcuts(shortcuts: OverlayShortcuts): Promise<void> {
	try {
		await unregisterAll();
		globalShortcutsRegistered = false;
	} catch (err) {
		console.warn("[Shortcuts] Failed to unregister existing global shortcuts:", err);
	}

	const errors: ShortcutRegistrationErrors = {};
	const claimed: OverlayShortcuts = { ...DEFAULT_OVERLAY_SHORTCUTS };

	for (const action of OVERLAY_SHORTCUT_ACTIONS) {
		const raw = shortcuts[action];
		if (!raw) continue;

		const result = validateOverlayShortcut(raw, action, claimed);
		if (!result.ok) {
			errors[action] = { code: result.code === "duplicate" ? "conflict_internal" : "invalid" };
			continue;
		}

		const trigger = ON_RELEASE.includes(action) ? "Released" : "Pressed";
		try {
			await register(result.accelerator, (event) => {
				if (event.state !== trigger) return;
				void executeShortcutAction(action).catch((err) =>
					console.warn(`[Shortcuts] Action "${action}" failed:`, err),
				);
			});
			claimed[action] = raw;
			globalShortcutsRegistered = true;
		} catch (err) {
			console.warn(`[Shortcuts] Could not register "${result.accelerator}" for "${action}":`, err);
			errors[action] = { code: "conflict_os" };
		}
	}

	useShortcutRuntimeStore.setState({ errors });
	void emit("shortcuts-errors-changed", errors);
}

function syncGlobalShortcuts(shortcuts: OverlayShortcuts): Promise<void> {
	latestShortcuts = { ...shortcuts };
	return enqueueSync(async () => {
		if (pauseCount > 0) return;
		await applyGlobalShortcuts(latestShortcuts);
	});
}

export function pauseGlobalShortcuts(): Promise<void> {
	pauseCount += 1;
	if (!isGlobalShortcutsOwner) {
		if (pauseCount !== 1) return Promise.resolve();
		return emit("shortcuts-pause-requested").catch((err) => {
			console.warn("[Shortcuts] Failed to request global shortcut pause:", err);
		});
	}
	return enqueueSync(async () => {
		if (pauseCount === 0 || !globalShortcutsRegistered) return;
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
	if (!isGlobalShortcutsOwner) {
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

/**
 * Loads saved shortcuts and keeps Tauri global shortcuts synced across `settings-changed`.
 * Called only by the persistent desktop overlay (`desktop-background.ts`) so global hotkeys
 * remain active after the Settings window is closed and destroyed.
 */
export async function initGlobalShortcuts(): Promise<void> {
	if (isGlobalShortcutsOwner || !isTauri()) return;
	isGlobalShortcutsOwner = true;

	// Attach listeners before initial registration so early Settings requests are never missed.
	try {
		await listen<Settings>("settings-changed", (event) => {
			if (areOverlayShortcutsEqual(latestShortcuts, event.payload.shortcuts)) return;
			void syncGlobalShortcuts(event.payload.shortcuts);
		});
		await listen("shortcuts-pause-requested", () => {
			void pauseGlobalShortcuts();
		});
		await listen("shortcuts-resume-requested", () => {
			void resumeGlobalShortcuts();
		});
		await listen("shortcuts-force-resume", () => {
			if (pauseCount === 0) return;
			pauseCount = 1;
			void resumeGlobalShortcuts();
		});
		await listen("shortcuts-errors-requested", () => {
			void emit("shortcuts-errors-changed", useShortcutRuntimeStore.getState().errors);
		});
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
		listen<ShortcutRegistrationErrors>("shortcuts-errors-changed", (event) => {
			if (event.payload && typeof event.payload === "object") {
				useShortcutRuntimeStore.setState({ errors: event.payload });
			}
		}),
		listen<OverlayShortcutAction>("shortcut-triggered", (event) => {
			for (const listener of triggerListeners) listener(event.payload);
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
