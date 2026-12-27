import { DEFAULT_BROWSER_SOURCE_PORT } from "./browser-source-port";
import { SURPRISE_LOOK } from "./built-in-profiles";
import type { OverlayLayout } from "./overlay-layout";
import {
	type OverlayStyle,
	STYLE_COLORS,
	STYLE_RANGES,
	STYLE_SWITCHES,
	type StyleRange,
} from "./overlay-style";
import { DEFAULT_TWITCH_OPTIONS, type TwitchOptions } from "./twitch/options";

export interface MutedAuthor {
	id: string;
	username: string;
	avatarUrl: string;
	mutedAt: number;
}
export type { SessionRevocationCode } from "@memeover/shared";

// ─── App-level ────────────────────────────────────────────────────────────────
import type { MediaEvent, TextEvent } from "@memeover/shared";
import { DEFAULT_PUBLIC_WS_URL } from "@memeover/shared";

/** MediaEvent enriched with a unique per-display ID for React keys / queue dedup */
export interface MediaQueueItem extends MediaEvent {
	queueId: string;
	/** Set on replays; replayed items are not logged again. */
	replayOf?: string;
	/** Set on items created locally from a Twitch event; absent for bot events. */
	origin?: "twitch";
}

/** TextEvent enriched with a unique per-display ID for React keys / queue dedup */
export interface TextQueueItem extends TextEvent {
	queueId: string;
	/** Set on replays; replayed items are not logged again. */
	replayOf?: string;
	/** Set on items created locally from a Twitch event; absent for bot events. */
	origin?: "twitch";
}

/**
 * Union discriminée sur `type` : "MEDIA" | "TEXT".
 * Tout ce qui peut apparaître dans la file d'affichage.
 */
export type DisplayQueueItem = MediaQueueItem | TextQueueItem;

/** Compact serializable preview of a playing or waiting item shared with the Settings window. */
export interface QueueItemSummary {
	queueId: string;
	type: "MEDIA" | "TEXT";
	mediaType?: MediaEvent["media_type"];
	authorName: string;
	anonymous?: boolean;
	caption?: string;
}

export interface QueueSnapshot {
	current: QueueItemSummary | null;
	queue: QueueItemSummary[];
}

export type WsStatus = "disconnected" | "connecting" | "connected" | "error";

/** Reported by store_backup.rs. "defaults" means that no usable copy was left. */
export type FilesRecovered = Partial<
	Record<"settings" | "profiles" | "history" | "twitch", "backup" | "defaults">
>;

/** Release downloaded and verified by `auto_update_stage`, applied on the next launch. */
export interface StagedUpdate {
	version: string;
	currentVersion: string;
	body: string | null;
}

/** The overlay reports `closed` on an explicit close or when the native window is destroyed. */
export type OverlayHealth = "alive" | "closed";

export const FLOATING_REACTION_ANIMATIONS = [
	"straight",
	"serpentine",
	"bounce",
	"confetti",
	"pop",
	"firework",
] as const;

export const FLOATING_REACTION_PRESETS = [...FLOATING_REACTION_ANIMATIONS, "random"] as const;

export type FloatingReactionAnimation = (typeof FLOATING_REACTION_ANIMATIONS)[number];
export type FloatingReactionPreset = FloatingReactionAnimation | "random";

/**
 * One in-flight floating emoji. `leftPct` and `durationMs` are randomised at
 * spawn time (not render time) so the overlay renders deterministically even
 * across React re-renders / strict mode double invocations.
 */
export interface FloatingReaction {
	id: string;
	/** Unicode char sequence for unicode emojis, or the custom emoji name (used as alt text when `emojiUrl` is set). */
	emoji: string;
	/** CDN URL for Discord custom emojis (PNG or animated GIF). Absent for unicode — overlay renders the `emoji` glyph directly. */
	emojiUrl?: string;
	/** Horizontal position as a % of viewport width (0–100). */
	leftPct: number;
	/** Total animation duration in milliseconds (typically 4000–6000). */
	durationMs: number;
	animation: FloatingReactionAnimation;
	/** Maximum opacity as a percentage (0–100). */
	opacityPct: number;
	/** Emoji size in viewport-min units. */
	sizeVmin: number;
	/** Fade-in completion point, expressed as animation progress (0–100). */
	fadeInPct: number;
	/** Fade-out start point, expressed as animation progress (0–100). */
	fadeOutPct: number;
	/** Horizontal movement amplitude in viewport-width units. */
	amplitudeVw: number;
	/** Direction of horizontal travel for side-to-side presets. */
	direction: -1 | 1;
	/** Signed rotation amount in degrees. */
	rotationDeg: number;
}

/** Physical coordinates of a monitor's top-left corner — used as a stable identifier across sessions */
export interface OverlayMonitor {
	x: number;
	y: number;
}

export const OVERLAY_POSITIONS = [
	"center",
	"top-left",
	"top",
	"top-right",
	"left",
	"right",
	"bottom-left",
	"bottom",
	"bottom-right",
] as const;
export type OverlayPosition = (typeof OVERLAY_POSITIONS)[number];

/** @deprecated Legacy enum — kept only for settings migration. Use numeric pixels instead. */
export type TextSize = "xs" | "sm" | "base" | "lg" | "xl" | "2xl" | "3xl" | "4xl";

export const TEXT_POSITIONS = [
	"above",
	"below",
	"overlay-top",
	"overlay-middle",
	"overlay-bottom",
	/** Across the bottom edge: the first line covers the media, the second hangs below it. */
	"overlay-edge",
] as const;
export type TextPosition = (typeof TEXT_POSITIONS)[number];

export interface EnabledTypes {
	image: boolean;
	gif: boolean;
	video: boolean;
	audio: boolean;
	text: boolean;
	sticker: boolean;
}

export const CONNECTION_NOTIFICATION_POSITIONS = [
	"top-left",
	"top-right",
	"bottom-left",
	"bottom-right",
] as const;
export type ConnectionNotificationPosition = (typeof CONNECTION_NOTIFICATION_POSITIONS)[number];

export const OVERLAY_SHORTCUT_ACTIONS = [
	"skipCurrent",
	"clearQueue",
	"toggleLocalPause",
	"toggleOverlayMute",
	"toggleOverlayVisibility",
	"reloadOverlay",
] as const;
export type OverlayShortcutAction = (typeof OVERLAY_SHORTCUT_ACTIONS)[number];
export type OverlayShortcuts = Record<OverlayShortcutAction, string | null>;

export const DEFAULT_OVERLAY_SHORTCUTS: OverlayShortcuts = {
	skipCurrent: null,
	clearQueue: null,
	toggleLocalPause: null,
	toggleOverlayMute: null,
	toggleOverlayVisibility: null,
	reloadOverlay: null,
};

export interface Settings extends OverlayStyle {
	/** Account-bound Twitch options, never part of a display profile. */
	twitch: TwitchOptions;
	/** Show a toast when another overlay connects to this server. */
	connectionNotificationsEnabled: boolean;
	connectionNotificationPosition: ConnectionNotificationPosition;
	/** Connection toast display duration, in seconds. */
	connectionNotificationDuration: number;
	mutedAuthors: MutedAuthor[];
	hideAnonymous: boolean;
	/** Maximum pending items per author, 0 means unlimited. */
	maxQueuedPerAuthor: number;
	/** Remove expired Discord media from local history on load and hourly. */
	historyAutoPurge: boolean;
	/** Download new releases in the background and apply them on the next launch. */
	autoUpdate: boolean;
	/** Stable local install identifier used by the bot for lightweight activity cleanup. */
	clientId: string;
	guildId: string;
	token: string;
	/** WebSocket URL of the bot server. Hidden from UI unless `expertMode` is on. */
	wsUrl: string;
	/** When true, reveals advanced fields (custom wsUrl). Off by default to streamline onboarding. */
	expertMode: boolean;
	/** Largest dimension of the media (% of vmin, 10–90).
	 *  With the fit-box renderer, the media fits a `mediaSize × mediaSize` vmin
	 *  square while preserving its aspect ratio. */
	mediaSize: number;
	/** Place and lettering of each part, set in the editor (portable across profiles and browser sources). */
	overlayLayout: OverlayLayout;
	/** Suggest the Surprise look after an update. Local, never copied into a profile or source link. */
	offerSurpriseOverlay: boolean;
	/** Seconds to display each media item (1–30) */
	duration: number;
	/** Volume for video media (0–100) */
	volume: number;
	position: OverlayPosition;
	/** Fine-tune X offset from the anchor, in % of viewport width (-20 to +20) */
	positionOffsetX: number;
	/** Fine-tune Y offset from the anchor, in % of viewport height (-20 to +20) */
	positionOffsetY: number;
	/** Which media types are allowed to be displayed */
	enabledTypes: EnabledTypes;
	/** When true, this local overlay displays events tagged as coming from bots/apps. */
	showBotAppSources: boolean;
	/** Monotonic schema version; bumped when a load-time migration of persisted fields is required */
	schemaVersion: number;
	/** Font size for text overlays, in pixels (12–96) */
	textSize: number;
	/** Where the caption / text sits relative to the media */
	textPosition: TextPosition;
	/** Opacity of the media with its author and caption (0–100) */
	mediaOpacity: number;
	/** When true, video/audio overlays stay visible until the media ends (ignores duration timer) */
	syncMediaDuration: boolean;
	/** Enable a background around the media and caption or standalone text. */
	bgEnabled: boolean;
	/** Background fill color (HEX) */
	bgColor: string;
	/** Background fill opacity (0–100) */
	bgOpacity: number;
	/** Background border color (HEX) */
	bgBorderColor: string;
	/** Background border opacity (0–100) */
	bgBorderOpacity: number;
	/** Background border width in px (0–20) */
	bgBorderWidth: number;
	/** Background border radius in px (0–30) */
	bgBorderRadius: number;
	/** Background inner padding in px (0–100) */
	bgPadding: number;
	/** Text color for text overlays (HEX) */
	textColor: string;
	/** Physical origin (x, y) of the monitor where the overlay should appear; null = primary monitor */
	overlayMonitor: OverlayMonitor | null;
	/** When true, reactions added in a watched channel float as translucent emojis across the overlay. */
	floatingReactionsEnabled: boolean;
	/** Motion preset used by floating reactions. */
	floatingReactionPreset: FloatingReactionPreset;
	/** Total floating reaction animation duration, in seconds. */
	floatingReactionDuration: number;
	/** Floating reaction maximum opacity (0 = invisible, 100 = fully opaque). */
	floatingReactionOpacity: number;
	/** Emoji size for floating reactions, in vmin. */
	floatingReactionSize: number;
	/** Serve the browser source page on 127.0.0.1. Off by default; machine preference. */
	browserSourceEnabled: boolean;
	/** TCP port of the local browser source (1024–65535). */
	browserSourcePort: number;
	/** Machine preference, applied only while the browser source is enabled. */
	streamDestination: "both" | "stream";
	/** Mutes media sound in the desktop overlay only; the browser source keeps its sound. */
	desktopOverlayMuted: boolean;
	/** Machine-local global keyboard shortcuts; all opt-in (null by default). */
	shortcuts: OverlayShortcuts;
}

export const OVERLAY_PROFILE_FIELDS = [
	"connectionNotificationsEnabled",
	"connectionNotificationPosition",
	"connectionNotificationDuration",
	"maxQueuedPerAuthor",
	"mediaSize",
	"overlayLayout",
	"authorStyle",
	"entrance",
	...(Object.keys(STYLE_RANGES) as StyleRange[]),
	...STYLE_COLORS,
	...STYLE_SWITCHES,
	"duration",
	"volume",
	"position",
	"positionOffsetX",
	"positionOffsetY",
	"enabledTypes",
	"showBotAppSources",
	"textSize",
	"textPosition",
	"textColor",
	"mediaOpacity",
	"syncMediaDuration",
	"bgEnabled",
	"bgColor",
	"bgOpacity",
	"bgBorderColor",
	"bgBorderOpacity",
	"bgBorderWidth",
	"bgBorderRadius",
	"bgPadding",
	"floatingReactionsEnabled",
	"floatingReactionPreset",
	"floatingReactionDuration",
	"floatingReactionOpacity",
	"floatingReactionSize",
] as const satisfies ReadonlyArray<keyof Settings>;

export type OverlayProfileField = (typeof OVERLAY_PROFILE_FIELDS)[number];
export type OverlayProfileSettings = Pick<Settings, OverlayProfileField>;

export interface OverlayProfile {
	id: string;
	name: string;
	/** Partial when saved by an older app: absent fields keep the current value on apply. */
	settings: Partial<OverlayProfileSettings>;
	createdAt: number;
	updatedAt: number;
}

/** Current settings schema version. Bump + add a branch in `migrateSettings` when introducing a breaking change. */
export const CURRENT_SCHEMA_VERSION = 22;

/** Error codes returned by `start_browser_source`; anything else is an unexpected failure. */
export type BrowserSourceStartError =
	"restart_required" | "port_in_use" | "invalid_port" | "unknown";

/** WS URL shipped by default (hosted bot). Only swapped-in for fresh installs or users who still had the legacy localhost default. */
export const DEFAULT_WS_URL = DEFAULT_PUBLIC_WS_URL;
/** Pre-v2 default. Migration treats anything matching this as "never touched" and upgrades it silently. */
export const LEGACY_DEFAULT_WS_URL = "ws://localhost:3001/ws";

export const DEFAULT_SETTINGS: Settings = {
	twitch: DEFAULT_TWITCH_OPTIONS,
	connectionNotificationsEnabled: true,
	connectionNotificationPosition: "bottom-right",
	connectionNotificationDuration: 4,
	mutedAuthors: [],
	hideAnonymous: false,
	maxQueuedPerAuthor: 3,
	historyAutoPurge: true,
	autoUpdate: true,
	clientId: "",
	guildId: "",
	token: "",
	wsUrl: DEFAULT_WS_URL,
	expertMode: false,
	mediaSize: 60,
	...SURPRISE_LOOK,
	offerSurpriseOverlay: false,
	duration: 6,
	volume: 80,
	position: "center",
	positionOffsetX: 0,
	positionOffsetY: 0,
	enabledTypes: { image: true, gif: true, video: true, audio: true, text: true, sticker: true },
	showBotAppSources: false,
	schemaVersion: CURRENT_SCHEMA_VERSION,
	mediaOpacity: 100,
	syncMediaDuration: false,
	bgColor: "#000000",
	bgOpacity: 70,
	bgBorderColor: "#000000",
	bgBorderOpacity: 0,
	bgBorderWidth: 0,
	bgBorderRadius: 12,
	bgPadding: 16,
	overlayMonitor: null,
	floatingReactionsEnabled: true,
	floatingReactionPreset: "random",
	floatingReactionDuration: 5,
	floatingReactionOpacity: 82,
	floatingReactionSize: 6,
	browserSourceEnabled: false,
	browserSourcePort: DEFAULT_BROWSER_SOURCE_PORT,
	streamDestination: "both",
	desktopOverlayMuted: false,
	shortcuts: { ...DEFAULT_OVERLAY_SHORTCUTS },
};
