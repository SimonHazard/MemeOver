import { describe, expect, test } from "bun:test";
import { shouldLogToHistory } from "./history-expiry";
import {
	applyScreenTestStop,
	applyScreenTestUpdate,
	buildScreenTestQueueId,
	createScreenTestSender,
	expireScreenTest,
	INITIAL_SCREEN_TEST_RECEIVER_STATE,
	isLocalScreenTestUrl,
	parseScreenTestStop,
	parseScreenTestUpdate,
	type ScreenTestStopPayload,
	type ScreenTestUpdatePayload,
	sanitizeScreenTestItem,
	shouldShowScreenTest,
} from "./screen-test";
import {
	DEFAULT_SETTINGS,
	type DisplayQueueItem,
	OVERLAY_PROFILE_FIELDS,
	type Settings,
} from "./types";

function makeLocalImage(overrides: Partial<Extract<DisplayQueueItem, { type: "MEDIA" }>> = {}) {
	return {
		type: "MEDIA" as const,
		media_type: "image" as const,
		media_url: "/assets/preview-sample.png",
		text: "Preview caption",
		guild_id: "123456789012345678",
		channel_id: "987654321098765432",
		message_id: "111222333444555666",
		author_id: "memo-sample",
		author_username: "Camille",
		author_avatar_url: "/assets/memo-face.svg",
		timestamp: 1_700_000_000_000,
		queueId: "sample-1",
		...overrides,
	} satisfies DisplayQueueItem;
}

function makeSettingsWithSecrets(overrides: Partial<Settings> = {}): Settings {
	return {
		...DEFAULT_SETTINGS,
		guildId: "123456789012345678",
		token: "super-secret-bot-token",
		wsUrl: "wss://private-bot.example.com/ws",
		clientId: "secret-client-id-123456",
		desktopOverlayMuted: true,
		mutedAuthors: [
			{
				id: "555666777888999000",
				username: "MutedFriend",
				avatarUrl: "https://cdn.discordapp.com/avatars/1/a.png",
				mutedAt: 1000,
			},
		],
		...overrides,
	};
}

function createFakeClock() {
	let currentTime = 1_000;
	let nextId = 1;
	const timeouts = new Map<number, { due: number; fn: () => void }>();
	const intervals = new Map<number, { every: number; next: number; fn: () => void }>();

	return {
		now: () => currentTime,
		setTimeout: (fn: () => void, ms: number) => {
			const id = nextId++;
			timeouts.set(id, { due: currentTime + ms, fn });
			return id as unknown as ReturnType<typeof setTimeout>;
		},
		clearTimeout: (id: ReturnType<typeof setTimeout>) => {
			timeouts.delete(id as unknown as number);
		},
		setInterval: (fn: () => void, ms: number) => {
			const id = nextId++;
			intervals.set(id, { every: ms, next: currentTime + ms, fn });
			return id as unknown as ReturnType<typeof setInterval>;
		},
		clearInterval: (id: ReturnType<typeof setInterval>) => {
			intervals.delete(id as unknown as number);
		},
		advance: (ms: number) => {
			const target = currentTime + ms;
			while (true) {
				let nextDue = Number.POSITIVE_INFINITY;
				let kind: "timeout" | "interval" | null = null;
				let chosenId = -1;

				for (const [id, entry] of timeouts) {
					if (entry.due <= target && entry.due < nextDue) {
						nextDue = entry.due;
						kind = "timeout";
						chosenId = id;
					}
				}
				for (const [id, entry] of intervals) {
					if (entry.next <= target && entry.next < nextDue) {
						nextDue = entry.next;
						kind = "interval";
						chosenId = id;
					}
				}
				if (kind === null) break;
				currentTime = nextDue;
				if (kind === "timeout") {
					const entry = timeouts.get(chosenId);
					timeouts.delete(chosenId);
					entry?.fn();
				} else {
					const entry = intervals.get(chosenId);
					if (entry) {
						entry.next = currentTime + entry.every;
						entry.fn();
					}
				}
			}
			currentTime = target;
		},
		pendingTimers: () => timeouts.size + intervals.size,
	};
}

describe("isLocalScreenTestUrl", () => {
	test("accepts bundled paths, local data/blob media URLs, and Tauri/localhost origins", () => {
		expect(isLocalScreenTestUrl("/assets/preview.png")).toBe(true);
		expect(isLocalScreenTestUrl("data:image/svg+xml,<svg/>")).toBe(true);
		expect(isLocalScreenTestUrl("data:audio/wav;base64,UklGRg==")).toBe(true);
		expect(isLocalScreenTestUrl("data:video/webm;base64,GkXf")).toBe(true);
		expect(isLocalScreenTestUrl("tauri://localhost/assets/demo.png")).toBe(true);
		expect(isLocalScreenTestUrl("http://tauri.localhost/assets/demo.png")).toBe(true);
		expect(isLocalScreenTestUrl("https://tauri.localhost/assets/demo.png")).toBe(true);
		expect(isLocalScreenTestUrl("http://localhost:1420/src/assets/demo.png")).toBe(true);
		expect(isLocalScreenTestUrl("blob:http://localhost:1420/1234-5678")).toBe(true);
		expect(isLocalScreenTestUrl("https://app.internal/assets/a.png", "https://app.internal")).toBe(
			true,
		);
	});

	test("rejects remote URLs, traversal, scripts, and file URLs", () => {
		expect(isLocalScreenTestUrl("")).toBe(false);
		expect(isLocalScreenTestUrl("https://cdn.discordapp.com/attachments/1/2/a.png")).toBe(false);
		expect(isLocalScreenTestUrl("https://example.com/a.png")).toBe(false);
		expect(isLocalScreenTestUrl("//example.com/a.png")).toBe(false);
		expect(isLocalScreenTestUrl("/assets/../secret.json")).toBe(false);
		expect(isLocalScreenTestUrl("javascript:alert(1)")).toBe(false);
		expect(isLocalScreenTestUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
		expect(isLocalScreenTestUrl("file:///etc/passwd")).toBe(false);
		expect(isLocalScreenTestUrl("blob:https://example.com/1234")).toBe(false);
	});
});

describe("sanitizeScreenTestItem", () => {
	test("strips Discord IDs, preserves local sample fields, and prevents history logging", () => {
		const sanitized = sanitizeScreenTestItem(
			makeLocalImage({
				author_id: "123456789012345678",
				author_avatar_url: "https://cdn.discordapp.com/avatars/1/a.png",
			}),
		);
		expect(sanitized).not.toBeNull();
		if (sanitized?.type !== "MEDIA") throw new Error("Expected sanitized media item");
		expect(sanitized.guild_id).toBe("local");
		expect(sanitized.channel_id).toBe("local");
		expect(sanitized.message_id).toBe("screen-test");
		expect(sanitized.author_id).toBe("screen-test");
		expect(sanitized.author_avatar_url).toBe("");
		expect(sanitized.media_url).toBe("/assets/preview-sample.png");
		expect(shouldLogToHistory(sanitized)).toBe(false);
	});

	test("keeps non-snowflake local author IDs and local avatar URLs", () => {
		const sanitized = sanitizeScreenTestItem(makeLocalImage());
		expect(sanitized?.author_id).toBe("memo-sample");
		expect(sanitized?.author_avatar_url).toBe("/assets/memo-face.svg");
	});

	test("rejects media samples with external URLs", () => {
		const rejected = sanitizeScreenTestItem(
			makeLocalImage({ media_url: "https://cdn.discordapp.com/attachments/1/2/a.png" }),
		);
		expect(rejected).toBeNull();
	});

	test("sanitizes TEXT items cleanly", () => {
		const sanitized = sanitizeScreenTestItem({
			type: "TEXT",
			text: "Hello overlay",
			guild_id: "123456789012345678",
			channel_id: "987654321098765432",
			message_id: "111222333444555666",
			author_id: "local-author",
			author_username: "Camille",
			author_avatar_url: "",
			timestamp: 42,
			queueId: "text-sample",
		});
		expect(sanitized).toMatchObject({
			type: "TEXT",
			text: "Hello overlay",
			guild_id: "local",
			channel_id: "local",
			author_id: "local-author",
			replayOf: "screen-test",
		});
		expect(sanitized && shouldLogToHistory(sanitized)).toBe(false);
	});
});

describe("parseScreenTestUpdate and receiver state machine", () => {
	test("keeps only OVERLAY_PROFILE_FIELDS and strips secrets", () => {
		const parsed = parseScreenTestUpdate({
			sessionId: "sess-1",
			seq: 1,
			replayKey: 0,
			profile: makeSettingsWithSecrets({ mediaSize: 72, position: "top-right" }),
			item: makeLocalImage(),
		});
		expect(parsed).not.toBeNull();
		if (!parsed) throw new Error("Expected parsed payload");
		expect(Object.keys(parsed.profile).sort()).toEqual([...OVERLAY_PROFILE_FIELDS].sort());
		expect("token" in parsed.profile).toBe(false);
		expect("guildId" in parsed.profile).toBe(false);
		expect("wsUrl" in parsed.profile).toBe(false);
		expect("clientId" in parsed.profile).toBe(false);
		expect("desktopOverlayMuted" in parsed.profile).toBe(false);
		expect(parsed.profile.mediaSize).toBe(72);
		expect(parsed.profile.position).toBe("top-right");
	});

	test("keeps queueId stable during profile edits and changes it on replay or sample switch", () => {
		const imgA = sanitizeScreenTestItem(makeLocalImage({ media_url: "/assets/a.png" }));
		const imgB = sanitizeScreenTestItem(makeLocalImage({ media_url: "/assets/b.png" }));
		if (!imgA || !imgB) throw new Error("Expected local images to sanitize");
		const q1 = buildScreenTestQueueId("s1", imgA, 0);
		const q2 = buildScreenTestQueueId("s1", imgA, 0);
		const qReplay = buildScreenTestQueueId("s1", imgA, 1);
		const qOther = buildScreenTestQueueId("s1", imgB, 0);
		const qNewSession = buildScreenTestQueueId("s2", imgA, 0);

		expect(q1).toBe(q2);
		expect(qReplay).not.toBe(q1);
		expect(qOther).not.toBe(q1);
		expect(qNewSession).not.toBe(q1);
	});

	test("rejects out-of-order updates and late updates after session or global stop", () => {
		const baseItem = sanitizeScreenTestItem(makeLocalImage());
		if (!baseItem) throw new Error("Expected baseItem");
		const parsedBase = parseScreenTestUpdate({
			sessionId: "a",
			seq: 1,
			replayKey: 0,
			profile: DEFAULT_SETTINGS,
			item: baseItem,
		});
		if (!parsedBase) throw new Error("Expected parsedBase");
		const { profile } = parsedBase;

		let state = INITIAL_SCREEN_TEST_RECEIVER_STATE;
		const r1 = applyScreenTestUpdate(state, {
			sessionId: "a",
			seq: 2,
			replayKey: 0,
			profile: { ...profile, mediaSize: 65 },
			item: baseItem,
		});
		expect(r1.accepted).toBe(true);
		state = r1.state;

		// Out-of-order packet from the same session is rejected.
		const rStale = applyScreenTestUpdate(state, {
			sessionId: "a",
			seq: 1,
			replayKey: 0,
			profile: { ...profile, mediaSize: 30 },
			item: baseItem,
		});
		expect(rStale.accepted).toBe(false);
		expect(state.active?.profile.mediaSize).toBe(65);

		// Start newer session b; late stop for session a must NOT kill session b.
		const rB = applyScreenTestUpdate(state, {
			sessionId: "b",
			seq: 1,
			replayKey: 0,
			profile: { ...profile, mediaSize: 80 },
			item: baseItem,
		});
		state = rB.state;
		// An in-flight update from the replaced editor must not reclaim the screen.
		expect(
			applyScreenTestUpdate(state, {
				sessionId: "a",
				seq: 3,
				replayKey: 0,
				profile,
				item: baseItem,
			}).accepted,
		).toBe(false);
		state = applyScreenTestStop(state, { sessionId: "a" });
		expect(state.active?.sessionId).toBe("b");

		// Late update for stopped session a is rejected.
		const rLateA = applyScreenTestUpdate(state, {
			sessionId: "a",
			seq: 3,
			replayKey: 0,
			profile,
			item: baseItem,
		});
		expect(rLateA.accepted).toBe(false);

		// Global stop (null payload from Rust WindowEvent::Destroyed) clears b and blocks late b updates.
		state = applyScreenTestStop(state, parseScreenTestStop(null));
		expect(state.active).toBeNull();
		const rLateB = applyScreenTestUpdate(state, {
			sessionId: "b",
			seq: 2,
			replayKey: 0,
			profile,
			item: baseItem,
		});
		expect(rLateB.accepted).toBe(false);
	});

	test("expireScreenTest only expires matching (sessionId, seq)", () => {
		const parsed = parseScreenTestUpdate({
			sessionId: "s1",
			seq: 1,
			replayKey: 0,
			profile: DEFAULT_SETTINGS,
			item: makeLocalImage(),
		});
		if (!parsed) throw new Error("Expected parsed payload");
		let state = applyScreenTestUpdate(INITIAL_SCREEN_TEST_RECEIVER_STATE, parsed).state;
		state = applyScreenTestUpdate(state, { ...parsed, seq: 2 }).state;

		// Stale timer for seq 1 does not clear active seq 2.
		expect(expireScreenTest(state, "s1", 1).active).not.toBeNull();
		// Matching timer for seq 2 clears active.
		expect(expireScreenTest(state, "s1", 2).active).toBeNull();
	});
});

describe("shouldShowScreenTest", () => {
	const parsed = parseScreenTestUpdate({
		sessionId: "s1",
		seq: 1,
		replayKey: 0,
		profile: DEFAULT_SETTINGS,
		item: makeLocalImage(),
	});
	if (!parsed) throw new Error("Expected parsed payload");
	const active = applyScreenTestUpdate(INITIAL_SCREEN_TEST_RECEIVER_STATE, parsed).state.active;
	if (!active) throw new Error("Expected active screen test");

	test("shows when overlay is alive and live playback is idle", () => {
		expect(
			shouldShowScreenTest({
				active,
				overlayHealth: "alive",
				isDisplaying: false,
				playbackEnabled: true,
				localPaused: false,
				queueLength: 0,
			}),
		).toBe(true);
	});

	test("yields while a real item is displaying or queued to play next", () => {
		expect(
			shouldShowScreenTest({
				active,
				overlayHealth: "alive",
				isDisplaying: true,
				playbackEnabled: true,
				localPaused: false,
				queueLength: 0,
			}),
		).toBe(false);
		expect(
			shouldShowScreenTest({
				active,
				overlayHealth: "alive",
				isDisplaying: false,
				playbackEnabled: true,
				localPaused: false,
				queueLength: 1,
			}),
		).toBe(false);
	});

	test("hides when overlay window is closed or inactive", () => {
		expect(
			shouldShowScreenTest({
				active,
				overlayHealth: "closed",
				isDisplaying: false,
				playbackEnabled: true,
				localPaused: false,
				queueLength: 0,
			}),
		).toBe(false);
		expect(
			shouldShowScreenTest({
				active: null,
				overlayHealth: "alive",
				isDisplaying: false,
				playbackEnabled: true,
				localPaused: false,
				queueLength: 0,
			}),
		).toBe(false);
	});
});

describe("createScreenTestSender", () => {
	test("sends leading update immediately, throttles rapid edits, and guarantees final value", () => {
		const clock = createFakeClock();
		const updates: ScreenTestUpdatePayload[] = [];
		const stops: ScreenTestStopPayload[] = [];
		let sessionCounter = 0;

		const sender = createScreenTestSender({
			emitUpdate: (payload) => {
				updates.push(payload);
			},
			emitStop: (payload) => {
				stops.push(payload);
			},
			now: clock.now,
			setTimeout: clock.setTimeout,
			clearTimeout: clock.clearTimeout,
			setInterval: clock.setInterval,
			clearInterval: clock.clearInterval,
			createSessionId: () => `session-${++sessionCounter}`,
			throttleMs: 50,
			heartbeatMs: 2_000,
		});

		const item = makeLocalImage();
		sender.sync(makeSettingsWithSecrets({ mediaSize: 40 }), item, true, 0);
		expect(updates).toHaveLength(1);
		expect(updates[0]?.profile.mediaSize).toBe(40);
		expect("token" in (updates[0]?.profile ?? {})).toBe(false);

		// Identical re-render produces zero emits.
		sender.sync(makeSettingsWithSecrets({ mediaSize: 40 }), { ...item }, true, 0);
		expect(updates).toHaveLength(1);

		// Rapid drag within 50ms window coalesces to the final value.
		clock.advance(10);
		sender.sync(makeSettingsWithSecrets({ mediaSize: 45 }), item, true, 0);
		clock.advance(10);
		sender.sync(makeSettingsWithSecrets({ mediaSize: 55 }), item, true, 0);
		clock.advance(10);
		sender.sync(makeSettingsWithSecrets({ mediaSize: 70 }), item, true, 0);
		expect(updates).toHaveLength(1);

		clock.advance(20);
		expect(updates).toHaveLength(2);
		expect(updates[1]?.profile.mediaSize).toBe(70);
		expect(updates[1]?.seq).toBe(2);

		// Replay flushes immediately even inside the throttle window.
		clock.advance(5);
		sender.sync(makeSettingsWithSecrets({ mediaSize: 70 }), item, true, 1);
		expect(updates).toHaveLength(3);
		expect(updates[2]?.replayKey).toBe(1);

		// Heartbeat renews the lease every 2000ms.
		clock.advance(2_000);
		expect(updates).toHaveLength(4);
		expect(updates[3]?.seq).toBe(4);
		expect(updates[3]?.replayKey).toBe(1);

		// Disabling cancels pending throttle + heartbeat timers and emits stop once.
		sender.sync(makeSettingsWithSecrets({ mediaSize: 75 }), item, true, 1);
		expect(updates).toHaveLength(5);
		clock.advance(10);
		sender.sync(makeSettingsWithSecrets({ mediaSize: 80 }), item, true, 1);
		expect(updates).toHaveLength(5);
		sender.sync(makeSettingsWithSecrets({ mediaSize: 80 }), item, false, 1);
		expect(stops).toEqual([{ sessionId: "session-1" }]);
		expect(clock.pendingTimers()).toBe(0);
		clock.advance(5_000);
		expect(updates).toHaveLength(5);
	});

	test("suspend stops immediately on window hide/close and resume recovers with a new session", () => {
		const clock = createFakeClock();
		const updates: ScreenTestUpdatePayload[] = [];
		const stops: ScreenTestStopPayload[] = [];
		let sessionCounter = 0;

		const sender = createScreenTestSender({
			emitUpdate: (payload) => {
				updates.push(payload);
			},
			emitStop: (payload) => {
				stops.push(payload);
			},
			now: clock.now,
			setTimeout: clock.setTimeout,
			clearTimeout: clock.clearTimeout,
			setInterval: clock.setInterval,
			clearInterval: clock.clearInterval,
			createSessionId: () => `session-${++sessionCounter}`,
			throttleMs: 50,
			heartbeatMs: 2_000,
		});

		const item = makeLocalImage();
		sender.sync(makeSettingsWithSecrets({ mediaSize: 50 }), item, true, 0);
		expect(updates).toHaveLength(1);

		sender.suspend();
		expect(stops).toEqual([{ sessionId: "session-1" }]);
		expect(clock.pendingTimers()).toBe(0);

		// Edits while hidden do not emit.
		sender.sync(makeSettingsWithSecrets({ mediaSize: 60 }), item, true, 0);
		clock.advance(5_000);
		expect(updates).toHaveLength(1);

		// Focusing reopened window resumes with a new session and the latest settings.
		sender.resume();
		expect(updates).toHaveLength(2);
		expect(updates[1]?.sessionId).toBe("session-2");
		expect(updates[1]?.profile.mediaSize).toBe(60);

		// Overlay ready resyncs immediately.
		sender.resync();
		expect(updates).toHaveLength(3);
		expect(updates[2]?.sessionId).toBe("session-2");
		expect(updates[2]?.seq).toBe(2);

		sender.dispose();
		expect(stops).toEqual([{ sessionId: "session-1" }, { sessionId: "session-2" }]);
		expect(clock.pendingTimers()).toBe(0);
	});
});
