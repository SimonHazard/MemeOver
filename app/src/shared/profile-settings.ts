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

function isRecord(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === "object" && !Array.isArray(value);
}

export const MAX_PROFILE_NAME_LENGTH = 48;

export function sanitizeProfileName(name: string): string {
	return name.trim().slice(0, MAX_PROFILE_NAME_LENGTH);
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
 * Validates only the fields a saved or imported profile actually defines. A profile
 * written before a field existed must not reset that field to its default on apply.
 */
export function pickStoredProfileSettings(settings: unknown): Partial<OverlayProfileSettings> {
	if (!isRecord(settings)) return {};
	const normalized = pickOverlayProfileSettings(settings);
	return OVERLAY_PROFILE_FIELDS.reduce(
		(acc, key) => {
			if (key in settings) acc[key] = normalized[key] as never;
			return acc;
		},
		{} as Partial<OverlayProfileSettings>,
	);
}

// These fields shipped together in 1.8. A subset indicates a partial import.
const notificationFields = [
	"connectionNotificationsEnabled",
	"connectionNotificationPosition",
	"connectionNotificationDuration",
] as const;

function isClassicSnapshot(stored: Partial<OverlayProfileSettings>) {
	if ("surpriseOverlay" in stored || "surpriseStyle" in stored) return false;
	const notifications = notificationFields.filter((key) => key in stored).length;
	if (notifications !== 0 && notifications !== notificationFields.length) return false;
	// Full profiles gained bot sources in 1.3, the queue limit in 1.6, then notifications.
	if (notifications && !("maxQueuedPerAuthor" in stored)) return false;
	if ("maxQueuedPerAuthor" in stored && !("showBotAppSources" in stored)) return false;
	return OVERLAY_PROFILE_FIELDS.every(
		(key) =>
			key in stored ||
			key === "surpriseOverlay" ||
			key === "surpriseStyle" ||
			key === "maxQueuedPerAuthor" ||
			key === "showBotAppSources" ||
			notificationFields.some((field) => field === key),
	);
}

export function resolveOverlayProfileSettings(
	stored: Partial<OverlayProfileSettings>,
	current: OverlayProfileSettings,
): OverlayProfileSettings {
	return pickOverlayProfileSettings({
		...current,
		...stored,
		...(isClassicSnapshot(stored) ? { surpriseOverlay: false } : {}),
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
