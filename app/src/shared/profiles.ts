import { Store } from "@tauri-apps/plugin-store";
import { CLASSIC_PROFILE_ID } from "./built-in-profiles";
import {
	normalizeProfile,
	parseOverlayProfileImport,
	pickOverlayProfileSettings,
	sanitizeProfileName,
} from "./profile-settings";
import type { OverlayProfile, OverlayProfileSettings } from "./types";

const PROFILE_STORE = "overlay-profiles.json";
const PROFILE_KEY = "profiles";

export async function loadOverlayProfiles(): Promise<OverlayProfile[]> {
	const store = await Store.load(PROFILE_STORE);
	const saved = await store.get<unknown>(PROFILE_KEY);
	if (!Array.isArray(saved)) return [];
	return saved
		.map(normalizeProfile)
		.filter((profile): profile is OverlayProfile => profile !== null)
		.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveOverlayProfiles(profiles: OverlayProfile[]): Promise<void> {
	const store = await Store.load(PROFILE_STORE);
	await store.set(PROFILE_KEY, profiles);
	await store.save();
}

/**
 * Both desktop windows can run the same migration on startup. Leaving a classic look replaces it.
 * Resolves with a function that brings back the previous backup.
 */
export async function backupClassicOverlay(settings: OverlayProfileSettings, replace = false) {
	const id = CLASSIC_PROFILE_ID;
	const profiles = await loadOverlayProfiles();
	const before = profiles.filter((profile) => profile.id === id);
	if (!replace && before.length > 0) return;
	const now = Date.now();
	await saveOverlayProfiles([
		{
			id,
			name: "MemeOver Classic",
			settings: pickOverlayProfileSettings(settings),
			createdAt: now,
			updatedAt: now,
		},
		...profiles.filter((profile) => profile.id !== id),
	]);
	return async () => {
		const current = await loadOverlayProfiles();
		await saveOverlayProfiles([...before, ...current.filter((profile) => profile.id !== id)]);
	};
}

export async function createOverlayProfile(
	name: string,
	settings: OverlayProfileSettings,
): Promise<OverlayProfile> {
	const profiles = await loadOverlayProfiles();
	const now = Date.now();
	const profile: OverlayProfile = {
		id: crypto.randomUUID(),
		name: sanitizeProfileName(name),
		settings: pickOverlayProfileSettings(settings),
		createdAt: now,
		updatedAt: now,
	};
	await saveOverlayProfiles([profile, ...profiles]);
	return profile;
}

export async function updateOverlayProfile(
	id: string,
	settings: OverlayProfileSettings,
): Promise<OverlayProfile | null> {
	const profiles = await loadOverlayProfiles();
	let updated: OverlayProfile | null = null;
	const next = profiles.map((profile) => {
		if (profile.id !== id) return profile;
		updated = {
			...profile,
			settings: pickOverlayProfileSettings(settings),
			updatedAt: Date.now(),
		};
		return updated;
	});
	await saveOverlayProfiles(next);
	return updated;
}

export async function deleteOverlayProfile(id: string): Promise<void> {
	const profiles = await loadOverlayProfiles();
	await saveOverlayProfiles(profiles.filter((profile) => profile.id !== id));
}

export async function importOverlayProfile(text: string): Promise<OverlayProfile> {
	const profile = parseOverlayProfileImport(text);
	const profiles = await loadOverlayProfiles();
	await saveOverlayProfiles([profile, ...profiles]);
	return profile;
}
