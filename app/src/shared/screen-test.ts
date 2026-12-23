import { DISCORD_SNOWFLAKE_REGEX, MediaTypeSchema } from "@memeover/shared";
import { pickOverlayProfileSettings } from "./profile-settings";
import type { DisplayQueueItem, OverlayHealth, OverlayProfileSettings, Settings } from "./types";

// ─── Tauri event names ────────────────────────────────────────────────────────

export const OVERLAY_SCREEN_TEST_UPDATE = "overlay-screen-test-update";
export const OVERLAY_SCREEN_TEST_STOP = "overlay-screen-test-stop";
export const OVERLAY_SCREEN_TEST_READY = "overlay-screen-test-ready";

// ─── Timing constants ─────────────────────────────────────────────────────────

/** 20 Hz max update rate while dragging sliders, with a guaranteed final trailing update. */
export const SCREEN_TEST_THROTTLE_MS = 50;
/** Keep-alive interval while the editor screen test is active. */
export const SCREEN_TEST_HEARTBEAT_MS = 2_000;
/**
 * Receiver expires the test automatically if the settings window crashes or freezes. A window
 * minimized for a few minutes can have its timers slowed to one a minute, which must not expire it.
 */
export const SCREEN_TEST_TTL_MS = 90_000;

const MAX_SESSION_ID_LENGTH = 128;
const MAX_STOPPED_SESSIONS = 32;
const LOCAL_DATA_URL_REGEX = /^data:(?:image|audio|video)\//i;
const PATH_TRAVERSAL_REGEX = /(?:^|\/)\.\.(?:\/|$)/;

// ─── Wire payloads ────────────────────────────────────────────────────────────

export interface ScreenTestUpdatePayload {
	sessionId: string;
	seq: number;
	replayKey: number;
	profile: OverlayProfileSettings;
	item: DisplayQueueItem;
}

export interface ScreenTestStopPayload {
	/** Present when a specific hook session stops; absent for global stops (e.g. window destroy). */
	sessionId?: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === "object" && !Array.isArray(value);
}

function defaultOrigin(): string | undefined {
	return typeof globalThis.location?.origin === "string" && globalThis.location.origin !== "null"
		? globalThis.location.origin
		: undefined;
}

function isAllowedLocalOriginUrl(parsed: URL, currentOrigin?: string): boolean {
	const protocol = parsed.protocol;
	if (
		currentOrigin &&
		parsed.origin === currentOrigin &&
		(protocol === "http:" ||
			protocol === "https:" ||
			protocol === "tauri:" ||
			protocol === "asset:")
	) {
		return true;
	}
	if ((protocol === "tauri:" || protocol === "asset:") && parsed.hostname === "localhost") {
		return true;
	}
	if (
		(protocol === "http:" || protocol === "https:") &&
		(parsed.hostname === "tauri.localhost" ||
			parsed.hostname === "asset.localhost" ||
			parsed.hostname === "localhost" ||
			parsed.hostname === "127.0.0.1")
	) {
		return true;
	}
	return false;
}

/**
 * Only allows bundled/local assets (`/` relative paths, `data:image|audio|video/...`,
 * same-origin `blob:` or Tauri/localhost URLs). Rejects external CDN/network URLs.
 */
export function isLocalScreenTestUrl(
	url: string,
	currentOrigin: string | undefined = defaultOrigin(),
): boolean {
	if (!url || url.trim() !== url) return false;
	if (url.startsWith("/")) {
		return !url.startsWith("//") && !url.includes("\\") && !PATH_TRAVERSAL_REGEX.test(url);
	}
	if (LOCAL_DATA_URL_REGEX.test(url)) return true;
	if (url.startsWith("blob:")) {
		try {
			return isAllowedLocalOriginUrl(new URL(url.slice(5)), currentOrigin);
		} catch {
			return false;
		}
	}
	try {
		return isAllowedLocalOriginUrl(new URL(url), currentOrigin);
	} catch {
		return false;
	}
}

/**
 * Strips any real Discord identifiers or non-local URLs and marks the sample with `replayOf`
 * so it can never leak secrets or be recorded in history.
 */
export function sanitizeScreenTestItem(
	raw: unknown,
	currentOrigin: string | undefined = defaultOrigin(),
): DisplayQueueItem | null {
	if (!isRecord(raw)) return null;
	if (raw.type !== "MEDIA" && raw.type !== "TEXT") return null;
	if (typeof raw.author_username !== "string") return null;

	const rawAuthorId = typeof raw.author_id === "string" ? raw.author_id.trim() : "";
	const authorId =
		rawAuthorId.length > 0 && !DISCORD_SNOWFLAKE_REGEX.test(rawAuthorId)
			? rawAuthorId
			: "screen-test";
	const authorDisplayName =
		typeof raw.author_display_name === "string" ? raw.author_display_name : undefined;
	const authorAvatarUrl =
		typeof raw.author_avatar_url === "string" &&
		raw.author_avatar_url.length > 0 &&
		isLocalScreenTestUrl(raw.author_avatar_url, currentOrigin)
			? raw.author_avatar_url
			: "";

	const base = {
		guild_id: "local",
		channel_id: "local",
		message_id: "screen-test",
		author_id: authorId,
		author_username: raw.author_username,
		...(authorDisplayName !== undefined ? { author_display_name: authorDisplayName } : {}),
		author_avatar_url: authorAvatarUrl,
		timestamp: 0,
		queueId: "screen-test",
		replayOf: "screen-test",
	};

	if (raw.type === "TEXT") {
		if (typeof raw.text !== "string") return null;
		return { ...base, type: "TEXT", text: raw.text };
	}

	const mediaType = MediaTypeSchema.safeParse(raw.media_type);
	if (!mediaType.success) return null;
	if (typeof raw.media_url !== "string" || !isLocalScreenTestUrl(raw.media_url, currentOrigin)) {
		return null;
	}
	const text = typeof raw.text === "string" ? raw.text : undefined;
	const anonymous = raw.anonymous === true;

	return {
		...base,
		type: "MEDIA",
		media_type: mediaType.data,
		media_url: raw.media_url,
		...(text !== undefined ? { text } : {}),
		...(anonymous ? { anonymous: true } : {}),
	};
}

/**
 * Deterministic key for `<MediaPopup>`: stays stable during live profile edits so sliders
 * update smoothly without re-running the entrance animation, and changes when the session,
 * sample media/text, or `replayKey` changes.
 */
export function buildScreenTestQueueId(
	sessionId: string,
	item: DisplayQueueItem,
	replayKey: number,
): string {
	const sampleIdentity =
		item.type === "MEDIA" ? `media:${item.media_type}:${item.media_url}` : `text:${item.text}`;
	return `screen-test:${sessionId}:${replayKey}:${sampleIdentity}`;
}

export function parseScreenTestUpdate(
	raw: unknown,
	currentOrigin: string | undefined = defaultOrigin(),
): ScreenTestUpdatePayload | null {
	if (!isRecord(raw)) return null;
	const { sessionId, seq, replayKey, profile, item } = raw;
	if (
		typeof sessionId !== "string" ||
		sessionId.length === 0 ||
		sessionId.length > MAX_SESSION_ID_LENGTH
	) {
		return null;
	}
	if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 1) return null;
	if (typeof replayKey !== "number" || !Number.isFinite(replayKey)) return null;
	if (!isRecord(profile)) return null;

	const sanitizedItem = sanitizeScreenTestItem(item, currentOrigin);
	if (!sanitizedItem) return null;

	return {
		sessionId,
		seq,
		replayKey,
		profile: pickOverlayProfileSettings(profile),
		item: sanitizedItem,
	};
}

export function parseScreenTestStop(raw: unknown): ScreenTestStopPayload {
	if (
		isRecord(raw) &&
		typeof raw.sessionId === "string" &&
		raw.sessionId.length > 0 &&
		raw.sessionId.length <= MAX_SESSION_ID_LENGTH
	) {
		return { sessionId: raw.sessionId };
	}
	return {};
}

// ─── Receiver state machine (overlay window) ──────────────────────────────────

export interface ActiveScreenTest {
	sessionId: string;
	seq: number;
	replayKey: number;
	profile: OverlayProfileSettings;
	item: DisplayQueueItem;
}

export interface ScreenTestReceiverState {
	active: ActiveScreenTest | null;
	/** Recently stopped sessions so late in-flight updates cannot resurrect them. */
	stoppedSessions: readonly string[];
}

export const INITIAL_SCREEN_TEST_RECEIVER_STATE: ScreenTestReceiverState = {
	active: null,
	stoppedSessions: [],
};

function rememberStoppedSession(
	stoppedSessions: readonly string[],
	sessionId: string,
): readonly string[] {
	if (stoppedSessions.includes(sessionId)) return stoppedSessions;
	const next = [...stoppedSessions, sessionId];
	return next.length > MAX_STOPPED_SESSIONS ? next.slice(-MAX_STOPPED_SESSIONS) : next;
}

export function applyScreenTestUpdate(
	state: ScreenTestReceiverState,
	payload: ScreenTestUpdatePayload,
): { state: ScreenTestReceiverState; accepted: boolean } {
	if (state.stoppedSessions.includes(payload.sessionId)) {
		return { state, accepted: false };
	}
	if (
		state.active &&
		state.active.sessionId === payload.sessionId &&
		payload.seq <= state.active.seq
	) {
		return { state, accepted: false };
	}
	const item: DisplayQueueItem = {
		...payload.item,
		queueId: buildScreenTestQueueId(payload.sessionId, payload.item, payload.replayKey),
	};
	return {
		accepted: true,
		state: {
			stoppedSessions:
				state.active && state.active.sessionId !== payload.sessionId
					? rememberStoppedSession(state.stoppedSessions, state.active.sessionId)
					: state.stoppedSessions,
			active: {
				sessionId: payload.sessionId,
				seq: payload.seq,
				replayKey: payload.replayKey,
				profile: payload.profile,
				item,
			},
		},
	};
}

export function applyScreenTestStop(
	state: ScreenTestReceiverState,
	payload: ScreenTestStopPayload,
): ScreenTestReceiverState {
	if (payload.sessionId) {
		const stoppedSessions = rememberStoppedSession(state.stoppedSessions, payload.sessionId);
		const active = state.active?.sessionId === payload.sessionId ? null : state.active;
		return { active, stoppedSessions };
	}
	// Global stop (e.g. native settings window destroyed): clear active and block its late updates.
	const stoppedSessions = state.active
		? rememberStoppedSession(state.stoppedSessions, state.active.sessionId)
		: state.stoppedSessions;
	return { active: null, stoppedSessions };
}

export function expireScreenTest(
	state: ScreenTestReceiverState,
	sessionId: string,
	seq: number,
): ScreenTestReceiverState {
	if (state.active?.sessionId !== sessionId || state.active.seq !== seq) return state;
	return { ...state, active: null };
}

export interface ScreenTestVisibilityInput {
	active: ActiveScreenTest | null;
	overlayHealth: OverlayHealth;
	isDisplaying: boolean;
	playbackEnabled: boolean;
	localPaused: boolean;
	queueLength: number;
}

/**
 * Screen test yields whenever live playback is active or about to dequeue the next item,
 * preventing overlap or 1-frame flicker between queued real messages.
 */
export function shouldShowScreenTest({
	active,
	overlayHealth,
	isDisplaying,
	playbackEnabled,
	localPaused,
	queueLength,
}: ScreenTestVisibilityInput): boolean {
	if (!active || overlayHealth === "closed") return false;
	const liveBusy = isDisplaying || (playbackEnabled && !localPaused && queueLength > 0);
	return !liveBusy;
}

// ─── Sender scheduler (settings window) ───────────────────────────────────────

export interface ScreenTestSenderDeps {
	emitUpdate: (payload: ScreenTestUpdatePayload) => Promise<void> | void;
	emitStop: (payload: ScreenTestStopPayload) => Promise<void> | void;
	now?: () => number;
	setTimeout?: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
	clearTimeout?: (id: ReturnType<typeof setTimeout>) => void;
	setInterval?: (callback: () => void, ms: number) => ReturnType<typeof setInterval>;
	clearInterval?: (id: ReturnType<typeof setInterval>) => void;
	createSessionId?: () => string;
	throttleMs?: number;
	heartbeatMs?: number;
	currentOrigin?: string;
}

export interface ScreenTestSender {
	sync: (settings: Settings, item: DisplayQueueItem, enabled: boolean, replayKey: number) => void;
	resync: () => void;
	suspend: () => void;
	resume: () => void;
	dispose: () => void;
}

interface Snapshot {
	profile: OverlayProfileSettings;
	item: DisplayQueueItem;
	replayKey: number;
	signature: string;
}

export function createScreenTestSender(deps: ScreenTestSenderDeps): ScreenTestSender {
	const now = deps.now ?? Date.now;
	const scheduleTimeout = deps.setTimeout ?? ((cb, ms) => globalThis.setTimeout(cb, ms));
	const cancelTimeout = deps.clearTimeout ?? ((id) => globalThis.clearTimeout(id));
	const scheduleInterval = deps.setInterval ?? ((cb, ms) => globalThis.setInterval(cb, ms));
	const cancelInterval = deps.clearInterval ?? ((id) => globalThis.clearInterval(id));
	const createSessionId = deps.createSessionId ?? (() => crypto.randomUUID());
	const throttleMs = deps.throttleMs ?? SCREEN_TEST_THROTTLE_MS;
	const heartbeatMs = deps.heartbeatMs ?? SCREEN_TEST_HEARTBEAT_MS;

	let sessionId: string | null = null;
	let seq = 0;
	let lastSentAt = Number.NEGATIVE_INFINITY;
	let lastSignature: string | null = null;
	let lastReplayKey: number | null = null;
	let latest: Snapshot | null = null;
	let throttleTimer: ReturnType<typeof setTimeout> | null = null;
	let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
	let suspended = false;

	function clearThrottleTimer() {
		if (throttleTimer !== null) {
			cancelTimeout(throttleTimer);
			throttleTimer = null;
		}
	}

	function clearHeartbeatTimer() {
		if (heartbeatTimer !== null) {
			cancelInterval(heartbeatTimer);
			heartbeatTimer = null;
		}
	}

	function emitNow(snapshot: Snapshot) {
		if (sessionId === null) return;
		seq += 1;
		lastSentAt = now();
		lastSignature = snapshot.signature;
		lastReplayKey = snapshot.replayKey;
		const payload: ScreenTestUpdatePayload = {
			sessionId,
			seq,
			replayKey: snapshot.replayKey,
			profile: snapshot.profile,
			item: snapshot.item,
		};
		try {
			void Promise.resolve(deps.emitUpdate(payload)).catch((err) => {
				console.warn("[ScreenTest] Failed to emit update:", err);
			});
		} catch (err) {
			console.warn("[ScreenTest] Failed to emit update:", err);
		}
	}

	function startHeartbeat() {
		clearHeartbeatTimer();
		heartbeatTimer = scheduleInterval(() => {
			if (sessionId === null || suspended || !latest || throttleTimer !== null) return;
			emitNow(latest);
		}, heartbeatMs);
	}

	function startSession(snapshot: Snapshot) {
		sessionId = createSessionId();
		seq = 0;
		lastSentAt = Number.NEGATIVE_INFINITY;
		lastSignature = null;
		lastReplayKey = null;
		startHeartbeat();
		emitNow(snapshot);
	}

	function stopActiveSession() {
		clearThrottleTimer();
		clearHeartbeatTimer();
		const stoppedId = sessionId;
		sessionId = null;
		seq = 0;
		lastSentAt = Number.NEGATIVE_INFINITY;
		lastSignature = null;
		lastReplayKey = null;
		if (stoppedId === null) return;
		try {
			void Promise.resolve(deps.emitStop({ sessionId: stoppedId })).catch((err) => {
				console.warn("[ScreenTest] Failed to emit stop:", err);
			});
		} catch (err) {
			console.warn("[ScreenTest] Failed to emit stop:", err);
		}
	}

	function sync(settings: Settings, item: DisplayQueueItem, enabled: boolean, replayKey: number) {
		if (!enabled) {
			latest = null;
			suspended = false;
			stopActiveSession();
			return;
		}

		const sanitizedItem = sanitizeScreenTestItem(item, deps.currentOrigin);
		if (!sanitizedItem) {
			latest = null;
			stopActiveSession();
			return;
		}

		const profile = pickOverlayProfileSettings(settings);
		const normalizedReplayKey = Number.isFinite(replayKey) ? replayKey : 0;
		const signature = JSON.stringify([normalizedReplayKey, profile, sanitizedItem]);
		const snapshot: Snapshot = {
			profile,
			item: sanitizedItem,
			replayKey: normalizedReplayKey,
			signature,
		};
		latest = snapshot;

		if (suspended) return;

		if (sessionId === null) {
			startSession(snapshot);
			return;
		}

		if (signature === lastSignature) {
			clearThrottleTimer();
			return;
		}

		if (lastReplayKey !== normalizedReplayKey) {
			clearThrottleTimer();
			emitNow(snapshot);
			return;
		}

		const elapsed = now() - lastSentAt;
		if (elapsed >= throttleMs) {
			clearThrottleTimer();
			emitNow(snapshot);
			return;
		}

		if (throttleTimer === null) {
			const remaining = Math.max(0, throttleMs - elapsed);
			throttleTimer = scheduleTimeout(() => {
				throttleTimer = null;
				if (sessionId === null || suspended || !latest || latest.signature === lastSignature)
					return;
				emitNow(latest);
			}, remaining);
		}
	}

	function resync() {
		if (sessionId === null || suspended || !latest) return;
		clearThrottleTimer();
		emitNow(latest);
	}

	function suspend() {
		suspended = true;
		stopActiveSession();
	}

	function resume() {
		if (!suspended) return;
		suspended = false;
		if (latest) startSession(latest);
	}

	function dispose() {
		latest = null;
		suspended = false;
		stopActiveSession();
	}

	return { sync, resync, suspend, resume, dispose };
}
