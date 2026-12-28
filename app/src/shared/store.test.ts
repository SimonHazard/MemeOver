import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { useAppStore } from "./store";
import { DEFAULT_SETTINGS, type DisplayQueueItem } from "./types";

beforeEach(() =>
	useAppStore.setState({
		queue: [],
		reactions: [],
		skipVersion: 0,
		currentSkipped: false,
		isDisplaying: false,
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
test("dequeue removes head", () => {
	useAppStore.getState().enqueue(item("a"));
	useAppStore.getState().enqueue(item("b"));
	useAppStore.getState().dequeue();
	expect(useAppStore.getState().queue.map((q) => q.queueId)).toEqual(["b"]);
});
test("removeQueueItem drops only the targeted entry", () => {
	useAppStore.getState().enqueue(item("a"));
	useAppStore.getState().enqueue(item("b"));
	useAppStore.getState().enqueue(item("c"));
	useAppStore.getState().removeQueueItem("b");
	expect(useAppStore.getState().queue.map((q) => q.queueId)).toEqual(["a", "c"]);
});
/** Presses skip and tells what happened to the item on screen and to the waiting ones. */
function skip() {
	const before = useAppStore.getState().skipVersion;
	useAppStore.getState().bumpSkip();
	const { skipVersion, queue } = useAppStore.getState();
	return { hides: skipVersion > before, waiting: queue.map((q) => q.queueId) };
}
/** What the player does when it admits the next item. */
function admitNext() {
	useAppStore.getState().dequeue();
	useAppStore.getState().setIsDisplaying(true);
}

test("each skip removes one item: the one on screen, then the waiting ones while it leaves", () => {
	useAppStore.setState({ isDisplaying: true, queue: ["a", "b", "c"].map(item) });
	expect(skip()).toEqual({ hides: true, waiting: ["a", "b", "c"] });
	expect(skip()).toEqual({ hides: false, waiting: ["b", "c"] });
	admitNext();
	expect(skip()).toEqual({ hides: true, waiting: ["c"] });
	// Its exit is over and a local pause holds the queue.
	useAppStore.getState().setIsDisplaying(false);
	expect(skip()).toEqual({ hides: false, waiting: [] });
});

test("a skip with nothing left to remove is not kept for the next item", () => {
	for (const isDisplaying of [true, false]) {
		useAppStore.setState({ isDisplaying, currentSkipped: isDisplaying, queue: [] });
		expect(skip()).toEqual({ hides: false, waiting: [] });
		useAppStore.getState().enqueue(item("later"));
		expect(useAppStore.getState().queue.map((q) => q.queueId)).toEqual(["later"]);
		admitNext();
		expect(useAppStore.getState().currentSkipped).toBe(false);
		useAppStore.setState({ skipVersion: 0 });
	}
});

test("moderating the item on screen never removes the next one, even while it leaves", () => {
	const twitch = { ...item("t"), origin: "twitch" as const, author_id: "twitch:1" };
	useAppStore.setState({
		isDisplaying: true,
		currentTwitchItem: twitch,
		currentAuthorId: "twitch:1",
		queue: ["b", "c"].map(item),
	});
	const moderate = () => {
		useAppStore.getState().applyTwitchPurge({ kind: "purge_message", messageId: "t" });
		useAppStore.getState().updateSettings({
			mutedAuthors: [{ id: "twitch:1", username: "T", avatarUrl: "", mutedAt: 1 }],
		});
	};
	moderate();
	// A press aimed at the item the moderator has just removed.
	expect(skip()).toEqual({ hides: true, waiting: ["b", "c"] });
	moderate();
	expect(useAppStore.getState().queue.map((q) => q.queueId)).toEqual(["b", "c"]);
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
		});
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

test("replaying a muted author or hidden anonymous meme is queued", () => {
	useAppStore.getState().updateSettings({
		mutedAuthors: [{ id: "a", username: "A", avatarUrl: "", mutedAt: 1 }],
		hideAnonymous: true,
	});
	useAppStore.getState().enqueue(item("live"));
	expect(useAppStore.getState().queue).toEqual([]);
	useAppStore.getState().enqueue({ ...item("replay"), replayOf: "old" });
	// "secret" is the sentinel author of anonymous /memeover secret memes.
	useAppStore.getState().enqueue({ ...item("secret"), author_id: "secret", replayOf: "secret-0" });
	expect(useAppStore.getState().queue.map((q) => q.queueId)).toEqual(["replay", "secret"]);
});
test("an unrelated settings change keeps the replay of a muted author", () => {
	const mutedAuthors = [{ id: "a", username: "A", avatarUrl: "", mutedAt: 1 }];
	useAppStore.getState().updateSettings({ mutedAuthors, hideAnonymous: true });
	useAppStore.getState().enqueue({ ...item("waiting"), replayOf: "old" });
	useAppStore.getState().setCurrentAuthorId("a");
	const skips = () => useAppStore.getState().skipVersion;
	const before = skips();
	useAppStore.getState().updateSettings({ volume: 40 });
	expect(useAppStore.getState().queue.map((q) => q.queueId)).toEqual(["waiting"]);
	expect(skips()).toBe(before);
	useAppStore.getState().setCurrentAuthorId("secret");
	useAppStore.getState().updateSettings({ volume: 50 });
	expect(skips()).toBe(before);
	// Muting the person on screen still hides them at once.
	useAppStore.getState().updateSettings({ mutedAuthors: [] });
	useAppStore.getState().setCurrentAuthorId("a");
	useAppStore.getState().updateSettings({ mutedAuthors });
	expect(skips()).toBe(before + 1);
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
		store.enqueue({ ...item("replay"), replayOf: "old" });
		expect(useAppStore.getState().queue.map((queued) => queued.queueId)).toEqual(["replay"]);
	} finally {
		store.setGuildPausedUntil(null);
	}
});
