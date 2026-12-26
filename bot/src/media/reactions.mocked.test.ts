import { afterEach, beforeEach, expect, mock, setSystemTime, test } from "bun:test";
import type { MessageReaction, User } from "discord.js";

const broadcasts: unknown[] = [];
let guildId: string;
let channelAllowed: boolean;
let pausedUntil: number | null;
let allowBotAppSources: boolean;

mock.module("../server", () => ({
	broadcastToGuild: (_guildId: string, event: unknown) => broadcasts.push(event),
}));
mock.module("../utils/registry", () => ({
	guildRegistry: {
		isChannelAllowed: () => channelAllowed,
		getConfig: () => ({
			paused_until: pausedUntil,
			allow_bot_app_sources: allowBotAppSources,
		}),
	},
}));

// Keep the real rate limiter: these tests cover its interaction with uncached messages.
const { dispatchReaction } = await import("./reactions");
const user = { bot: false, id: "user-1" } as User;

type Emoji = { id: string | null; name: string | null; animated: boolean };

/** What discord.js emits for a message outside its cache: no count, emoji from the gateway. */
function partialReaction(emoji: Emoji = { id: null, name: "fire", animated: false }) {
	const fetch = mock(async () => {});
	const readEmoji = mock(() => emoji);
	const reaction = {
		partial: true,
		count: null,
		message: { partial: true, guildId, channelId: "channel-1", id: crypto.randomUUID() },
		get emoji() {
			return readEmoji();
		},
		fetch,
	};
	return { reaction: reaction as unknown as MessageReaction, fetch, readEmoji };
}

beforeEach(() => {
	guildId = crypto.randomUUID();
	broadcasts.length = 0;
	channelAllowed = true;
	pausedUntil = null;
	allowBotAppSources = true;
	setSystemTime(10_000);
});
afterEach(() => setSystemTime());

test.each([
	{ name: "unicode", emoji: { id: null, name: "🔥", animated: false }, text: "🔥", url: undefined },
	{
		name: "animated custom",
		emoji: { id: "123", name: "party", animated: true },
		text: "party",
		url: "https://cdn.discordapp.com/emojis/123.gif?size=64&quality=lossless",
	},
	{
		name: "nameless custom",
		emoji: { id: "456", name: null, animated: false },
		text: "",
		url: "https://cdn.discordapp.com/emojis/456.png?size=64&quality=lossless",
	},
])("broadcasts a partial $name reaction without fetching it", async ({ emoji, text, url }) => {
	const { reaction, fetch, readEmoji } = partialReaction(emoji);
	await dispatchReaction(reaction, user);

	expect(fetch).not.toHaveBeenCalled();
	expect(readEmoji).toHaveBeenCalledTimes(1);
	expect(broadcasts).toEqual([
		{
			type: "REACTION",
			guild_id: guildId,
			channel_id: "channel-1",
			message_id: reaction.message.id,
			emoji: text,
			emoji_url: url,
			user_id: "user-1",
			timestamp: 10_000,
		},
	]);
});

for (const gate of ["channel", "pause", "bot sources"] as const) {
	test(`${gate} gate drops a partial reaction`, async () => {
		const { reaction, fetch } = partialReaction();
		const reactor = gate === "bot sources" ? ({ bot: true, id: "bot-1" } as User) : user;
		if (gate === "channel") channelAllowed = false;
		if (gate === "pause") pausedUntil = Date.now() + 60_000;
		if (gate === "bot sources") allowBotAppSources = false;
		await dispatchReaction(reaction, reactor);

		expect(fetch).not.toHaveBeenCalled();
		expect(broadcasts).toHaveLength(0);
	});
}

test("a burst of partial reactions stays within the broadcast quota of each window", async () => {
	for (let window = 1; window <= 3; window++) {
		setSystemTime(10_000 + window * 1_000);
		await Promise.all(
			Array.from({ length: 11 }, () => dispatchReaction(partialReaction().reaction, user)),
		);
		expect(broadcasts).toHaveLength(window * 10);
	}
});
