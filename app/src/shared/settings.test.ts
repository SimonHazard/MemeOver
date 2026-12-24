import { describe, expect, test } from "bun:test";
import { extractDefaults } from "@/windows/settings/components/overlay-form/schema";
import { DEFAULT_BROWSER_SOURCE_PORT } from "./browser-source-port";
import { CLASSIC_LOOK, SURPRISE_LOOK } from "./built-in-profiles";
import { defaultOverlayLayout, defaultPartStyle } from "./overlay-layout";
import { changeEntrance, ENTRANCE_TIMING, STYLE_RANGES } from "./overlay-style";
import { pickOverlayProfileSettings, pickStoredProfileSettings } from "./profile-settings";
import { normalizeSettings } from "./settings-normalization";
import {
	CONNECTION_NOTIFICATION_POSITIONS,
	CURRENT_SCHEMA_VERSION,
	DEFAULT_OVERLAY_SHORTCUTS,
	DEFAULT_SETTINGS,
	OVERLAY_PROFILE_FIELDS,
} from "./types";

test("invalid positions and on/off display values fall back to defaults", () => {
	for (const schemaVersion of [0, CURRENT_SCHEMA_VERSION]) {
		const normalized = normalizeSettings({
			schemaVersion,
			position: "middle-ish",
			textPosition: 42,
			bgEnabled: "yes",
			syncMediaDuration: 1,
			enabledTypes: { video: "no", gif: null, image: false, unknownKind: true },
		});
		expect(normalized.position).toBe(DEFAULT_SETTINGS.position);
		// Settings saved before the look could be changed were classic.
		expect(normalized.textPosition).toBe(CLASSIC_LOOK.textPosition);
		expect(normalized.bgEnabled).toBe(DEFAULT_SETTINGS.bgEnabled);
		expect(normalized.syncMediaDuration).toBe(DEFAULT_SETTINGS.syncMediaDuration);
		expect(normalized.enabledTypes).toEqual({ ...DEFAULT_SETTINGS.enabledTypes, image: false });
	}
});

test("valid positions and on/off display values are preserved", () => {
	const saved = {
		position: "top-left",
		textPosition: "above",
		bgEnabled: true,
		syncMediaDuration: true,
		enabledTypes: { ...DEFAULT_SETTINGS.enabledTypes, video: false },
	};
	expect(normalizeSettings(saved)).toMatchObject(saved);
});

test("an imported profile cannot carry an invalid position", () => {
	expect(pickStoredProfileSettings({ position: "nowhere", textPosition: "below" })).toEqual({
		position: DEFAULT_SETTINGS.position,
		textPosition: "below",
	});
});

test("connection notifications migrate on, preserve opt out and validate all four corners", () => {
	expect(normalizeSettings({ schemaVersion: 12 })).toMatchObject({
		schemaVersion: CURRENT_SCHEMA_VERSION,
		connectionNotificationsEnabled: true,
		connectionNotificationPosition: "bottom-right",
	});
	for (const position of CONNECTION_NOTIFICATION_POSITIONS) {
		expect(
			normalizeSettings({
				connectionNotificationsEnabled: false,
				connectionNotificationPosition: position,
			}),
		).toMatchObject({
			connectionNotificationsEnabled: false,
			connectionNotificationPosition: position,
		});
	}
	for (const position of ["top-center", "center", null, 42]) {
		expect(
			normalizeSettings({
				connectionNotificationsEnabled: "false",
				connectionNotificationPosition: position,
			}),
		).toMatchObject({
			connectionNotificationsEnabled: true,
			connectionNotificationPosition: "bottom-right",
		});
	}
	expect(
		pickOverlayProfileSettings({
			connectionNotificationsEnabled: false,
			connectionNotificationPosition: "top-left",
		}),
	).toMatchObject({
		connectionNotificationsEnabled: false,
		connectionNotificationPosition: "top-left",
	});
});

test("connection notification duration migrates to four seconds and validates saved values", () => {
	expect(normalizeSettings({ schemaVersion: 13 })).toMatchObject({
		schemaVersion: CURRENT_SCHEMA_VERSION,
		connectionNotificationDuration: 4,
	});
	for (const [saved, expected] of [
		[1, 1],
		[30, 30],
		[8, 8],
		[0, 1],
		[-5, 1],
		[60, 30],
		[6.6, 7],
		[null, 4],
		["8", 4],
		[Number.NaN, 4],
		[Number.POSITIVE_INFINITY, 4],
	] as const) {
		expect(
			normalizeSettings({ connectionNotificationDuration: saved }).connectionNotificationDuration,
		).toBe(expected);
	}
});

test("v14 → v15 adds the browser source, destination and desktop mute defaults without touching other fields", () => {
	const migrated = normalizeSettings({ schemaVersion: 14, volume: 35, guildId: "123" });
	expect(migrated).toMatchObject({
		schemaVersion: CURRENT_SCHEMA_VERSION,
		browserSourceEnabled: false,
		browserSourcePort: DEFAULT_BROWSER_SOURCE_PORT,
		streamDestination: "both",
		desktopOverlayMuted: false,
		volume: 35,
		guildId: "123",
	});
	expect(
		normalizeSettings({
			browserSourceEnabled: true,
			browserSourcePort: 5000,
			desktopOverlayMuted: true,
		}),
	).toMatchObject({
		browserSourceEnabled: true,
		browserSourcePort: 5000,
		desktopOverlayMuted: true,
	});
});

test("an invalid browser source port falls back to the default", () => {
	for (const port of [1023, 65536, 0, -1, 4466.5, "4466", null, Number.NaN]) {
		expect(normalizeSettings({ browserSourcePort: port }).browserSourcePort).toBe(
			DEFAULT_BROWSER_SOURCE_PORT,
		);
	}
	expect(normalizeSettings({ browserSourcePort: 1024 }).browserSourcePort).toBe(1024);
	expect(normalizeSettings({ browserSourcePort: 65535 }).browserSourcePort).toBe(65535);
	expect(normalizeSettings({ browserSourceEnabled: "yes" }).browserSourceEnabled).toBe(false);
	expect(normalizeSettings({ desktopOverlayMuted: 1 }).desktopOverlayMuted).toBe(false);
});

test("the destination preserves desktop playback and is validated", () => {
	// Future pre-release files normalize back to the current version.
	expect(
		normalizeSettings({ schemaVersion: CURRENT_SCHEMA_VERSION + 1, desktopOverlayMuted: true }),
	).toMatchObject({
		schemaVersion: CURRENT_SCHEMA_VERSION,
		streamDestination: "both",
		desktopOverlayMuted: true,
	});
	for (const value of [null, "desktop", "", false, 1]) {
		expect(normalizeSettings({ streamDestination: value }).streamDestination).toBe("both");
	}
	for (const browserSourceEnabled of [false, true]) {
		expect(normalizeSettings({ browserSourceEnabled, streamDestination: "stream" })).toMatchObject({
			browserSourceEnabled,
			streamDestination: "stream",
		});
	}
});

test("browser source and desktop mute stay machine preferences, out of profiles", () => {
	const profile = pickOverlayProfileSettings({
		...DEFAULT_SETTINGS,
		browserSourceEnabled: true,
		browserSourcePort: 5000,
		desktopOverlayMuted: true,
		streamDestination: "stream",
	}) as Record<string, unknown>;
	for (const key of [
		"browserSourceEnabled",
		"browserSourcePort",
		"desktopOverlayMuted",
		"streamDestination",
	]) {
		expect(OVERLAY_PROFILE_FIELDS as readonly string[]).not.toContain(key);
		expect(key in profile).toBe(false);
		expect(key in extractDefaults(DEFAULT_SETTINGS)).toBe(false);
	}
});

describe("settings normalization", () => {
	test("v15 gains opt-in Twitch defaults, preserves other fields and excludes profiles", () => {
		expect(normalizeSettings({ schemaVersion: 15, volume: 42, guildId: "123" })).toMatchObject({
			schemaVersion: CURRENT_SCHEMA_VERSION,
			twitch: DEFAULT_SETTINGS.twitch,
			volume: 42,
			guildId: "123",
		});
		expect(
			normalizeSettings({
				twitch: { enabled: true, alerts: "yes", mediaMinRole: "administrator", textCommand: true },
			}).twitch,
		).toEqual({
			...DEFAULT_SETTINGS.twitch,
			enabled: true,
			textCommand: true,
		});
		expect(OVERLAY_PROFILE_FIELDS as readonly string[]).not.toContain("twitch");
		expect("twitch" in pickOverlayProfileSettings(DEFAULT_SETTINGS)).toBe(false);
		expect("twitch" in extractDefaults(DEFAULT_SETTINGS)).toBe(false);
	});
	test("clamps hand-edited display settings without advancing the schema", () => {
		expect(
			normalizeSettings({
				schemaVersion: CURRENT_SCHEMA_VERSION,
				mediaSize: 500,
				volume: -3,
				bgBorderRadius: 50,
				textColor: "red",
			}),
		).toMatchObject({
			mediaSize: 90,
			volume: 0,
			bgBorderRadius: 30,
			textColor: DEFAULT_SETTINGS.textColor,
			schemaVersion: CURRENT_SCHEMA_VERSION,
		});
	});

	for (const [field, min, max] of [
		["mediaSize", 10, 90],
		["duration", 1, 30],
		["volume", 0, 100],
		["positionOffsetX", -20, 20],
		["positionOffsetY", -20, 20],
		["textSize", 12, 96],
		["mediaOpacity", 0, 100],
		["bgOpacity", 0, 100],
		["bgBorderOpacity", 0, 100],
		["bgBorderWidth", 0, 20],
		["bgBorderRadius", 0, 30],
		["bgPadding", 0, 100],
	] as const) {
		test(`${field} respects bounds and falls back for invalid numbers`, () => {
			const saved = { schemaVersion: CURRENT_SCHEMA_VERSION };
			for (const [value, expected] of [
				[min - 1, min],
				[max + 1, max],
				[min, min],
				[max, max],
			]) {
				expect(normalizeSettings({ ...saved, [field]: value })[field]).toBe(expected);
			}
			for (const value of [null, "invalid", Number.NaN, Infinity, -Infinity]) {
				expect(normalizeSettings({ ...saved, [field]: value })[field]).toBe(
					DEFAULT_SETTINGS[field],
				);
			}
		});
	}

	for (const field of ["bgColor", "bgBorderColor", "textColor"] as const) {
		test(`${field} accepts six-digit hex colours only`, () => {
			for (const value of ["#aB12Ef", "#000000", "#FFFFFF"]) {
				expect(normalizeSettings({ [field]: value })[field]).toBe(value);
			}
			for (const value of ["red", "#fff", "#12345678", "#gg0000", "123456", null, 42]) {
				expect(normalizeSettings({ [field]: value })[field]).toBe(DEFAULT_SETTINGS[field]);
			}
		});
	}

	test("preserves valid display values and normalization is idempotent", () => {
		const saved = {
			...DEFAULT_SETTINGS,
			clientId: "client-123456",
			mediaSize: 55,
			volume: 40,
			positionOffsetX: -8,
			bgBorderRadius: 12,
			textColor: "#aB12Ef",
		};
		expect(normalizeSettings(saved)).toEqual(saved);
		expect(normalizeSettings(normalizeSettings(saved))).toEqual(saved);
		for (const mediaSize of [NaN, Infinity, -Infinity]) {
			expect(normalizeSettings({ schemaVersion: 0, mediaSize }).mediaSize).toBe(
				DEFAULT_SETTINGS.mediaSize,
			);
		}
	});

	test("defaults bot/app sources to hidden during migration", () => {
		const settings = normalizeSettings({
			schemaVersion: 7,
			clientId: "client-123456",
		});

		expect(settings.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
		expect(settings.showBotAppSources).toBe(false);
	});

	test("preserves explicit bot/app source preference", () => {
		const settings = normalizeSettings({
			schemaVersion: CURRENT_SCHEMA_VERSION,
			clientId: "client-123456",
			showBotAppSources: true,
		});

		expect(settings.showBotAppSources).toBe(true);
	});

	test("includes bot/app source preference in overlay profiles", () => {
		const profileSettings = pickOverlayProfileSettings({
			showBotAppSources: true,
		});

		expect(OVERLAY_PROFILE_FIELDS.includes("showBotAppSources")).toBe(true);
		expect(profileSettings.showBotAppSources).toBe(true);
	});
});

for (const [name, saved, expected] of [
	["legacy text", { textSize: "lg" }, { textSize: 18 }],
	["unknown legacy text", { textSize: "nonsense" }, { textSize: DEFAULT_SETTINGS.textSize }],
	["text clamp", { textSize: 200 }, { textSize: 96 }],
	[
		"offset clamp",
		{ positionOffsetX: 50, positionOffsetY: -50 },
		{ positionOffsetX: 20, positionOffsetY: -20 },
	],
	["media scaling", { schemaVersion: 0, mediaSize: 40 }, { mediaSize: 60 }],
	["media scaling cap", { schemaVersion: 0, mediaSize: 80 }, { mediaSize: 90 }],
	[
		"localhost upgrade",
		{ schemaVersion: 1, wsUrl: "ws://localhost:3001/ws" },
		{ wsUrl: DEFAULT_SETTINGS.wsUrl, expertMode: false },
	],
	[
		"retired official bot host rewrite",
		{
			schemaVersion: DEFAULT_SETTINGS.schemaVersion,
			wsUrl: "wss://bot-memeover.simonhazard.com/ws",
			expertMode: false,
		},
		{ wsUrl: "wss://bot.memeover.app/ws", expertMode: false },
	],
	[
		"custom URL",
		{ schemaVersion: 1, wsUrl: "wss://custom.test/ws" },
		{ wsUrl: "wss://custom.test/ws", expertMode: true },
	],
	["empty URL", { schemaVersion: 1, wsUrl: "" }, { expertMode: false }],
	["reactions default", { schemaVersion: 2 }, { floatingReactionsEnabled: true }],
	[
		"reactions false retained",
		{ schemaVersion: 2, floatingReactionsEnabled: false },
		{ floatingReactionsEnabled: false },
	],
	[
		"preset fallback",
		{ floatingReactionPreset: "bad" },
		{ floatingReactionPreset: DEFAULT_SETTINGS.floatingReactionPreset },
	],
	[
		"reaction clamp low",
		{ floatingReactionDuration: -1, floatingReactionOpacity: 0, floatingReactionSize: 0 },
		{ floatingReactionDuration: 2, floatingReactionOpacity: 20, floatingReactionSize: 3 },
	],
	[
		"reaction clamp high",
		{ floatingReactionDuration: 99, floatingReactionOpacity: 999, floatingReactionSize: 99 },
		{ floatingReactionDuration: 10, floatingReactionOpacity: 100, floatingReactionSize: 12 },
	],
] as const)
	test(`migration ${name}`, () => expect(normalizeSettings(saved)).toMatchObject(expected));
test("client ID regenerated when short and preserved when valid", () => {
	const regenerated = normalizeSettings({ clientId: "short" }).clientId;
	expect(regenerated.length).toBeGreaterThanOrEqual(8);
	expect(regenerated).not.toBe("short");
	expect(normalizeSettings({ clientId: "12345678" }).clientId).toBe("12345678");
});
test("enabled types merge deeply", () =>
	expect(normalizeSettings({ enabledTypes: { image: false } }).enabledTypes).toEqual({
		...DEFAULT_SETTINGS.enabledTypes,
		image: false,
	}));
for (const value of [null, "garbage"])
	test(`invalid saved settings ${value}`, () => {
		const actual = normalizeSettings(value);
		expect(actual).toEqual({ ...DEFAULT_SETTINGS, clientId: actual.clientId });
		expect(actual.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
	});

test("history auto purge migration and opt out", () => {
	expect(normalizeSettings({ schemaVersion: 8 }).historyAutoPurge).toBe(true);
	expect(normalizeSettings({ historyAutoPurge: false }).historyAutoPurge).toBe(false);
	expect(normalizeSettings({ schemaVersion: 8 }).schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
	expect(OVERLAY_PROFILE_FIELDS as readonly string[]).not.toContain("historyAutoPurge");
});

test("auto update migration and opt out", () => {
	expect(normalizeSettings({ schemaVersion: 11 }).autoUpdate).toBe(true);
	expect(normalizeSettings({ schemaVersion: 11, autoUpdate: false }).autoUpdate).toBe(false);
	expect(normalizeSettings({ autoUpdate: "yes" }).autoUpdate).toBe(true);
	expect(OVERLAY_PROFILE_FIELDS as readonly string[]).not.toContain("autoUpdate");
});

test("per author cap migrates and belongs to profiles", () => {
	expect(normalizeSettings({ schemaVersion: 9 }).maxQueuedPerAuthor).toBe(3);
	expect(normalizeSettings({ maxQueuedPerAuthor: -5 }).maxQueuedPerAuthor).toBe(0);
	expect(normalizeSettings({ maxQueuedPerAuthor: 25 }).maxQueuedPerAuthor).toBe(10);
	expect(normalizeSettings({ maxQueuedPerAuthor: 2.6 }).maxQueuedPerAuthor).toBe(3);
	expect(pickOverlayProfileSettings({}).maxQueuedPerAuthor).toBe(3);
	expect(OVERLAY_PROFILE_FIELDS).toContain("maxQueuedPerAuthor");
});

test("local mute migration sanitizes and stays outside profiles", () => {
	expect(normalizeSettings({}).mutedAuthors).toEqual([]);
	expect(normalizeSettings({}).hideAnonymous).toBe(false);
	const settings = normalizeSettings({
		mutedAuthors: [null, {}, { id: "a", username: 1 }, { id: "a", username: "A", mutedAt: 3 }],
	});
	expect(settings.mutedAuthors).toEqual([{ id: "a", username: "A", avatarUrl: "", mutedAt: 3 }]);
	expect(OVERLAY_PROFILE_FIELDS as readonly string[]).not.toContain("mutedAuthors");
	expect(OVERLAY_PROFILE_FIELDS as readonly string[]).not.toContain("hideAnonymous");
});

test("only new installs start with surprise and the offer stays local", () => {
	expect(normalizeSettings(null)).toMatchObject({
		...SURPRISE_LOOK,
		offerSurpriseOverlay: false,
	});
	const migrated = normalizeSettings({ schemaVersion: 16, mediaSize: 47 });
	expect(migrated).toMatchObject({
		authorStyle: "badge",
		offerSurpriseOverlay: true,
		mediaSize: 47,
	});
	expect(normalizeSettings({ ...migrated, offerSurpriseOverlay: false }).offerSurpriseOverlay).toBe(
		false,
	);
	expect(pickOverlayProfileSettings(migrated)).not.toHaveProperty("offerSurpriseOverlay");
});

test("v19 → v20 turns the former surprise controls into the regular text size, once", () => {
	const saved = (surpriseOverlay: boolean, textSize: number, captionScale: unknown) => ({
		schemaVersion: 19,
		surpriseOverlay,
		textSize,
		surpriseStyle: { captionScale, avatar: false },
	});
	for (const [settings, textSize] of [
		[saved(true, 20, 300), DEFAULT_SETTINGS.textSize],
		[saved(true, 30, 100), 20],
		[saved(true, 20, "broken"), DEFAULT_SETTINGS.textSize],
		[saved(true, 96, 400), 96],
		[saved(false, 20, 300), 20],
	] as const) {
		const migrated = normalizeSettings(settings);
		expect(migrated.textSize).toBe(textSize);
		expect(migrated).not.toHaveProperty("surpriseStyle");
		expect(normalizeSettings(migrated)).toEqual(migrated);
		// Saved profiles and exports go through the same conversion.
		expect(pickStoredProfileSettings(settings).textSize).toBe(textSize);
	}
});

test("v20 → v21 spells out the look each user had, then leaves every setting free", () => {
	const upgrade = (saved: object) => normalizeSettings({ schemaVersion: 20, ...saved });
	const classic = upgrade({
		surpriseOverlay: false,
		textPosition: "below",
		textSize: 24,
		textColor: "#ff0000",
	});
	expect(classic).toMatchObject({
		schemaVersion: CURRENT_SCHEMA_VERSION,
		authorStyle: "badge",
		nameColor: "#FFFFFF",
		haloSize: 0,
		mediaRadius: 20,
		textPosition: "below",
		textSize: 24,
		textColor: "#ff0000",
		// Captions were in capitals only over the media.
		captionUppercase: false,
		// The media bursts out whatever the look.
		entrance: "surge",
	});
	expect(upgrade({ surpriseOverlay: false }).captionUppercase).toBe(true);

	const surprise = upgrade({
		surpriseOverlay: true,
		textPosition: "overlay-bottom",
		textColor: "#ff0000",
	});
	expect(surprise).toMatchObject({
		authorStyle: "lettering",
		nameWave: true,
		haloSize: 45,
		// Both used to follow other settings.
		nameColor: "#ff0000",
		textPosition: "overlay-edge",
	});
	expect(surprise).not.toHaveProperty("surpriseOverlay");
	expect(normalizeSettings(surprise)).toEqual(surprise);
	const custom = { ...surprise, haloColor: "#112233", authorStyle: "badge", entrance: "fade" };
	expect(normalizeSettings(custom)).toMatchObject(custom);
});

test("updating from 1.18–1.20 brings back the Surprise details 1.21 dropped", () => {
	const migrated = normalizeSettings({
		schemaVersion: 19,
		surpriseOverlay: true,
		surpriseStyle: {
			zoomMs: 400,
			startScale: 20,
			nameSize: 130,
			nameColor: "#123456",
			ringColor: "#ff00ff",
			glow: 90,
			outline: 5,
			outlineColor: "#0000ff",
			avatar: false,
			waveMs: 0,
			corners: 2,
			caption: "broken",
		},
	});
	expect(migrated).toMatchObject({
		entrance: "surge",
		entranceMs: 400,
		entranceScale: 20,
		nameSize: 130,
		nameColor: "#123456",
		ringColor: "#ff00ff",
		haloColor: "#ff00ff",
		haloSize: 90,
		nameOutline: 5,
		captionOutline: 5,
		nameOutlineColor: "#0000ff",
		avatarVisible: false,
		nameWave: false,
		mediaRadius: 22,
		captionVisible: true,
	});
});

test("a classic text keeps the thickness of its outline at any size", () => {
	for (const textSize of [12, 20, 40, 60, 96]) {
		for (const [textPosition, px] of [
			["overlay-bottom", 4],
			["below", 2],
		] as const) {
			const { captionOutline } = normalizeSettings({
				schemaVersion: 20,
				surpriseOverlay: false,
				textSize,
				textPosition,
			});
			// Half of the stroke is under the letters. Outlines are whole percentages, up to 30%, so half
			// a step of rounding remains.
			const expected = Math.min(px, 0.3 * textSize);
			expect(Math.abs((captionOutline * textSize) / 100 - expected)).toBeLessThanOrEqual(
				textSize / 200,
			);
		}
	}
});

test("invalid style values fall back or are clamped", () => {
	expect(
		normalizeSettings({
			...DEFAULT_SETTINGS,
			authorStyle: "huge",
			entrance: 3,
			haloColor: "red",
			nameSize: 9999,
			entranceMs: -5,
		}),
	).toMatchObject({
		authorStyle: DEFAULT_SETTINGS.authorStyle,
		entrance: DEFAULT_SETTINGS.entrance,
		haloColor: DEFAULT_SETTINGS.haloColor,
		nameSize: STYLE_RANGES.nameSize[1],
		entranceMs: STYLE_RANGES.entranceMs[0],
	});
});

test("switching entrance follows its usual timing but keeps the user's own", () => {
	const surge = { entrance: "surge", ...ENTRANCE_TIMING.surge } as const;
	expect(changeEntrance(surge, "bounce")).toEqual({
		entrance: "bounce",
		...ENTRANCE_TIMING.bounce,
	});
	expect(changeEntrance({ ...surge, entranceMs: 700 }, "bounce")).toEqual({
		entrance: "bounce",
		entranceMs: 700,
		entranceScale: ENTRANCE_TIMING.bounce.entranceScale,
	});
});

test("v18 → v19 adds opt-in machine-local shortcuts, sanitizes values and stays out of profiles", () => {
	const migrated = normalizeSettings({ schemaVersion: 18, volume: 45, guildId: "999" });
	expect(migrated).toMatchObject({
		schemaVersion: CURRENT_SCHEMA_VERSION,
		shortcuts: DEFAULT_OVERLAY_SHORTCUTS,
		volume: 45,
		guildId: "999",
	});

	const normalized = normalizeSettings({
		schemaVersion: CURRENT_SCHEMA_VERSION,
		shortcuts: {
			skipCurrent: "  Mod+Shift+ArrowRight  ",
			clearQueue: "   ",
			toggleLocalPause: 42,
			toggleOverlayMute: null,
			toggleOverlayVisibility: "F8",
			unknownAction: "Mod+X",
		},
	});
	expect(normalized.shortcuts).toEqual({
		skipCurrent: "Mod+Shift+ArrowRight",
		clearQueue: null,
		toggleLocalPause: null,
		toggleOverlayMute: null,
		toggleOverlayVisibility: "F8",
		reloadOverlay: null,
	});

	expect(OVERLAY_PROFILE_FIELDS as readonly string[]).not.toContain("shortcuts");
	expect("shortcuts" in pickOverlayProfileSettings(normalized)).toBe(false);
	expect("shortcuts" in extractDefaults(normalized)).toBe(false);
});

test("v20 → v21 migrates portable overlayLayout defaults, clamps invalid fields and includes profiles", () => {
	const migrated = normalizeSettings({ schemaVersion: 20, volume: 45, guildId: "999" });
	expect(migrated).toMatchObject({
		schemaVersion: CURRENT_SCHEMA_VERSION,
		overlayLayout: defaultOverlayLayout,
		volume: 45,
		guildId: "999",
	});

	const normalized = normalizeSettings({
		schemaVersion: CURRENT_SCHEMA_VERSION,
		authorStyle: "lettering",
		overlayLayout: {
			media: { x: 180, y: -120, scale: 500, opacity: -10, locked: true },
			avatar: "invalid",
			caption: {
				font: "Impact",
				weight: 900,
				shadow: 45,
				align: "left",
				lineHeight: 1.5,
			},
		},
	});
	expect(normalized.overlayLayout).toEqual({
		media: { ...defaultPartStyle, x: 100, y: -100, scale: 400, opacity: 0, locked: true },
		avatar: defaultPartStyle,
		name: defaultPartStyle,
		caption: {
			...defaultPartStyle,
			font: "Impact",
			weight: 900,
			shadow: 30,
			align: "left",
			lineHeight: 1.5,
		},
	});

	expect(OVERLAY_PROFILE_FIELDS).toContain("overlayLayout");
	expect(pickOverlayProfileSettings(normalized).overlayLayout).toEqual(normalized.overlayLayout);
	expect(extractDefaults(normalized).overlayLayout).toEqual(normalized.overlayLayout);
});

test("v21 → v22 moves what the editor kept per part to the settings of the form", () => {
	const saved = {
		schemaVersion: 21,
		surpriseOverlay: true,
		mediaSize: 50,
		textSize: 40,
		textColor: "#EEEEEE",
		textPosition: "overlay-bottom",
		overlayLayout: {
			media: { x: 12, radius: 10, enterMs: 400, amplitude: 60, exitMs: 250, outline: 3 },
			avatar: { radius: 20, outlineColor: "#ff0000" },
			name: { color: "#00ff00", outline: 5, enterMs: 0, font: "Impact" },
			caption: { hidden: true, color: "#0000ff", outline: 4, outlineColor: "#123456" },
		},
	};
	const migrated = normalizeSettings(saved);
	expect(migrated).toMatchObject({
		schemaVersion: CURRENT_SCHEMA_VERSION,
		authorStyle: "lettering",
		mediaRadius: 54,
		entranceMs: 400,
		entranceScale: 40,
		exitMs: 250,
		ringColor: "#ff0000",
		haloColor: "#ff0000",
		nameColor: "#00ff00",
		nameOutline: 11,
		nameWave: false,
		captionVisible: false,
		textColor: "#0000ff",
		captionOutline: 10,
		captionOutlineColor: "#123456",
	});
	expect(migrated.overlayLayout).toEqual({
		media: { ...defaultPartStyle, x: 12, outline: 3 },
		avatar: { ...defaultPartStyle, radius: 20 },
		name: { ...defaultPartStyle, font: "Impact" },
		caption: defaultPartStyle,
	});
	// Loading the result again must not convert it twice.
	expect(normalizeSettings(migrated)).toEqual(migrated);
	// A 1.22 profile takes the same path.
	const { schemaVersion: _version, ...profile } = saved;
	expect(pickStoredProfileSettings(profile)).toMatchObject({
		nameColor: "#00ff00",
		captionVisible: false,
		overlayLayout: migrated.overlayLayout,
	});
});
