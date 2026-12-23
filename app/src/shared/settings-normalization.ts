import { normalizeOfficialBotWsUrl } from "@memeover/shared";
import { DEFAULT_BROWSER_SOURCE_PORT, isValidBrowserSourcePort } from "./browser-source-port";
import { styleFromFormerLook } from "./built-in-profiles";
import { normalizeMutedAuthors } from "./muted-authors";
import { normalizeOverlayLayout } from "./overlay-layout";
import {
	AUTHOR_STYLES,
	type AuthorStyle,
	ENTRANCES,
	type Entrance,
	STYLE_COLORS,
	STYLE_RANGES,
	type StyleRange,
} from "./overlay-style";
import { normalizeTwitchOptions } from "./twitch/options";
import {
	CONNECTION_NOTIFICATION_POSITIONS,
	type ConnectionNotificationPosition,
	CURRENT_SCHEMA_VERSION,
	DEFAULT_OVERLAY_SHORTCUTS,
	DEFAULT_SETTINGS,
	DEFAULT_WS_URL,
	FLOATING_REACTION_PRESETS,
	type FloatingReactionPreset,
	LEGACY_DEFAULT_WS_URL,
	OVERLAY_POSITIONS,
	OVERLAY_PROFILE_FIELDS,
	OVERLAY_SHORTCUT_ACTIONS,
	type OverlayPosition,
	type OverlayShortcuts,
	type Settings,
	TEXT_POSITIONS,
	type TextPosition,
} from "./types";

// Pre-v2 releases stored textSize as a Tailwind-style key. This table maps those
// legacy values to their pixel equivalents so users keep a visually identical size
// after upgrading to the numeric textSize input.
const LEGACY_TEXT_SIZE_PX: Record<string, number> = {
	xs: 11,
	sm: 13,
	base: 16,
	lg: 18,
	xl: 20,
	"2xl": 24,
	"3xl": 30,
	"4xl": 36,
};

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
	if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
	return Math.max(min, Math.min(max, Math.round(value)));
}

function coerceFloatingReactionPreset(out: Record<string, unknown>): FloatingReactionPreset {
	if (
		typeof out.floatingReactionPreset === "string" &&
		FLOATING_REACTION_PRESETS.includes(out.floatingReactionPreset as FloatingReactionPreset)
	) {
		return out.floatingReactionPreset as FloatingReactionPreset;
	}

	return DEFAULT_SETTINGS.floatingReactionPreset;
}

function normalizeOverlayShortcuts(value: unknown): OverlayShortcuts {
	const raw =
		value && typeof value === "object" && !Array.isArray(value)
			? (value as Record<string, unknown>)
			: {};
	const normalized = { ...DEFAULT_OVERLAY_SHORTCUTS };
	for (const action of OVERLAY_SHORTCUT_ACTIONS) {
		const entry = raw[action];
		if (typeof entry === "string") {
			const trimmed = entry.trim();
			normalized[action] = trimmed.length > 0 ? trimmed : null;
		} else {
			normalized[action] = null;
		}
	}
	return normalized;
}

function migrateSettings(saved: unknown): Partial<Settings> {
	const out: Record<string, unknown> =
		saved && typeof saved === "object" ? { ...(saved as Record<string, unknown>) } : {};

	if (typeof out.textSize === "string") {
		out.textSize = LEGACY_TEXT_SIZE_PX[out.textSize] ?? DEFAULT_SETTINGS.textSize;
	}

	// v0 → v1: legacy mediaSize was `%` of viewport width (vw). The new fit-box
	// renderer expresses it as `%` of viewport min (vmin). On a 16:9 monitor
	// 100vw ≈ 1.78 × 100vmin, so an old value of 40 looks ~44% smaller in the new
	// model. Bumping by ~1.5 pulls the visual size back into the same ballpark
	// while staying under the 90 cap for reasonable pre-migration values.
	const savedVersion = typeof out.schemaVersion === "number" ? out.schemaVersion : 0;
	if (savedVersion < 1) {
		if (typeof out.mediaSize === "number" && Number.isFinite(out.mediaSize)) {
			out.mediaSize = Math.max(10, Math.min(90, Math.round(out.mediaSize * 1.5)));
		}
	}
	// v1 → v2: introduce `expertMode` + swap the legacy localhost default for the
	// hosted URL. Users who kept the default didn't "choose" localhost, so we
	// silently upgrade them. Users who set a custom URL get expertMode=true so
	// their value stays visible and editable in the UI.
	if (savedVersion < 2) {
		if (out.wsUrl === LEGACY_DEFAULT_WS_URL) {
			out.wsUrl = DEFAULT_WS_URL;
			out.expertMode = false;
		} else if (typeof out.wsUrl === "string" && out.wsUrl.length > 0) {
			out.expertMode = true;
		} else {
			out.expertMode = false;
		}
	}
	// Migrate retired official bot hosts (e.g. bot-memeover.simonhazard.com) to the current
	// official endpoint so existing installs stay on the official bot seamlessly.
	if (typeof out.wsUrl === "string") {
		out.wsUrl = normalizeOfficialBotWsUrl(out.wsUrl);
	}
	// v2 → v3: introduce `floatingReactionsEnabled`. On by default — the feature
	// is visually passive until a Discord reaction lands, so enabling-by-default
	// surfaces it without opt-in friction.
	if (savedVersion < 3) {
		if (typeof out.floatingReactionsEnabled !== "boolean") {
			out.floatingReactionsEnabled = true;
		}
	}
	// v3 → v6: introduce preset-based reactions plus duration/opacity/size.
	// v4/v5 were never shipped, so they collapse into this single migration path.
	out.floatingReactionPreset = coerceFloatingReactionPreset(out);
	out.floatingReactionDuration = clampNumber(
		out.floatingReactionDuration,
		2,
		10,
		DEFAULT_SETTINGS.floatingReactionDuration,
	);
	out.floatingReactionOpacity = clampNumber(
		out.floatingReactionOpacity,
		20,
		100,
		DEFAULT_SETTINGS.floatingReactionOpacity,
	);
	out.floatingReactionSize = clampNumber(
		out.floatingReactionSize,
		3,
		12,
		DEFAULT_SETTINGS.floatingReactionSize,
	);
	// v6 → v7: stable local install id, used server-side to tell whether a guild
	// has actually been adopted by more than one MemeOver app.
	if (typeof out.clientId !== "string" || out.clientId.length < 8) {
		out.clientId = crypto.randomUUID();
	}
	// v7 → v8: local per-profile source filter for bot/app events. Default stays
	// muted to match the server-side default and previous behavior.
	if (typeof out.showBotAppSources !== "boolean") {
		out.showBotAppSources = false;
	}
	// v8 → v9: machine-local history cleanup preference.
	if (typeof out.historyAutoPurge !== "boolean") out.historyAutoPurge = true;
	// v9 → v10: pending items per author.
	out.maxQueuedPerAuthor = clampNumber(
		out.maxQueuedPerAuthor,
		0,
		10,
		DEFAULT_SETTINGS.maxQueuedPerAuthor,
	);
	// v10 → v11: local author preferences.
	out.mutedAuthors = normalizeMutedAuthors(out.mutedAuthors);
	if (typeof out.hideAnonymous !== "boolean") out.hideAnonymous = false;
	// v11 → v12: machine-local automatic updates, on by default.
	if (typeof out.autoUpdate !== "boolean") out.autoUpdate = true;
	// v12 → v13: overlay connection toasts, enabled by default.
	if (typeof out.connectionNotificationsEnabled !== "boolean") {
		out.connectionNotificationsEnabled = DEFAULT_SETTINGS.connectionNotificationsEnabled;
	}
	if (
		!CONNECTION_NOTIFICATION_POSITIONS.includes(
			out.connectionNotificationPosition as ConnectionNotificationPosition,
		)
	) {
		out.connectionNotificationPosition = DEFAULT_SETTINGS.connectionNotificationPosition;
	}
	// v13 → v14: configurable connection toast duration, in seconds.
	out.connectionNotificationDuration = clampNumber(
		out.connectionNotificationDuration,
		1,
		30,
		DEFAULT_SETTINGS.connectionNotificationDuration,
	);
	// v14 → v15: opt-in local browser source, its meme destination and the desktop
	// overlay mute, all machine preferences. A fractional or out-of-range port falls
	// back to the default instead of being rounded into another program's port.
	if (typeof out.browserSourceEnabled !== "boolean") out.browserSourceEnabled = false;
	if (!isValidBrowserSourcePort(out.browserSourcePort)) {
		out.browserSourcePort = DEFAULT_BROWSER_SOURCE_PORT;
	}
	if (typeof out.desktopOverlayMuted !== "boolean") out.desktopOverlayMuted = false;
	// Desktop playback by default. The destination is kept while the source is
	// disabled, so enabling it again restores the preferred choice.
	if (out.streamDestination !== "both" && out.streamDestination !== "stream") {
		out.streamDestination = DEFAULT_SETTINGS.streamDestination;
	}
	// Idempotent validation also applies to hand-edited files at the current schema version.
	out.mediaSize = clampNumber(out.mediaSize, 10, 90, DEFAULT_SETTINGS.mediaSize);
	out.duration = clampNumber(out.duration, 1, 30, DEFAULT_SETTINGS.duration);
	out.volume = clampNumber(out.volume, 0, 100, DEFAULT_SETTINGS.volume);
	out.positionOffsetX = clampNumber(out.positionOffsetX, -20, 20, DEFAULT_SETTINGS.positionOffsetX);
	out.positionOffsetY = clampNumber(out.positionOffsetY, -20, 20, DEFAULT_SETTINGS.positionOffsetY);
	const existing = saved && typeof saved === "object" && !Array.isArray(saved);
	// v21 → v22: every part of the look has its own setting instead of one Surprise switch. Profiles,
	// exports and source links have no version of their own, so the missing field identifies them.
	// Only a fresh install starts with the Surprise look.
	const { surpriseOverlay, surpriseStyle: formerStyle } = out;
	if (existing && !("authorStyle" in out)) Object.assign(out, styleFromFormerLook(out));
	delete out.surpriseOverlay;
	delete out.surpriseStyle;
	// v19 → v20: Surprise captions were multiplied by `captionScale` over a media almost twice as
	// wide, hence the 2/3.
	if (
		surpriseOverlay === true &&
		typeof out.textSize === "number" &&
		formerStyle &&
		typeof formerStyle === "object"
	) {
		const { captionScale } = formerStyle as Record<string, unknown>;
		out.textSize *= (clampNumber(captionScale, 100, 400, 300) / 100) * (2 / 3);
	}
	out.textSize = clampNumber(out.textSize, 12, 96, DEFAULT_SETTINGS.textSize);
	out.mediaOpacity = clampNumber(out.mediaOpacity, 0, 100, DEFAULT_SETTINGS.mediaOpacity);
	out.bgOpacity = clampNumber(out.bgOpacity, 0, 100, DEFAULT_SETTINGS.bgOpacity);
	out.bgBorderOpacity = clampNumber(out.bgBorderOpacity, 0, 100, DEFAULT_SETTINGS.bgBorderOpacity);
	out.bgBorderWidth = clampNumber(out.bgBorderWidth, 0, 20, DEFAULT_SETTINGS.bgBorderWidth);
	out.bgBorderRadius = clampNumber(out.bgBorderRadius, 0, 30, DEFAULT_SETTINGS.bgBorderRadius);
	out.bgPadding = clampNumber(out.bgPadding, 0, 100, DEFAULT_SETTINGS.bgPadding);
	for (const field of Object.keys(STYLE_RANGES) as StyleRange[]) {
		const [min, max] = STYLE_RANGES[field];
		out[field] = clampNumber(out[field], min, max, DEFAULT_SETTINGS[field]);
	}
	if (!AUTHOR_STYLES.includes(out.authorStyle as AuthorStyle)) {
		out.authorStyle = DEFAULT_SETTINGS.authorStyle;
	}
	if (!ENTRANCES.includes(out.entrance as Entrance)) out.entrance = DEFAULT_SETTINGS.entrance;
	for (const field of ["bgColor", "bgBorderColor", "textColor", ...STYLE_COLORS] as const) {
		if (typeof out[field] !== "string" || !/^#[0-9a-fA-F]{6}$/.test(out[field])) {
			out[field] = DEFAULT_SETTINGS[field];
		}
	}
	if (!OVERLAY_POSITIONS.includes(out.position as OverlayPosition)) {
		out.position = DEFAULT_SETTINGS.position;
	}
	if (!TEXT_POSITIONS.includes(out.textPosition as TextPosition)) {
		out.textPosition = DEFAULT_SETTINGS.textPosition;
	}
	out.offerSurpriseOverlay = (existing && savedVersion < 17) || out.offerSurpriseOverlay === true;
	// Every on/off display preference: anything but a real boolean falls back to its default.
	for (const field of OVERLAY_PROFILE_FIELDS) {
		if (typeof DEFAULT_SETTINGS[field] === "boolean" && typeof out[field] !== "boolean") {
			out[field] = DEFAULT_SETTINGS[field];
		}
	}
	const savedTypes =
		out.enabledTypes && typeof out.enabledTypes === "object"
			? (out.enabledTypes as Record<string, unknown>)
			: {};
	out.enabledTypes = Object.fromEntries(
		Object.entries(DEFAULT_SETTINGS.enabledTypes).map(([kind, fallback]) => [
			kind,
			typeof savedTypes[kind] === "boolean" ? savedTypes[kind] : fallback,
		]),
	);
	// v15 → v16: account-bound Twitch options, off by default.
	out.twitch = normalizeTwitchOptions(out.twitch);
	// v18 → v19: opt-in machine-local global shortcuts.
	out.shortcuts = normalizeOverlayShortcuts(out.shortcuts);
	// v20 → v21: portable per-part layout and styling overrides.
	out.overlayLayout = normalizeOverlayLayout(out.overlayLayout);
	out.schemaVersion = CURRENT_SCHEMA_VERSION;

	return out as Partial<Settings>;
}

export function normalizeSettings(saved: unknown): Settings {
	const migrated = migrateSettings(saved);
	// Shallow merge for top-level fields — new fields not in old settings.json get defaults.
	// Deep merge for enabledTypes and shortcuts so newly added keys cannot be dropped.
	return {
		...DEFAULT_SETTINGS,
		...migrated,
		enabledTypes: {
			...DEFAULT_SETTINGS.enabledTypes,
			...((migrated.enabledTypes ?? {}) as Partial<typeof DEFAULT_SETTINGS.enabledTypes>),
		},
		shortcuts: {
			...DEFAULT_OVERLAY_SHORTCUTS,
			...(migrated.shortcuts ?? {}),
		},
	};
}
