import { emit } from "@tauri-apps/api/event";
import { Store } from "@tauri-apps/plugin-store";
import { BEFORE_SURPRISE_PROFILE_ID, withBuiltInProfiles } from "./built-in-profiles";
import {
	normalizeProfile,
	parseOverlayProfileImport,
	pickOverlayProfileSettings,
	resolveOverlayProfileSettings,
	sanitizeProfileName,
} from "./profile-settings";
import { DEFAULT_SETTINGS, type OverlayProfile, type OverlayProfileSettings } from "./types";

const PROFILE_STORE = "overlay-profiles.json";
const PROFILE_KEY = "profiles";
const BACKUP_KEY = "backups";
export const MAX_DISPLAY_BACKUPS = 3;

async function loadProfiles(key: string): Promise<OverlayProfile[]> {
	const store = await Store.load(PROFILE_STORE);
	const saved = await store.get<unknown>(key);
	if (!Array.isArray(saved)) return [];
	return saved
		.map(normalizeProfile)
		.filter((profile): profile is OverlayProfile => profile !== null)
		.sort((a, b) => b.updatedAt - a.updatedAt);
}

async function saveProfiles(key: string, profiles: OverlayProfile[]): Promise<void> {
	const store = await Store.load(PROFILE_STORE);
	await store.set(key, profiles);
	await store.save();
	// store_backup.rs keeps a copy of what was just saved.
	await emit("overlay-profiles-saved");
}

export function loadOverlayProfiles(): Promise<OverlayProfile[]> {
	return loadProfiles(PROFILE_KEY);
}

export function saveOverlayProfiles(profiles: OverlayProfile[]): Promise<void> {
	return saveProfiles(PROFILE_KEY, profiles);
}

/** Both desktop windows can run the same migration on startup. */
export async function saveDisplayBeforeSurprise(settings: OverlayProfileSettings): Promise<void> {
	const id = BEFORE_SURPRISE_PROFILE_ID;
	const profiles = await loadOverlayProfiles();
	if (profiles.some((profile) => profile.id === id)) return;
	const now = Date.now();
	await saveOverlayProfiles([
		{
			id,
			name: "Before Surprise",
			settings: pickOverlayProfileSettings(settings),
			createdAt: now,
			updatedAt: now,
		},
		...profiles,
	]);
}

/** The displays replaced by a profile, last one first. */
export function loadDisplayBackups(): Promise<OverlayProfile[]> {
	return loadProfiles(BACKUP_KEY);
}

const sameDisplay = (a: OverlayProfileSettings, b: OverlayProfileSettings) =>
	JSON.stringify(a) === JSON.stringify(b);

/**
 * Keeps the display a profile is about to replace, unless a listed profile already holds all of it.
 * Resolves with a function that undoes it.
 */
export async function backupDisplay(
	previous: OverlayProfileSettings,
	next: OverlayProfileSettings,
) {
	const replaced = pickOverlayProfileSettings(previous);
	const factory = pickOverlayProfileSettings(DEFAULT_SETTINGS);
	const profiles = withBuiltInProfiles(await loadOverlayProfiles());
	if (
		sameDisplay(replaced, pickOverlayProfileSettings(next)) ||
		// A built-in profile leaves out the size and position, which the user can change after applying
		// the next one. It only holds a display that kept the factory ones.
		profiles.some(({ settings }) =>
			sameDisplay(resolveOverlayProfileSettings(settings, factory), replaced),
		)
	)
		return;
	const backups = await loadDisplayBackups();
	const now = Date.now();
	await saveProfiles(
		BACKUP_KEY,
		[
			{
				id: crypto.randomUUID(),
				name: "Backup",
				settings: replaced,
				createdAt: now,
				updatedAt: now,
			},
			...backups.filter(
				({ settings }) => !sameDisplay(pickOverlayProfileSettings(settings), replaced),
			),
		].slice(0, MAX_DISPLAY_BACKUPS),
	);
	return () => saveProfiles(BACKUP_KEY, backups);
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
	{ id, name }: Pick<OverlayProfile, "id" | "name">,
	settings: OverlayProfileSettings,
): Promise<OverlayProfile | null> {
	const profiles = await loadOverlayProfiles();
	let updated: OverlayProfile | null = null;
	const next = profiles.map((profile) => {
		if (profile.id !== id) return profile;
		updated = {
			...profile,
			// It no longer holds what came before Surprise, and that id hides a profile in its style.
			...(id === BEFORE_SURPRISE_PROFILE_ID && {
				id: crypto.randomUUID(),
				name: sanitizeProfileName(name),
			}),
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
