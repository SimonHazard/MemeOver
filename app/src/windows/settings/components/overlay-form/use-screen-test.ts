import { isTauri } from "@tauri-apps/api/core";
import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useEffect, useRef } from "react";
import {
	createScreenTestSender,
	OVERLAY_SCREEN_TEST_READY,
	OVERLAY_SCREEN_TEST_STOP,
	OVERLAY_SCREEN_TEST_UPDATE,
	type ScreenTestSender,
} from "@/shared/screen-test";
import type { DisplayQueueItem, Settings } from "@/shared/types";
import { settingsCloseRequests } from "../../settings-close";

interface ScreenTestBridge {
	sender: ScreenTestSender;
	cleanup: () => void;
}

/**
 * Connects a screen-test sender to Tauri events and settings-window lifecycle signals.
 * Stops immediately on close/hide/unload and resyncs when the overlay reloads or window refocuses.
 */
export function createTauriScreenTestBridge(): ScreenTestBridge | null {
	if (!isTauri()) return null;

	const sender = createScreenTestSender({
		emitUpdate: (payload) => emit(OVERLAY_SCREEN_TEST_UPDATE, payload),
		emitStop: (payload) => emit(OVERLAY_SCREEN_TEST_STOP, payload),
	});

	let disposed = false;
	let unlistenReady: UnlistenFn | null = null;

	const onSuspend = () => sender.suspend();
	const onResume = () => sender.resume();

	settingsCloseRequests.addEventListener("closing", onSuspend);
	if (typeof window !== "undefined") {
		window.addEventListener("pagehide", onSuspend);
		window.addEventListener("beforeunload", onSuspend);
		window.addEventListener("focus", onResume);
	}

	void listen(OVERLAY_SCREEN_TEST_READY, () => {
		if (!disposed) sender.resync();
	})
		.then((stop) => {
			if (disposed) stop();
			else unlistenReady = stop;
		})
		.catch((err) => {
			console.warn("[ScreenTest] Could not listen for overlay readiness:", err);
		});

	return {
		sender,
		cleanup: () => {
			disposed = true;
			settingsCloseRequests.removeEventListener("closing", onSuspend);
			if (typeof window !== "undefined") {
				window.removeEventListener("pagehide", onSuspend);
				window.removeEventListener("beforeunload", onSuspend);
				window.removeEventListener("focus", onResume);
			}
			unlistenReady?.();
			unlistenReady = null;
			sender.dispose();
		},
	};
}

/**
 * Drives the temporary persistent screen test on the real desktop overlay window.
 * Sends only portable profile fields and the sanitized local sample item (never secrets),
 * rate-limits rapid edits with a guaranteed final update, replays on `replayKey` changes,
 * and stops reliably on disable, unmount, window close/hide, or settings crash (TTL).
 */
export function useScreenTest(
	settings: Settings,
	item: DisplayQueueItem,
	enabled: boolean,
	replayKey: number,
): void {
	const bridgeRef = useRef<ScreenTestBridge | null>(null);

	useEffect(() => {
		if (!enabled) return;
		const bridge = createTauriScreenTestBridge();
		bridgeRef.current = bridge;
		return () => {
			bridge?.cleanup();
			if (bridgeRef.current === bridge) {
				bridgeRef.current = null;
			}
		};
	}, [enabled]);

	useEffect(() => {
		bridgeRef.current?.sender.sync(settings, item, enabled, replayKey);
	}, [settings, item, enabled, replayKey]);
}
