import { beforeEach, expect, mock, test } from "bun:test";
import { createEventModule, createMemoryStoreModule } from "../test-utils/tauri-mocks";
import {
	BEFORE_SURPRISE_PROFILE_ID,
	CLASSIC_LOOK,
	SURPRISE_LOOK,
	withBuiltInProfiles,
} from "./built-in-profiles";
import { DEFAULT_SETTINGS } from "./types";

const memory = createMemoryStoreModule();
const events = createEventModule();
let failure: "load" | "save" | "emit" | null = null;
mock.module("@tauri-apps/plugin-store", () => ({
	Store: {
		async load(name: string) {
			if (failure === "load") {
				failure = null;
				throw new Error("Simulated load failure");
			}
			const store = await memory.module.Store.load(name);
			return {
				...store,
				async save() {
					if (failure === "save") {
						failure = null;
						throw new Error("Simulated save failure");
					}
					await store.save();
				},
			};
		},
	},
}));
mock.module("@tauri-apps/api/event", () => ({
	...events.module,
	async emit(event: string, payload?: unknown) {
		if (failure === "emit") {
			failure = null;
			throw new Error("Simulated emit failure");
		}
		await events.module.emit(event, payload);
	},
}));
const { loadSettings, patchSettings } = await import("./settings");
const {
	backupDisplay,
	createOverlayProfile,
	loadDisplayBackups,
	loadOverlayProfiles,
	saveOverlayProfiles,
	updateOverlayProfile,
} = await import("./profiles");
const { resolveOverlayProfileSettings } = await import("./profile-settings");

beforeEach(() => {
	failure = null;
	memory.stores.clear();
	memory.saves.clear();
	events.emitted.length = 0;
	memory.stores.set(
		"settings.json",
		new Map([["settings", { ...DEFAULT_SETTINGS, clientId: "test-client-id", volume: 50 }]]),
	);
});

test("concurrent edits preserve both fields and emit each persisted state in order", async () => {
	const [volume, anonymous] = await Promise.all([
		patchSettings((settings) => ({ ...settings, volume: 25 })),
		patchSettings((settings) => ({ ...settings, hideAnonymous: true })),
	]);
	expect(volume).toMatchObject({ volume: 25, hideAnonymous: false });
	expect(anonymous).toMatchObject({ volume: 25, hideAnonymous: true });
	expect(await loadSettings()).toEqual(anonymous);
	expect(memory.saves.get("settings.json")).toBe(2);
	expect(events.emitted).toEqual([
		{ event: "settings-changed", payload: volume },
		{ event: "settings-changed", payload: anonymous },
	]);
});

test("concurrent first-run edits share the initialized client identity", async () => {
	memory.stores.clear();
	const [volume, anonymous] = await Promise.all([
		patchSettings((settings) => ({ ...settings, volume: 25 })),
		patchSettings((settings) => ({ ...settings, hideAnonymous: true })),
	]);
	expect(anonymous).toMatchObject({
		clientId: volume.clientId,
		volume: 25,
		hideAnonymous: true,
	});
	expect(anonymous.clientId.length).toBeGreaterThanOrEqual(8);
	expect(await loadSettings()).toEqual(anonymous);
});

test("concurrent edits to the same field run in call order against the latest value", async () => {
	const results = await Promise.all(
		Array.from({ length: 3 }, () =>
			patchSettings((settings) => ({ ...settings, volume: settings.volume + 1 })),
		),
	);
	expect(results.map((settings) => settings.volume)).toEqual([51, 52, 53]);
	expect((await loadSettings()).volume).toBe(53);
});

test("a throwing mutator rejects its caller and the queued edit still runs", async () => {
	const [failed, succeeded] = await Promise.allSettled([
		patchSettings(() => {
			throw new Error("Simulated mutator failure");
		}),
		patchSettings((settings) => ({ ...settings, hideAnonymous: true })),
	]);
	expect(failed).toMatchObject({
		status: "rejected",
		reason: new Error("Simulated mutator failure"),
	});
	expect(succeeded).toMatchObject({
		status: "fulfilled",
		value: { volume: 50, hideAnonymous: true },
	});
	expect(await loadSettings()).toMatchObject({ volume: 50, hideAnonymous: true });
	expect(events.emitted).toHaveLength(1);
});

for (const stage of ["load", "save", "emit"] as const) {
	test(`a ${stage} failure rejects its caller without blocking queued and later edits`, async () => {
		failure = stage;
		const [failed, succeeded] = await Promise.allSettled([
			patchSettings((settings) => ({ ...settings, volume: 25 })),
			patchSettings((settings) => ({ ...settings, hideAnonymous: true })),
		]);
		expect(failed).toMatchObject({
			status: "rejected",
			reason: new Error(`Simulated ${stage} failure`),
		});
		expect(succeeded).toMatchObject({ status: "fulfilled", value: { hideAnonymous: true } });
		const later = await patchSettings((settings) => ({ ...settings, historyAutoPurge: false }));
		expect(later).toMatchObject({ hideAnonymous: true, historyAutoPurge: false });
		expect(await loadSettings()).toEqual(later);
	});
}

test("upgrading backs up the old display once without connection details", async () => {
	memory.stores
		.get("settings.json")
		?.set("settings", { schemaVersion: 16, mediaSize: 49, token: "private" });
	await Promise.all([loadSettings(), loadSettings()]);
	await loadSettings();
	const profiles = memory.stores.get("overlay-profiles.json")?.get("profiles");
	expect(profiles).toEqual([
		expect.objectContaining({
			name: "Before Surprise",
			settings: expect.objectContaining({ mediaSize: 49, authorStyle: "badge" }),
		}),
	]);
	expect(JSON.stringify(profiles)).not.toContain("private");
});

const surprise = { ...DEFAULT_SETTINGS, ...SURPRISE_LOOK };
const classic = { ...DEFAULT_SETTINGS, ...CLASSIC_LOOK };
const sizes = async () => (await loadDisplayBackups()).map(({ settings }) => settings.mediaSize);

test("the last three displays replaced by a profile are kept apart from the profiles", async () => {
	for (const mediaSize of [10, 20, 30, 40]) {
		await backupDisplay({ ...classic, mediaSize, nameColor: "#123456" }, surprise);
		// The date orders them.
		await Bun.sleep(2);
	}
	expect(await sizes()).toEqual([40, 30, 20]);
	// Replacing the same display again only moves it first.
	await backupDisplay({ ...classic, mediaSize: 20, nameColor: "#123456" }, surprise);
	expect(await sizes()).toEqual([20, 40, 30]);
	expect(await loadOverlayProfiles()).toEqual([]);
	const [{ settings }] = await loadDisplayBackups();
	expect(resolveOverlayProfileSettings(settings, surprise)).toMatchObject({
		authorStyle: "badge",
		mediaSize: 20,
		nameColor: "#123456",
	});
});

test("a display that a profile already holds needs no backup", async () => {
	// MemeOver Classic restores it.
	expect(await backupDisplay(classic, surprise)).toBeUndefined();
	// Nothing would change.
	const mine = { ...classic, nameColor: "#123456" };
	expect(await backupDisplay(mine, mine)).toBeUndefined();
	await createOverlayProfile("Mine", mine);
	expect(await backupDisplay(mine, surprise)).toBeUndefined();
	expect(await loadDisplayBackups()).toEqual([]);

	// Surprise keeps this size, but nothing would bring it back once changed there.
	await backupDisplay({ ...classic, mediaSize: 20 }, { ...surprise, mediaSize: 20 });
	expect(await sizes()).toEqual([20]);
});

test("undoing a profile puts the former backups back", async () => {
	await backupDisplay({ ...classic, mediaSize: 20 }, surprise);
	const undo = await backupDisplay({ ...classic, mediaSize: 30 }, surprise);
	expect(await sizes()).toHaveLength(2);
	await undo?.();
	expect(await sizes()).toEqual([20]);
});

test("replacing the display kept from before Surprise leaves an ordinary, visible profile", async () => {
	const classic = { ...DEFAULT_SETTINGS, ...CLASSIC_LOOK };
	const surprise = { ...DEFAULT_SETTINGS, ...SURPRISE_LOOK };
	const own = await createOverlayProfile("Mine", classic);
	const former = { ...own, id: BEFORE_SURPRISE_PROFILE_ID, name: "stored name" };
	await saveOverlayProfiles([former, own]);
	await updateOverlayProfile({ id: former.id, name: "Before the Surprise effect" }, surprise);
	const saved = await loadOverlayProfiles();
	expect(saved[0].id).not.toBe(BEFORE_SURPRISE_PROFILE_ID);
	expect(saved[0].name).toBe("Before the Surprise effect");
	expect(saved[0].settings).toMatchObject(SURPRISE_LOOK);
	expect(saved[1]).toEqual(own);
	expect(withBuiltInProfiles(saved).slice(2)).toEqual(saved);
});
