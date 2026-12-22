import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { useAppStore } from "./store";
import { DEFAULT_SETTINGS, type DisplayQueueItem, FLOATING_REACTION_ANIMATIONS } from "./types";

beforeEach(() =>
	useAppStore.setState({
		queue: [],
		reactions: [],
		skipVersion: 0,
		currentAuthorId: null,
		currentTwitchItem: null,
		settings: DEFAULT_SETTINGS,
	}),
);
let random: ReturnType<typeof spyOn> | undefined;
afterEach(() => {
	random?.mockRestore();
	random = undefined;
});
function item(id: string): DisplayQueueItem {
	return {
		type: "TEXT",
		queueId: id,
		guild_id: "g",
		channel_id: "c",
		message_id: id,
		author_id: "a",
		author_username: "A",
		author_avatar_url: "",
		text: id,
		timestamp: 1,
	};
}

test("moderation purges only Twitch items and skips only a matching current item", () => {
	const discord = item("same");
	const twitch = { ...item("same"), origin: "twitch" as const, author_id: "twitch:123" };
	useAppStore.setState({ queue: [discord, twitch], currentTwitchItem: twitch });
	useAppStore.getState().applyTwitchPurge({ kind: "purge_message", messageId: "other" });
	expect(useAppStore.getState().queue).toHaveLength(2);
	expect(useAppStore.getState().skipVersion).toBe(0);
	useAppStore.getState().applyTwitchPurge({ kind: "purge_message", messageId: "same" });
	expect(useAppStore.getState().queue).toEqual([discord]);
	expect(useAppStore.getState().skipVersion).toBe(1);
	useAppStore.getState().setCurrentTwitchItem(discord);
	useAppStore.getState().applyTwitchPurge({ kind: "purge_all" });
	expect(useAppStore.getState().queue).toEqual([discord]);
	expect(useAppStore.getState().skipVersion).toBe(1);
	useAppStore.setState({ queue: [twitch], currentTwitchItem: twitch });
	useAppStore.getState().applyTwitchPurge({ kind: "purge_author", authorId: "twitch:123" });
	expect(useAppStore.getState().queue).toEqual([]);
	expect(useAppStore.getState().skipVersion).toBe(2);
});
test("queue overflow drops the newest", () => {
	useAppStore.getState().updateSettings({ maxQueuedPerAuthor: 0 });
	for (let i = 0; i < 51; i++) useAppStore.getState().enqueue(item(String(i)));
	expect(useAppStore.getState().queue).toHaveLength(50);
	expect(useAppStore.getState().queue[0].queueId).toBe("0");
	expect(useAppStore.getState().queue.some((q) => q.queueId === "50")).toBe(false);
});
test("dequeue removes head", () => {
	useAppStore.getState().enqueue(item("a"));
	useAppStore.getState().enqueue(item("b"));
	useAppStore.getState().dequeue();
	expect(useAppStore.getState().queue.map((q) => q.queueId)).toEqual(["b"]);
});
test("empty dequeue", () => {
	useAppStore.getState().dequeue();
	expect(useAppStore.getState().queue).toEqual([]);
});
test("clear queue", () => {
	useAppStore.getState().enqueue(item("a"));
	useAppStore.getState().clearQueue();
	expect(useAppStore.getState().queue).toEqual([]);
});
test("removeQueueItem drops only the targeted entry", () => {
	useAppStore.getState().enqueue(item("a"));
	useAppStore.getState().enqueue(item("b"));
	useAppStore.getState().enqueue(item("c"));
	useAppStore.getState().removeQueueItem("b");
	expect(useAppStore.getState().queue.map((q) => q.queueId)).toEqual(["a", "c"]);
});
test("local pause toggles cleanly", () => {
	useAppStore.getState().setLocalPaused(false);
	useAppStore.getState().toggleLocalPaused();
	expect(useAppStore.getState().localPaused).toBe(true);
	useAppStore.getState().toggleLocalPaused();
	expect(useAppStore.getState().localPaused).toBe(false);
});
test("skip version increments", () => {
	useAppStore.getState().bumpSkip();
	useAppStore.getState().bumpSkip();
	expect(useAppStore.getState().skipVersion).toBe(2);
});
for (const [value, direction, leftPct] of [
	[0.7, 1, -8],
	[0.2, -1, 108],
] as const)
	test(`bounce spawn ${direction}`, () => {
		random = spyOn(Math, "random").mockReturnValue(value);
		useAppStore.getState().updateSettings({ floatingReactionPreset: "bounce" });
		useAppStore.getState().spawnReaction({ emoji: "🎉" });
		expect(useAppStore.getState().reactions[0]).toMatchObject({
			direction,
			leftPct,
			durationMs: DEFAULT_SETTINGS.floatingReactionDuration * 1000,
			opacityPct: DEFAULT_SETTINGS.floatingReactionOpacity,
			sizeVmin: DEFAULT_SETTINGS.floatingReactionSize,
			fadeInPct: 6,
			fadeOutPct: 90,
		});
	});
test("straight minimum horizontal position", () => {
	random = spyOn(Math, "random").mockReturnValue(0);
	useAppStore.getState().updateSettings({ floatingReactionPreset: "straight" });
	useAppStore.getState().spawnReaction({ emoji: "🎉" });
	expect(useAppStore.getState().reactions[0]).toMatchObject({
		leftPct: 12,
		fadeInPct: 12,
		fadeOutPct: 78,
	});
});
test("random resolves to actual preset", () => {
	useAppStore.getState().spawnReaction({ emoji: "🎉" });
	expect(FLOATING_REACTION_ANIMATIONS).toContain(useAppStore.getState().reactions[0].animation);
});
test("reaction admission retains newest", () => {
	useAppStore.getState().updateSettings({ floatingReactionPreset: "straight" });
	for (let i = 0; i < 40; i++) useAppStore.getState().spawnReaction({ emoji: String(i) });
	const reactions = useAppStore.getState().reactions;
	expect(reactions).toHaveLength(30);
	expect(reactions[29].emoji).toBe("39");
});

test("store enforces author cap while allowing another author and replay", () => {
	for (let i = 0; i < 5; i++) useAppStore.getState().enqueue(item(String(i)));
	expect(useAppStore.getState().queue).toHaveLength(3);
	useAppStore.getState().enqueue({ ...item("other"), author_id: "b" });
	useAppStore.getState().enqueue({ ...item("replay"), replayOf: "old" });
	expect(useAppStore.getState().queue).toHaveLength(5);
});

test("anonymous memes from several senders are all queued", () => {
	for (let i = 0; i < 5; i++)
		useAppStore.getState().enqueue({
			type: "MEDIA",
			queueId: `secret-${i}`,
			guild_id: "g",
			channel_id: "c",
			message_id: `secret-${i}`,
			author_id: "secret",
			author_username: "",
			author_avatar_url: "",
			media_url: `https://cdn.discordapp.com/attachments/1/2/${i}.png`,
			media_type: "image",
			timestamp: 1,
			anonymous: true,
		});
	expect(useAppStore.getState().queue).toHaveLength(5);
});

test("replaying a muted author or hidden anonymous meme is queued", () => {
	useAppStore.getState().updateSettings({
		mutedAuthors: [{ id: "a", username: "A", avatarUrl: "", mutedAt: 1 }],
		hideAnonymous: true,
	});
	useAppStore.getState().enqueue(item("live"));
	expect(useAppStore.getState().queue).toEqual([]);
	useAppStore.getState().enqueue(item("replay"), { isReplay: true });
	// "secret" is the sentinel author of anonymous /memeover secret memes.
	useAppStore.getState().enqueue({ ...item("secret"), author_id: "secret", replayOf: "secret-0" });
	expect(useAppStore.getState().queue.map((q) => q.queueId)).toEqual(["replay", "secret"]);
});
test("muting removes queued items and skips current author", () => {
	useAppStore.getState().enqueue(item("a"));
	useAppStore.getState().setCurrentAuthorId("a");
	useAppStore
		.getState()
		.updateSettings({ mutedAuthors: [{ id: "a", username: "A", avatarUrl: "", mutedAt: 1 }] });
	expect(useAppStore.getState().queue).toEqual([]);
	expect(useAppStore.getState().skipVersion).toBe(1);
	useAppStore.getState().enqueue(item("next"));
	expect(useAppStore.getState().queue).toEqual([]);
});

test("guild pause clears waiting items but does not skip the visible item", () => {
	const store = useAppStore.getState();
	store.setGuildPausedUntil(null);
	store.enqueue(item("pause"));
	const skip = useAppStore.getState().skipVersion;
	store.setGuildPausedUntil(Date.now() + 60_000);
	expect(useAppStore.getState().queue).toHaveLength(0);
	expect(useAppStore.getState().guildPaused).toBe(true);
	expect(useAppStore.getState().skipVersion).toBe(skip);
	store.setGuildPausedUntil(null);
	expect(useAppStore.getState().guildPaused).toBe(false);
});

test("history replays queue normally during a guild pause", () => {
	const store = useAppStore.getState();
	store.setGuildPausedUntil(Date.now() + 60_000);
	try {
		store.enqueue(item("replay"), { isReplay: true });
		expect(useAppStore.getState().queue.map((queued) => queued.queueId)).toEqual(["replay"]);
	} finally {
		store.setGuildPausedUntil(null);
	}
});
