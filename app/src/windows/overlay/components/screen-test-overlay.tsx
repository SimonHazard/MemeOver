import { isTauri } from "@tauri-apps/api/core";
import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useEffect, useMemo, useState } from "react";
import {
	type ActiveScreenTest,
	applyScreenTestStop,
	applyScreenTestUpdate,
	expireScreenTest,
	INITIAL_SCREEN_TEST_RECEIVER_STATE,
	OVERLAY_SCREEN_TEST_READY,
	OVERLAY_SCREEN_TEST_STOP,
	OVERLAY_SCREEN_TEST_UPDATE,
	parseScreenTestStop,
	parseScreenTestUpdate,
	SCREEN_TEST_TTL_MS,
	type ScreenTestReceiverState,
	shouldShowScreenTest,
} from "@/shared/screen-test";
import { useAppStore } from "@/shared/store";
import { MediaPopup } from "./media-popup";

const noop = () => {};

interface OverlayScreenTestSubscriptionOptions {
	onChange: (active: ActiveScreenTest | null) => void;
	ttlMs?: number;
	setTimeout?: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
	clearTimeout?: (id: ReturnType<typeof setTimeout>) => void;
}

/**
 * Subscribes the desktop overlay to temporary screen-test events and enforces TTL expiration
 * so a crashed or frozen settings window can never leave a sample stuck on screen.
 */
export function subscribeOverlayScreenTest({
	onChange,
	ttlMs = SCREEN_TEST_TTL_MS,
	setTimeout: scheduleTimeout = (cb, ms) => globalThis.setTimeout(cb, ms),
	clearTimeout: cancelTimeout = (id) => globalThis.clearTimeout(id),
}: OverlayScreenTestSubscriptionOptions): () => void {
	if (!isTauri()) return noop;

	let disposed = false;
	let state: ScreenTestReceiverState = INITIAL_SCREEN_TEST_RECEIVER_STATE;
	let lastVisualSignature: string | null = null;
	let ttlTimer: ReturnType<typeof setTimeout> | null = null;
	const stops: UnlistenFn[] = [];

	function clearTtl() {
		if (ttlTimer !== null) {
			cancelTimeout(ttlTimer);
			ttlTimer = null;
		}
	}

	function armTtl(sessionId: string, seq: number) {
		clearTtl();
		ttlTimer = scheduleTimeout(() => {
			ttlTimer = null;
			if (disposed) return;
			const next = expireScreenTest(state, sessionId, seq);
			if (next === state) return;
			state = next;
			lastVisualSignature = null;
			onChange(state.active);
		}, ttlMs);
	}

	function handleUpdate(raw: unknown) {
		if (disposed) return;
		const parsed = parseScreenTestUpdate(raw);
		if (!parsed) return;
		const result = applyScreenTestUpdate(state, parsed);
		if (!result.accepted || !result.state.active) return;
		state = result.state;
		const active = result.state.active;
		armTtl(active.sessionId, active.seq);
		const visualSignature = JSON.stringify([
			active.sessionId,
			active.replayKey,
			active.profile,
			active.item,
		]);
		if (visualSignature !== lastVisualSignature) {
			lastVisualSignature = visualSignature;
			onChange(active);
		}
	}

	function handleStop(raw: unknown) {
		if (disposed) return;
		const prevActive = state.active;
		state = applyScreenTestStop(state, parseScreenTestStop(raw));
		if (state.active === null) {
			clearTtl();
			lastVisualSignature = null;
		}
		if (prevActive !== state.active) onChange(state.active);
	}

	void Promise.all([
		listen<unknown>(OVERLAY_SCREEN_TEST_UPDATE, ({ payload }) => handleUpdate(payload)),
		listen<unknown>(OVERLAY_SCREEN_TEST_STOP, ({ payload }) => handleStop(payload)),
	])
		.then((unlistens) => {
			if (disposed) {
				for (const stop of unlistens) stop();
				return;
			}
			stops.push(...unlistens);
			// Ask an already-active editor to resync immediately (e.g. after reload_overlay).
			void emit(OVERLAY_SCREEN_TEST_READY).catch((err) => {
				console.warn("[ScreenTest] Could not announce overlay readiness:", err);
			});
		})
		.catch((err) => {
			console.warn("[ScreenTest] Could not subscribe to screen test events:", err);
		});

	return () => {
		disposed = true;
		clearTtl();
		for (const stop of stops) stop();
		stops.length = 0;
	};
}

interface ScreenTestOverlayProps {
	muted: boolean;
	playbackEnabled: boolean;
}

/**
 * Desktop-only temporary preview layer. Reuses `MediaPopup` directly without touching
 * the live queue, WebSocket, history logger, or browser source (OBS).
 */
export function ScreenTestOverlay({ muted, playbackEnabled }: ScreenTestOverlayProps) {
	const [active, setActive] = useState<ActiveScreenTest | null>(null);
	const baseSettings = useAppStore((s) => s.settings);
	const overlayHealth = useAppStore((s) => s.overlayHealth);
	const isDisplaying = useAppStore((s) => s.isDisplaying);
	const localPaused = useAppStore((s) => s.localPaused);
	const queueLength = useAppStore((s) => s.queue.length);

	useEffect(() => subscribeOverlayScreenTest({ onChange: setActive }), []);

	const effectiveSettings = useMemo(
		() => (active ? { ...baseSettings, ...active.profile } : baseSettings),
		[baseSettings, active],
	);

	const visible = shouldShowScreenTest({
		active,
		overlayHealth,
		isDisplaying,
		playbackEnabled,
		localPaused,
		queueLength,
	});

	if (!visible || !active) return null;

	return (
		<div data-screen-test="active">
			<MediaPopup
				current={active.item}
				isVisible
				settings={effectiveSettings}
				onExitComplete={noop}
				onVideoEnd={noop}
				startTimer={noop}
				onMediaError={noop}
				muted={muted}
			/>
		</div>
	);
}
