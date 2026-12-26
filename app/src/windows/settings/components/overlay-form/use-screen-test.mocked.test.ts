import { afterEach, describe, expect, mock, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	type ActiveScreenTest,
	OVERLAY_SCREEN_TEST_READY,
	OVERLAY_SCREEN_TEST_STOP,
	OVERLAY_SCREEN_TEST_UPDATE,
} from "@/shared/screen-test";
import {
	DEFAULT_SETTINGS,
	type DisplayQueueItem,
	OVERLAY_PROFILE_FIELDS,
	type Settings,
} from "@/shared/types";
import { closeSettingsWindow, pageWork } from "../../settings-close";

// ─── Mock Tauri event bus ─────────────────────────────────────────────────────

type Handler = (event: { event: string; payload: unknown }) => void;
const listeners = new Map<string, Set<Handler>>();
const emitted: { event: string; payload?: unknown }[] = [];
let inTauri = true;

mock.module("@tauri-apps/api/core", () => ({
	isTauri: () => inTauri,
}));

mock.module("@tauri-apps/api/event", () => ({
	async emit(event: string, payload?: unknown) {
		emitted.push({ event, payload });
		for (const handler of [...(listeners.get(event) ?? [])]) {
			handler({ event, payload });
		}
	},
	async listen(event: string, handler: Handler) {
		let set = listeners.get(event);
		if (!set) {
			set = new Set();
			listeners.set(event, set);
		}
		set.add(handler);
		return () => {
			set?.delete(handler);
		};
	},
}));

const { createTauriScreenTestBridge, useScreenTest } = await import("./use-screen-test");
const { subscribeOverlayScreenTest } = await import(
	"@/windows/overlay/components/screen-test-overlay"
);

const localSample: DisplayQueueItem = {
	type: "MEDIA",
	media_type: "image",
	media_url: "/assets/preview-sample.png",
	text: "Live screen test",
	guild_id: "123456789012345678",
	channel_id: "987654321098765432",
	message_id: "111222333444555666",
	author_id: "memo-sample",
	author_username: "Camille",
	author_avatar_url: "/assets/memo-face.svg",
	timestamp: 123,
	queueId: "local-sample",
};

const secretSettings: Settings = {
	...DEFAULT_SETTINGS,
	guildId: "123456789012345678",
	token: "secret-token-must-never-leak",
	wsUrl: "wss://secret.example.com/ws",
	clientId: "secret-client-id-999",
	desktopOverlayMuted: true,
	mediaSize: 64,
	position: "bottom-right",
};

const flushMicrotasks = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

afterEach(() => {
	listeners.clear();
	emitted.length = 0;
	pageWork.clear();
	inTauri = true;
});

function ScreenTestHookProbe() {
	useScreenTest(secretSettings, localSample, true, 0);
	return null;
}

describe("useScreenTest and overlay screen-test bridge", () => {
	test("useScreenTest renders safely outside effects", () => {
		expect(renderToStaticMarkup(createElement(ScreenTestHookProbe))).toBe("");
	});

	test("does nothing outside Tauri", () => {
		inTauri = false;
		const bridge = createTauriScreenTestBridge();
		const stopOverlay = subscribeOverlayScreenTest({ onChange: () => {} });
		expect(bridge).toBeNull();
		expect(emitted).toEqual([]);
		stopOverlay();
	});

	test("streams only profile fields + sanitized local item and supports replayKey", async () => {
		const observed: Array<ActiveScreenTest | null> = [];
		const stopOverlay = subscribeOverlayScreenTest({
			onChange: (active) => observed.push(active),
		});
		await flushMicrotasks();

		const bridge = createTauriScreenTestBridge();
		if (!bridge) throw new Error("Expected Tauri screen-test bridge");
		await flushMicrotasks();

		try {
			bridge.sender.sync(secretSettings, localSample, true, 0);
			const last = observed[observed.length - 1];
			expect(last).not.toBeNull();
			expect(last?.profile.mediaSize).toBe(64);
			expect(last?.profile.position).toBe("bottom-right");
			expect(Object.keys(last?.profile ?? {}).sort()).toEqual([...OVERLAY_PROFILE_FIELDS].sort());
			expect(last?.item.guild_id).toBe("local");
			expect(last?.item.replayOf).toBe("screen-test");

			// Wire payload never contains credentials or machine prefs.
			const updateEvent = emitted.find((e) => e.event === OVERLAY_SCREEN_TEST_UPDATE);
			const serialized = JSON.stringify(updateEvent?.payload);
			expect(serialized).not.toContain("secret-token-must-never-leak");
			expect(serialized).not.toContain("123456789012345678");
			expect(serialized).not.toContain("secret.example.com");
			expect(serialized).not.toContain("secret-client-id-999");

			// Replay changes the rendered queueId immediately.
			const initialQueueId = last?.item.queueId;
			bridge.sender.sync(secretSettings, localSample, true, 1);
			const replayed = observed[observed.length - 1];
			expect(replayed?.item.queueId).not.toBe(initialQueueId);
			expect(replayed?.replayKey).toBe(1);
		} finally {
			bridge.cleanup();
			stopOverlay();
		}
	});

	test("stops reliably on settings hide, destroy, Rust global stop, and crash TTL expiration", async () => {
		let current: ActiveScreenTest | null = null;
		let scheduledExpire: (() => void) | null = null;

		const stopOverlay = subscribeOverlayScreenTest({
			onChange: (active) => {
				current = active;
			},
			ttlMs: 6_000,
			setTimeout: (cb) => {
				scheduledExpire = cb;
				return 1 as unknown as ReturnType<typeof setTimeout>;
			},
			clearTimeout: () => {
				scheduledExpire = null;
			},
		});
		await flushMicrotasks();

		const bridge = createTauriScreenTestBridge();
		if (!bridge) throw new Error("Expected Tauri screen-test bridge");
		await flushMicrotasks();

		try {
			// 1. Settings hidden while pageWork is active (win.hide()).
			bridge.sender.sync(secretSettings, localSample, true, 0);
			expect(current).not.toBeNull();
			pageWork.add(() => true);
			let hidden = false;
			await closeSettingsWindow({
				hide: async () => {
					hidden = true;
				},
				destroy: async () => {},
			});
			expect(hidden).toBe(true);
			expect(current).toBeNull();

			// 2. Re-enable and simulate overlay reload -> OVERLAY_SCREEN_TEST_READY resyncs immediately.
			bridge.sender.resume();
			expect(current).not.toBeNull();
			const beforeResyncCount = emitted.filter(
				(e) => e.event === OVERLAY_SCREEN_TEST_UPDATE,
			).length;
			for (const handler of listeners.get(OVERLAY_SCREEN_TEST_READY) ?? []) {
				handler({ event: OVERLAY_SCREEN_TEST_READY, payload: undefined });
			}
			expect(emitted.filter((e) => e.event === OVERLAY_SCREEN_TEST_UPDATE).length).toBe(
				beforeResyncCount + 1,
			);

			// 3. Rust WindowEvent::Destroyed emits global stop (null payload).
			for (const handler of listeners.get(OVERLAY_SCREEN_TEST_STOP) ?? []) {
				handler({ event: OVERLAY_SCREEN_TEST_STOP, payload: null });
			}
			expect(current).toBeNull();

			// 4. Crash expiration: TTL fires when settings stops sending heartbeats.
			bridge.sender.suspend();
			bridge.sender.resume();
			expect(current).not.toBeNull();
			const expire = scheduledExpire as (() => void) | null;
			if (!expire) throw new Error("Expected TTL timer to be scheduled");
			expire();
			expect(current).toBeNull();
		} finally {
			bridge.cleanup();
			stopOverlay();
		}
	});
});
