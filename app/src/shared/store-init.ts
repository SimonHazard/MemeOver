import { isSessionRevocationCode, type SessionRevocationCode } from "@memeover/shared";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { toast } from "sonner";
import i18n from "@/i18n";
import memoFace from "@/windows/settings/assets/memo-face.svg";
import { toReplayItem } from "./history-expiry";
import { OVERLAY_SAMPLES, PLAY_OVERLAY_SAMPLE } from "./overlay-samples";
import { restoreOverlayMonitor } from "./overlay-window";
import { loadSettings } from "./settings";
import { useAppStore } from "./store";
import { desktopPlaybackEnabled } from "./stream-destination";
import type {
	BrowserSourceStartError,
	DisplayQueueItem,
	OverlayHealth,
	QueueItemSummary,
	QueueSnapshot,
	Settings,
	StagedUpdate,
	WsStatus,
} from "./types";
import { decideStatusToast, INITIAL_TOAST_TRACKER } from "./ws-status-toasts";

export function toQueueItemSummary(item: DisplayQueueItem): QueueItemSummary {
	const anonymous = item.type === "MEDIA" && item.anonymous === true;
	const authorName = anonymous ? "" : (item.author_display_name ?? item.author_username);
	const rawCaption = item.text?.trim();
	return {
		queueId: item.queueId,
		type: item.type,
		mediaType: item.type === "MEDIA" ? item.media_type : undefined,
		authorName,
		anonymous: anonymous || undefined,
		caption: rawCaption ? rawCaption.slice(0, 80) : undefined,
	};
}

function buildQueueSnapshot(): QueueSnapshot {
	const { currentPlayback, queue } = useAppStore.getState();
	return {
		current: currentPlayback,
		queue: queue.map(toQueueItemSummary),
	};
}

export async function initOverlayStore(): Promise<void> {
	// A reload discards the old player and its queue.
	void emit("queue-size-changed", 0);
	void emit("queue-snapshot-changed", { current: null, queue: [] } satisfies QueueSnapshot);
	void emit("local-pause-changed", false);
	void emit("overlay-displaying-changed", false);
	void emit("member-count-changed", 0);
	void emit("ws-features-changed", []);
	void emit("ws-join-error", null);
	void emit("guild-pause-changed", null);
	try {
		const settings = await loadSettings();
		useAppStore.getState().updateSettings(settings);
		// Restore overlay to the saved monitor before show() is called.
		// Must be awaited so the window is on the correct monitor when it becomes visible.
		if (settings.overlayMonitor) {
			await restoreOverlayMonitor(settings.overlayMonitor);
		}
	} catch (err) {
		console.warn("[Store] Could not load settings:", err);
	}

	await listen<Settings>("settings-changed", (event) => {
		useAppStore.getState().updateSettings(event.payload);
	});

	await listen("clear-queue", () => {
		useAppStore.getState().clearQueue();
	});

	await listen("skip-current", () => {
		useAppStore.getState().bumpSkip();
	});

	await listen<string>("remove-queue-item", (event) => {
		if (typeof event.payload === "string") {
			useAppStore.getState().removeQueueItem(event.payload);
		}
	});

	await listen("toggle-local-pause", () => {
		const state = useAppStore.getState();
		if (desktopPlaybackEnabled(state.settings) && state.overlayHealth !== "closed") {
			state.toggleLocalPaused();
		}
	});

	await listen("request-queue-snapshot", () => {
		void emit("queue-snapshot-changed", buildQueueSnapshot());
	});

	await listen<DisplayQueueItem>("replay-item", (event) => {
		if (!desktopPlaybackEnabled(useAppStore.getState().settings)) return;
		useAppStore
			.getState()
			.enqueue(toReplayItem(event.payload, crypto.randomUUID()), { isReplay: true });
	});

	// Track overlay visibility so the WS hook can discard messages while hidden.
	// Also flush the queue immediately on hide — items queued on an invisible
	// window would be consumed pointlessly and wiped on the next reload anyway.
	await listen<OverlayHealth>("overlay-health-changed", (event) => {
		useAppStore.getState().setOverlayHealth(event.payload);
		if (event.payload === "closed") {
			useAppStore.getState().clearQueue();
			useAppStore.getState().clearReactions();
			useAppStore.getState().setLocalPaused(false);
		}
	});

	await listen<unknown>(PLAY_OVERLAY_SAMPLE, ({ payload }) => {
		const { enqueue, overlayHealth, settings } = useAppStore.getState();
		if (overlayHealth === "closed" || !desktopPlaybackEnabled(settings)) return;
		const sample = OVERLAY_SAMPLES.find(({ id }) => id === payload);
		if (!sample) return;

		// Treat each bundled illustration as replayable media without a history entry.
		const sampleId = `memo-sample-${sample.id}`;
		enqueue(
			toReplayItem(
				{
					type: "MEDIA",
					media_type: "image",
					media_url: sample.image,
					anonymous: sample.id === "ghost",
					text: i18n.t("overlaySample.caption"),
					guild_id: "local",
					channel_id: "local",
					message_id: sampleId,
					author_id: "memo-sample",
					author_username: "Memo",
					author_avatar_url: memoFace,
					timestamp: Date.now(),
					queueId: sampleId,
				},
				crypto.randomUUID(),
			),
		);
	});

	useAppStore.subscribe((state, prevState) => {
		if (state.guildPausedUntil !== prevState.guildPausedUntil)
			void emit("guild-pause-changed", state.guildPausedUntil);
		if (state.queue.length !== prevState.queue.length) {
			void emit("queue-size-changed", state.queue.length);
		}
		if (state.isDisplaying !== prevState.isDisplaying) {
			void emit("overlay-displaying-changed", state.isDisplaying);
		}
		if (state.queue !== prevState.queue || state.currentPlayback !== prevState.currentPlayback) {
			void emit("queue-snapshot-changed", {
				current: state.currentPlayback,
				queue: state.queue.map(toQueueItemSummary),
			} satisfies QueueSnapshot);
		}
		if (state.localPaused !== prevState.localPaused) {
			void emit("local-pause-changed", state.localPaused);
		}
	});
}

export async function initSettingsStore(): Promise<void> {
	let tracker = INITIAL_TOAST_TRACKER;
	let hydrated = false;
	const seen = new Set<string>();
	const restore = new Map<string, (payload: unknown) => void>();
	// Subscribe first. A live value received during IPC takes precedence over its snapshot.
	function track<T>(name: string, apply: (payload: T) => void) {
		restore.set(name, (value) => apply(value as T));
		return listen<T>(name, ({ payload }) => {
			seen.add(name);
			apply(payload);
		});
	}
	const store = useAppStore.getState();
	await Promise.all([
		track<string | null>("ws-join-error", (lastJoinError) =>
			useAppStore.setState({ lastJoinError }),
		),
		track<string[]>("ws-features-changed", (serverFeatures) =>
			useAppStore.setState({ serverFeatures }),
		),
		track("guild-pause-changed", store.setGuildPausedUntil),
		track<SessionRevocationCode>("ws-session-revoked", (reason) => {
			if (!isSessionRevocationCode(reason)) return;
			store.setWsRevokedReason(reason);
			if (hydrated) toast.error(i18n.t("toast.sessionRevoked"));
		}),
		track<WsStatus>("ws-status-changed", (status) => {
			if (status === "connected") {
				store.setWsRevokedReason(null);
				seen.add("ws-session-revoked");
			}
			const decision = decideStatusToast(
				tracker,
				status,
				Boolean(useAppStore.getState().wsRevokedReason),
			);
			tracker = decision.next;
			store.setWsStatus(status);
			if (!hydrated) return;
			if (decision.toast === "connected") toast.success(i18n.t("toast.wsConnected"));
			else if (decision.toast === "error") toast.error(i18n.t("toast.wsError"));
		}),
		track("overlay-health-changed", store.setOverlayHealth),
		track<number>("queue-size-changed", (size) => {
			store.setQueueSize(size);
			if (size === 0) store.setQueuePreview([]);
		}),
		track<QueueSnapshot>("queue-snapshot-changed", (snapshot) => {
			if (!snapshot || !Array.isArray(snapshot.queue)) return;
			seen.add("queue-size-changed");
			seen.add("overlay-displaying-changed");
			useAppStore.setState({
				currentPlayback: snapshot.current ?? null,
				queuePreview: snapshot.queue,
				queueSize: snapshot.queue.length,
				isDisplaying: snapshot.current !== null,
			});
		}),
		track<boolean>("local-pause-changed", (paused) => store.setLocalPaused(Boolean(paused))),
		track("member-count-changed", store.setMemberCount),
		track<boolean>("overlay-displaying-changed", (displaying) => {
			store.setIsDisplaying(displaying);
			if (!displaying) store.setCurrentPlayback(null);
		}),
		track<boolean>("update-available", (available) =>
			store.setUpdateAvailable(available || !!useAppStore.getState().stagedUpdate),
		),
		track<StagedUpdate>("update-staged", store.setStagedUpdate),
		track<{ port: number | null; error: BrowserSourceStartError | null }>(
			"browser-source-status-changed",
			({ port, error }) =>
				useAppStore.setState({ browserSourceRunningPort: port, browserSourceError: error }),
		),
		track<boolean>("whats-new-dismissed", (whatsNewDismissed) =>
			useAppStore.setState({ whatsNewDismissed }),
		),
	]);
	try {
		const snapshot = await invoke<Record<string, unknown>>("settings_snapshot");
		for (const [name, apply] of restore)
			if (!seen.has(name) && name in snapshot) apply(snapshot[name]);
	} catch (error) {
		console.warn("[Settings] Could not restore runtime status", error);
	} finally {
		hydrated = true;
		void emit("request-queue-snapshot");
	}
}
