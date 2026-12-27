import { useCallback, useEffect, useRef, useState } from "react";
import { toQueueItemSummary } from "@/shared/helpers";
import { useAppStore } from "@/shared/store";
import type { DisplayQueueItem } from "@/shared/types";

import {
	type DisplayTimerReason,
	displayTimerMs,
	EXIT_RECOVERY_MS,
	isSkipRequest,
	itemToPreload,
	safetyDelayMs,
	shouldArmDisplayTimer,
	shouldDequeue,
	shouldStartEarly,
} from "./media-display-decisions";

const EARLY_START_POLL_MS = 250;

/**
 * The players on screen. One still loading for its turn never plays, and `pause()` would stop the
 * `autoplay` attribute it gets later from starting it.
 */
const playersOnScreen = () =>
	document.querySelectorAll<HTMLMediaElement>(":is(video, audio):not([data-preload] *)");

// ─── Hook ─────────────────────────────────────────────────────────────────────

interface UseMediaDisplayReturn {
	current: DisplayQueueItem | null;
	/** The next item, to load out of sight. */
	preload: DisplayQueueItem | null;
	/** Call when the current item no longer needs the connection. */
	onLoaded: () => void;
	onPreloadError: (queueId: string) => void;
	isVisible: boolean;
	/** Call when the exit animation has fully completed */
	onExitComplete: () => void;
	/** Call when a video/audio reaches its natural end */
	onVideoEnd: () => void;
	/** Start the display timer. Idempotent — safe to call multiple times. */
	startTimer: () => void;
	/** Skip the current item immediately (called when media fails to load). */
	onMediaError: () => void;
}

export function useMediaDisplay(playbackEnabled = true): UseMediaDisplayReturn {
	// Granular selectors — avoids re-rendering on unrelated store changes
	const queue = useAppStore((s) => s.queue);
	const dequeue = useAppStore((s) => s.dequeue);
	const setCurrentAuthorId = useAppStore((s) => s.setCurrentAuthorId);
	const setCurrentTwitchItem = useAppStore((s) => s.setCurrentTwitchItem);
	const setCurrentPlayback = useAppStore((s) => s.setCurrentPlayback);
	const setIsDisplaying = useAppStore((s) => s.setIsDisplaying);
	const localPaused = useAppStore((s) => s.localPaused);
	const duration = useAppStore((s) => s.settings.duration);
	const syncMediaDuration = useAppStore((s) => s.settings.syncMediaDuration);
	const overlayHealth = useAppStore((s) => s.overlayHealth);
	const canDisplay = playbackEnabled && overlayHealth !== "closed";

	const [current, setCurrent] = useState<DisplayQueueItem | null>(null);
	const [isVisible, setIsVisible] = useState(false);
	const [loadedId, setLoadedId] = useState<string | null>(null);
	const [failedId, setFailedId] = useState<string | null>(null);
	const preloadingIdRef = useRef<string | null>(null);
	const preload = canDisplay
		? itemToPreload(queue, { current, loadedId, preloadingId: preloadingIdRef.current, failedId })
		: null;
	preloadingIdRef.current = preload?.queueId ?? null;

	// Primary display timer
	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const timerReasonRef = useRef<DisplayTimerReason | null>(null);
	const timerDeadlineRef = useRef<number | null>(null);
	const pausedRemainingMsRef = useRef<number | null>(null);
	const localPausedRef = useRef(localPaused);
	localPausedRef.current = localPaused;
	// Safety fallback timer (arms a normal-duration timer if onLoad/onPlay never fires)
	const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	// Stable refs so startTimer can always read current values without being recreated
	const durationRef = useRef(duration);
	durationRef.current = duration;

	const syncMediaDurationRef = useRef(syncMediaDuration);
	syncMediaDurationRef.current = syncMediaDuration;

	// Tracks the current item without triggering useCallback recreation
	const currentRef = useRef(current);
	currentRef.current = current;

	const hide = useCallback(() => {
		if (timerRef.current !== null) {
			clearTimeout(timerRef.current);
			timerRef.current = null;
		}
		timerReasonRef.current = null;
		timerDeadlineRef.current = null;
		pausedRemainingMsRef.current = null;
		if (safetyTimerRef.current !== null) {
			clearTimeout(safetyTimerRef.current);
			safetyTimerRef.current = null;
		}
		setIsVisible(false);
	}, []);

	// Idempotent, except when synced playback replaces its stalled-media fallback.
	// Cancels the safety timer the moment the real one starts.
	// Synced video/audio normally ends naturally, with a cap if `ended` never fires.
	const armTimer = useCallback(
		(reason: DisplayTimerReason) => {
			const item = currentRef.current;
			const synced = !shouldArmDisplayTimer(item, syncMediaDurationRef.current);
			if (timerRef.current !== null || pausedRemainingMsRef.current !== null) {
				// Synced media that finally starts playing replaces the stalled-media fallback.
				if (!(synced && reason === "started" && timerReasonRef.current === "fallback")) return;
				if (timerRef.current !== null) {
					clearTimeout(timerRef.current);
					timerRef.current = null;
				}
				timerDeadlineRef.current = null;
				pausedRemainingMsRef.current = null;
			}
			if (safetyTimerRef.current !== null) {
				clearTimeout(safetyTimerRef.current);
				safetyTimerRef.current = null;
			}
			timerReasonRef.current = reason;
			const delayMs = displayTimerMs(
				item,
				{ duration: durationRef.current, syncMediaDuration: syncMediaDurationRef.current },
				reason,
			);
			if (localPausedRef.current) {
				pausedRemainingMsRef.current = delayMs;
				return;
			}
			timerDeadlineRef.current = Date.now() + delayMs;
			timerRef.current = setTimeout(hide, delayMs);
		},
		[hide],
	);
	// DOM handlers pass an event argument, which must not become the timer reason.
	const startTimer = useCallback(() => armTimer("started"), [armTimer]);
	const onLoaded = useCallback(() => setLoadedId(currentRef.current?.queueId ?? null), []);

	// `autoplay` waits until the whole file is expected to play through. On a slow connection, a heavy
	// video would stay a still image until it leaves, with seconds of it already downloaded.
	const startEarly = useCallback(() => {
		// There is no deadline while paused, nor once the item leaves.
		if (
			timerDeadlineRef.current === null ||
			!shouldArmDisplayTimer(currentRef.current, syncMediaDurationRef.current)
		)
			return;
		const leftMs = timerDeadlineRef.current - Date.now();
		document.querySelectorAll<HTMLMediaElement>(":is(video, audio)[autoplay]").forEach((player) => {
			if (shouldStartEarly(player, leftMs)) void player.play().catch(() => {});
		});
	}, []);

	// Skip the broken item — immediately triggers hide → onExitComplete → next
	const onMediaError = useCallback(() => {
		console.warn("[MediaDisplay] Media failed to load, skipping item");
		hide();
	}, [hide]);

	const skipVersion = useAppStore((s) => s.skipVersion);

	useEffect(() => {
		if (!isSkipRequest(skipVersion)) return; // initial mount — not a real skip
		hide();
	}, [skipVersion, hide]);

	useEffect(() => {
		if (!canDisplay) {
			for (const player of playersOnScreen()) player.pause();
			setCurrent(null);
			hide();
		}
	}, [canDisplay, hide]);

	// Pause/resume active video/audio elements and suspend/restore the display timer.
	useEffect(() => {
		if (localPaused) {
			for (const player of playersOnScreen()) player.pause();
			if (timerRef.current !== null && timerDeadlineRef.current !== null) {
				clearTimeout(timerRef.current);
				timerRef.current = null;
				pausedRemainingMsRef.current = Math.max(100, timerDeadlineRef.current - Date.now());
				timerDeadlineRef.current = null;
			}
			return;
		}
		if (!canDisplay) return;
		for (const player of playersOnScreen()) void player.play().catch(() => {});
		if (pausedRemainingMsRef.current !== null && currentRef.current !== null) {
			const remaining = pausedRemainingMsRef.current;
			pausedRemainingMsRef.current = null;
			timerDeadlineRef.current = Date.now() + remaining;
			timerRef.current = setTimeout(hide, remaining);
		}
	}, [localPaused, canDisplay, hide]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: setIsDisplaying is a stable Zustand setter — omitted from deps intentionally
	useEffect(() => {
		setIsDisplaying(current !== null);
		setCurrentPlayback(current ? toQueueItemSummary(current) : null);
		setCurrentAuthorId(
			current?.type === "MEDIA" && current.anonymous ? "secret" : (current?.author_id ?? null),
		);
		setCurrentTwitchItem(current?.origin === "twitch" ? current : null);
	}, [current, setCurrentAuthorId, setCurrentTwitchItem, setCurrentPlayback]);

	// Admit the current queue head immediately. A guild pause empties the queue and drops
	// server events upstream, so only explicit history replays can be admitted while paused.
	useEffect(() => {
		if (!canDisplay || localPaused || !shouldDequeue(current, queue.length)) return;
		// A skip may have dropped the head since this render: show what `dequeue` will remove.
		const next = useAppStore.getState().queue[0];
		if (!next) return;
		dequeue();
		// Media that loads during its exit animation arms a timer the next item must not inherit.
		hide();
		currentRef.current = next;
		setCurrent(next);
		setIsVisible(true);
	}, [queue, current, dequeue, canDisplay, localPaused, hide]);

	// Text has no load or play event, so its fallback starts the timer immediately.
	useEffect(() => {
		if (current === null) return;

		let earlyStartPoll: ReturnType<typeof setInterval> | undefined;
		const delay = safetyDelayMs(current);
		safetyTimerRef.current = setTimeout(() => {
			safetyTimerRef.current = null;
			armTimer("fallback");
			if (current.type !== "MEDIA") return;
			// The display time now runs without the media: start it with what it has.
			startEarly();
			earlyStartPoll = setInterval(startEarly, EARLY_START_POLL_MS);
		}, delay);

		return () => {
			clearInterval(earlyStartPoll);
			if (safetyTimerRef.current !== null) {
				clearTimeout(safetyTimerRef.current);
				safetyTimerRef.current = null;
			}
		};
	}, [current, armTimer, startEarly]);

	// Advance the queue even if the exit animation never calls onExitComplete.
	useEffect(() => {
		if (isVisible || current === null) return;

		const id = setTimeout(() => {
			console.warn("[MediaDisplay] onExitComplete did not fire — force-clearing current");
			setCurrent(null);
		}, EXIT_RECOVERY_MS);

		return () => clearTimeout(id);
	}, [isVisible, current]);

	// When the exit animation finishes, clear current → triggers next
	const onExitComplete = useCallback(() => {
		setCurrent(null);
	}, []);

	// Videos/audio can end early — immediately trigger the hide
	const onVideoEnd = useCallback(() => {
		hide();
	}, [hide]);

	return {
		current,
		preload,
		onLoaded,
		onPreloadError: setFailedId,
		isVisible,
		onExitComplete,
		onVideoEnd,
		startTimer,
		onMediaError,
	};
}
