import { expect, test } from "bun:test";
import { resolveBrowserSourceProfile } from "./browser-source";
import {
	BEFORE_SURPRISE_PROFILE_ID,
	CLASSIC_LOOK,
	isProfileInUse,
	SURPRISE_LOOK,
	withBuiltInProfiles,
} from "./built-in-profiles";
import { createDefaultOverlayLayout, defaultPartStyle } from "./overlay-layout";
import {
	parseOverlayProfileImport,
	pickOverlayProfileSettings,
	pickStoredProfileSettings,
	resolveOverlayProfileSettings,
	serializeOverlayProfile,
} from "./profile-settings";
import { CURRENT_SCHEMA_VERSION, DEFAULT_SETTINGS, OVERLAY_PROFILE_FIELDS } from "./types";

const settings = pickOverlayProfileSettings(DEFAULT_SETTINGS);
const profile = { id: "test", name: "Demo", settings, createdAt: 1, updatedAt: 1 };
test("profile export envelope, fields and roundtrip", () => {
	const text = serializeOverlayProfile(profile);
	expect(text.endsWith("\n")).toBe(true);
	expect(JSON.parse(text)).toEqual({
		app: "MemeOver",
		schemaVersion: 1,
		settingsSchemaVersion: CURRENT_SCHEMA_VERSION,
		profile: { name: "Demo", settings },
	});
	expect(Object.keys(JSON.parse(text).profile.settings).sort()).toEqual(
		[...OVERLAY_PROFILE_FIELDS].sort(),
	);
	expect(parseOverlayProfileImport(text)).toMatchObject({ name: "Demo", settings });
});
test("empty profile name rejected", () =>
	expect(() => parseOverlayProfileImport(JSON.stringify({ name: "  ", settings }))).toThrow(
		"Missing profile name",
	));
test("non-object settings rejected", () =>
	expect(() => parseOverlayProfileImport(JSON.stringify({ name: "x", settings: 5 }))).toThrow(
		"Missing profile settings",
	));
test("profile saved before a field existed keeps the current value on apply", () => {
	const { maxQueuedPerAuthor: _absent, ...legacy } = settings;
	const imported = parseOverlayProfileImport(JSON.stringify({ name: "Legacy", settings: legacy }));
	expect("maxQueuedPerAuthor" in imported.settings).toBe(false);
	const current = { ...settings, maxQueuedPerAuthor: 0, duration: settings.duration + 1 };
	const applied = resolveOverlayProfileSettings(imported.settings, current);
	expect(applied.maxQueuedPerAuthor).toBe(0);
	expect(applied.duration).toBe(settings.duration);
});
test("stored profile still validates the fields it defines", () =>
	expect(pickStoredProfileSettings({ maxQueuedPerAuthor: 99, unknown: 1 })).toEqual({
		maxQueuedPerAuthor: 10,
	}));

test("profiles from before Surprise restore Classic on desktop and stream without resetting newer fields", () => {
	const legacy = Object.fromEntries(
		Object.entries(settings).filter(
			([field]) =>
				field !== "connectionNotificationDuration" &&
				(!(field in SURPRISE_LOOK) || field.startsWith("text") || field === "bgEnabled"),
		),
	);
	const current = {
		...DEFAULT_SETTINGS,
		connectionNotificationDuration: 12,
	};
	for (const [snapshot, authorStyle] of [
		[legacy, "badge"],
		[{ ...legacy, surpriseOverlay: false }, "badge"],
		[{ ...legacy, surpriseOverlay: true }, "lettering"],
	] as const) {
		const imported = parseOverlayProfileImport(
			JSON.stringify({ name: "Legacy", settings: snapshot }),
		);
		const applied = resolveOverlayProfileSettings(
			imported.settings,
			pickOverlayProfileSettings(current),
		);
		expect(applied).toMatchObject({
			authorStyle,
			connectionNotificationDuration: 12,
		});
		expect(resolveBrowserSourceProfile(imported.id, current, [imported])).toEqual(applied);
	}
});

test("the MemeOver profiles change the look and keep size, position and opacity", () => {
	const mine = pickOverlayProfileSettings({
		...DEFAULT_SETTINGS,
		...CLASSIC_LOOK,
		mediaSize: 35,
		position: "top-right",
		mediaOpacity: 50,
		textSize: 18,
		bgEnabled: true,
	});
	const [surprise, classic, own] = withBuiltInProfiles([profile]);
	const applied = resolveOverlayProfileSettings(surprise.settings, mine);
	expect(applied).toEqual({ ...mine, ...SURPRISE_LOOK });
	expect(resolveOverlayProfileSettings(classic.settings, applied)).toMatchObject({
		...CLASSIC_LOOK,
		textSize: 20,
		mediaSize: 35,
	});
	expect(own).toBe(profile);
	// A profile is a starting point: one changed setting and it no longer describes the display.
	expect(isProfileInUse(surprise, applied)).toBe(true);
	expect(isProfileInUse(surprise, { ...applied, haloColor: "#FF0000" })).toBe(false);
	expect(isProfileInUse(classic, applied)).toBe(false);

	// Classic never changes. The display it held until 1.23 is one of the user's own profiles.
	const former = { ...profile, id: BEFORE_SURPRISE_PROFILE_ID, settings: mine };
	expect(withBuiltInProfiles([profile, former])).toEqual([surprise, classic, profile, former]);
	expect(withBuiltInProfiles([{ ...former, settings: applied }])).toEqual([surprise, classic]);
});

test("overlayLayout survives profile export/import and older profiles restore a neutral layout", () => {
	const customLayout = {
		...createDefaultOverlayLayout(),
		caption: {
			...defaultPartStyle,
			atX: "right" as const,
			dx: -12,
			dy: 8,
			font: "Georgia" as const,
		},
	};
	const custom = { ...profile, settings: { ...settings, overlayLayout: customLayout } };
	const exported = serializeOverlayProfile(custom);
	expect(parseOverlayProfileImport(exported).settings.overlayLayout).toEqual(customLayout);

	const { overlayLayout: _absent, ...legacy } = settings;
	const importedLegacy = parseOverlayProfileImport(
		JSON.stringify({ name: "Pre-v21", settings: legacy }),
	);
	expect("overlayLayout" in importedLegacy.settings).toBe(false);
	expect(
		resolveOverlayProfileSettings(importedLegacy.settings, custom.settings).overlayLayout,
	).toEqual(createDefaultOverlayLayout());
});
