import { expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";

const events = new Map<string, (event: { payload: unknown }) => void>();
const notify = mock(() => {});
const staged = { version: "2", currentVersion: "1", body: null };
mock.module("sonner", () => ({ toast: { error: notify, success: notify } }));
mock.module("@/i18n", () => ({ default: { t: (key: string) => key } }));
const api = await import("@tauri-apps/api/event");
mock.module("@tauri-apps/api/event", () => ({
	...api,
	emit: async () => {},
	listen: async (name: string, handler: (event: { payload: unknown }) => void) =>
		events.set(name, handler),
}));
const core = await import("@tauri-apps/api/core");
mock.module("@tauri-apps/api/core", () => ({
	...core,
	invoke: async () => {
		events.get("queue-size-changed")?.({ payload: 3 });
		return {
			"ws-status-changed": "error",
			"ws-session-revoked": "TOKEN_ROTATED",
			"ws-join-error": "expired",
			"ws-features-changed": ["pause"],
			"guild-pause-changed": Date.now() + 60000,
			"queue-size-changed": 2,
			"member-count-changed": 5,
			"overlay-displaying-changed": true,
			"overlay-health-changed": "closed",
			"update-staged": staged,
			"update-available": false,
			"browser-source-status-changed": { port: 5000, error: null },
			"files-recovered": { settings: "backup" },
		};
	},
}));
test("reopening restores status silently, preserves concurrent changes and resumes live toasts", async () => {
	const { initSettingsStore } = await import("./store-init");
	const { useAppStore } = await import("./store");
	await initSettingsStore();
	expect(useAppStore.getState()).toMatchObject({
		wsStatus: "error",
		wsRevokedReason: "TOKEN_ROTATED",
		lastJoinError: "expired",
		serverFeatures: ["pause"],
		guildPaused: true,
		queueSize: 3,
		memberCount: 5,
		isDisplaying: true,
		overlayHealth: "closed",
		stagedUpdate: staged,
		updateAvailable: true,
		browserSourceRunningPort: 5000,
		filesRecovered: { settings: "backup" },
	});
	expect(notify).not.toHaveBeenCalled();
	events.get("ws-status-changed")?.({ payload: "connected" });
	events.get("ws-status-changed")?.({ payload: "connected" });
	expect(notify).toHaveBeenCalledTimes(1);
	expect(useAppStore.getState().wsRevokedReason).toBeNull();
	// New credentials end a revocation: their own answer is the one to show.
	events.get("ws-session-revoked")?.({ payload: "GUILD_UNREGISTERED" });
	events.get("ws-session-revoked")?.({ payload: null });
	expect(useAppStore.getState().wsRevokedReason).toBeNull();
	expect(notify).toHaveBeenCalledTimes(2);
	// An event missing from the native list would silently never be restored.
	const rust = readFileSync(
		new URL("../../src-tauri/src/settings_window.rs", import.meta.url),
		"utf8",
	);
	const list = rust.match(/for name in \[([\s\S]*?)\]/)?.[1] ?? "";
	const retained = [...list.matchAll(/"([a-z-]+)"/g)].map((match) => match[1]);
	// These carry names and captions: the page asks the overlay for them instead.
	retained.push("queue-snapshot-changed", "people-changed");
	expect(retained.sort()).toEqual([...events.keys()].sort());
});
