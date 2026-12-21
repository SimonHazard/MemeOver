import { expect, test } from "bun:test";
import { resolveBrowserSourceProfile } from "./browser-source";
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
for (const shape of [
	{ profile: { name: "Demo", settings } },
	{ name: "Demo", settings },
	{ name: "Demo", ...settings },
])
	test(`import shape ${Object.keys(shape).join()}`, () =>
		expect(parseOverlayProfileImport(JSON.stringify(shape))).toMatchObject({
			name: "Demo",
			settings,
		}));
test("profile names trim and truncate", () =>
	expect(
		parseOverlayProfileImport(JSON.stringify({ name: `  ${"a".repeat(60)}  `, settings })).name,
	).toBe("a".repeat(48)));
test("empty profile name rejected", () =>
	expect(() => parseOverlayProfileImport(JSON.stringify({ name: "  ", settings }))).toThrow(
		"Missing profile name",
	));
test("non-object settings rejected", () =>
	expect(() => parseOverlayProfileImport(JSON.stringify({ name: "x", settings: 5 }))).toThrow(
		"Missing profile settings",
	));
test("non JSON rejected", () => expect(() => parseOverlayProfileImport("not json")).toThrow());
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

test("notification duration survives profile export and old profiles preserve the current duration", () => {
	const custom = { ...profile, settings: { ...settings, connectionNotificationDuration: 12 } };
	expect(
		parseOverlayProfileImport(serializeOverlayProfile(custom)).settings
			.connectionNotificationDuration,
	).toBe(12);
	const { connectionNotificationDuration: _absent, ...legacy } = settings;
	const imported = parseOverlayProfileImport(JSON.stringify({ name: "Legacy", settings: legacy }));
	expect(imported.settings).not.toHaveProperty("connectionNotificationDuration");
	expect(
		resolveOverlayProfileSettings(imported.settings, custom.settings)
			.connectionNotificationDuration,
	).toBe(12);
});

test("classic snapshots restore their layout while partial profiles inherit it", () => {
	const { surpriseOverlay: _, surpriseStyle: _style, ...legacy } = settings;
	expect(resolveOverlayProfileSettings(legacy, settings).surpriseOverlay).toBe(false);
	expect(resolveOverlayProfileSettings({ mediaSize: 45 }, settings).surpriseOverlay).toBe(true);
});

test("complete historical profiles restore Classic on desktop and stream without resetting newer fields", () => {
	const {
		surpriseOverlay,
		surpriseStyle,
		connectionNotificationsEnabled,
		connectionNotificationPosition,
		connectionNotificationDuration,
		...v16
	} = settings;
	const { maxQueuedPerAuthor, ...v13 } = v16;
	const { showBotAppSources, ...original } = v13;
	const { mediaSize, ...partial } = v16;
	const current = {
		...DEFAULT_SETTINGS,
		surpriseOverlay: true,
		connectionNotificationDuration: 12,
	};
	for (const [snapshot, classic] of [
		[original, true],
		[v13, true],
		[v16, true],
		[partial, false],
		[{ ...v16, connectionNotificationDuration }, false],
		[{ ...v16, surpriseOverlay: true }, false],
		[{ ...v16, surpriseStyle }, false],
	] as const) {
		const imported = parseOverlayProfileImport(
			JSON.stringify({ name: "Legacy", settings: snapshot }),
		);
		const applied = resolveOverlayProfileSettings(
			imported.settings,
			pickOverlayProfileSettings(current),
		);
		expect(applied.surpriseOverlay).toBe(!classic);
		if (classic) expect(applied.connectionNotificationDuration).toBe(12);
		expect(resolveBrowserSourceProfile(imported.id, current, [imported])).toEqual(applied);
	}
});
