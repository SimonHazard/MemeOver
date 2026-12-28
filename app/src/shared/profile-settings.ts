import { styleFromFormerLook } from "./built-in-profiles";
import { defaultOverlayLayout } from "./overlay-layout";
import { normalizeSettings } from "./settings-normalization";
import {
	CURRENT_SCHEMA_VERSION,
	OVERLAY_PROFILE_FIELDS,
	type OverlayProfile,
	type OverlayProfileSettings,
} from "./types";

const EXPORT_SCHEMA_VERSION = 1;

interface OverlayProfileExport {
	app: "MemeOver";
	schemaVersion: typeof EXPORT_SCHEMA_VERSION;
	settingsSchemaVersion: typeof CURRENT_SCHEMA_VERSION;
	profile: {
		name: string;
		settings: Partial<OverlayProfileSettings>;
	};
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === "object" && !Array.isArray(value);
}

export const MAX_PROFILE_NAME_LENGTH = 48;

export function sanitizeProfileName(name: string): string {
	// The cut can fall in the middle of an emoji.
	return name
		.trim()
		.slice(0, MAX_PROFILE_NAME_LENGTH)
		.replace(/[\uD800-\uDBFF]$/, "");
}

export function pickOverlayProfileSettings(settings: unknown): OverlayProfileSettings {
	const normalized = normalizeSettings({
		schemaVersion: CURRENT_SCHEMA_VERSION,
		...(isRecord(settings) ? settings : {}),
	});
	return OVERLAY_PROFILE_FIELDS.reduce((acc, key) => {
		acc[key] = normalized[key] as never;
		return acc;
	}, {} as OverlayProfileSettings);
}

/**
 * Validates only the fields a saved or imported profile actually defines. The resolver
 * chooses a fallback for fields added in later versions.
 */
export function pickStoredProfileSettings(settings: unknown): Partial<OverlayProfileSettings> {
	if (!isRecord(settings)) return {};
	const former = "surpriseOverlay" in settings && !("authorStyle" in settings);
	const source = former ? { ...settings, ...styleFromFormerLook(settings) } : settings;
	const normalized = pickOverlayProfileSettings(source);
	return OVERLAY_PROFILE_FIELDS.reduce(
		(acc, key) => {
			if (key in source) acc[key] = normalized[key] as never;
			return acc;
		},
		{} as Partial<OverlayProfileSettings>,
	);
}

export function resolveOverlayProfileSettings(
	stored: Partial<OverlayProfileSettings>,
	current: OverlayProfileSettings,
): OverlayProfileSettings {
	// Profiles saved or exported before the look could be changed were classic, with every part in place.
	const style = "authorStyle" in stored ? {} : styleFromFormerLook(stored);
	return pickOverlayProfileSettings({
		...current,
		overlayLayout: defaultOverlayLayout,
		...style,
		...stored,
	});
}

export function normalizeProfile(raw: unknown): OverlayProfile | null {
	if (!isRecord(raw)) return null;
	const now = Date.now();
	const name = typeof raw.name === "string" ? sanitizeProfileName(raw.name) : "";
	if (!name) return null;
	if (!isRecord(raw.settings)) return null;

	return {
		id: typeof raw.id === "string" && raw.id.length > 0 ? raw.id : crypto.randomUUID(),
		name,
		settings: pickStoredProfileSettings(raw.settings),
		createdAt: typeof raw.createdAt === "number" ? raw.createdAt : now,
		updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : now,
	};
}

export function serializeOverlayProfile(profile: OverlayProfile): string {
	const payload: OverlayProfileExport = {
		app: "MemeOver",
		schemaVersion: EXPORT_SCHEMA_VERSION,
		settingsSchemaVersion: CURRENT_SCHEMA_VERSION,
		profile: {
			name: profile.name,
			settings: pickStoredProfileSettings(profile.settings),
		},
	};
	return `${JSON.stringify(payload, null, 2)}\n`;
}

export function parseOverlayProfileImport(text: string): OverlayProfile {
	const raw: unknown = JSON.parse(text);
	const now = Date.now();
	let name = "";
	let settingsSource: unknown = raw;

	if (isRecord(raw) && isRecord(raw.profile)) {
		name = typeof raw.profile.name === "string" ? raw.profile.name : "";
		settingsSource = raw.profile.settings;
	} else if (isRecord(raw)) {
		name = typeof raw.name === "string" ? raw.name : "";
		settingsSource = raw.settings ?? raw;
	}

	const cleanName = sanitizeProfileName(name);
	if (!cleanName) throw new Error("Missing profile name");
	if (!isRecord(settingsSource)) throw new Error("Missing profile settings");

	return {
		id: crypto.randomUUID(),
		name: cleanName,
		settings: pickStoredProfileSettings(settingsSource),
		createdAt: now,
		updatedAt: now,
	};
}
