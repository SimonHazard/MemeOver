import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { Message, MessageReaction, User } from "discord.js";

type Broadcast = {
	guildId: string;
	event: Record<string, unknown>;
};

const broadcasts: Broadcast[] = [];
let allowBotAppSources = false;
let pausedUntil: number | null = null;
let nextMessageId = 1;

const isChannelAllowed = mock((guildId: string, channelId: string) => {
	return guildId === "guild-1" && channelId === "channel-1";
});
const getConfig = mock((guildId: string) => {
	if (guildId !== "guild-1") return undefined;
	return {
		token: "token-1",
		paused_until: pausedUntil,
		channel_ids: ["channel-1"],
		allow_bot_app_sources: allowBotAppSources,
		registered_at: 1,
		last_active_at: null,
		unique_client_ids: [],
	};
});
const canBroadcastReaction = mock(() => true);

mock.module("../server", () => ({
	broadcastToGuild: mock((guildId: string, event: Record<string, unknown>) => {
		broadcasts.push({ guildId, event });
	}),
}));

mock.module("../utils/registry", () => ({
	guildRegistry: {
		isChannelAllowed,
		getConfig,
	},
}));

mock.module("../utils/reaction-rate-limit", () => ({
	canBroadcastReaction,
}));

const { dispatchEmbedResolution, dispatchMedia } = await import("./dispatcher");
const { dispatchReaction } = await import("./reactions");
const { store } = await import("../utils/store");

function makeAuthor(bot: boolean): Pick<User, "bot" | "displayAvatarURL" | "id" | "username"> {
	return {
		bot,
		displayAvatarURL: () => "https://cdn.example.test/avatar.png",
		id: bot ? "bot-user-1" : "user-1",
		username: bot ? "Meme Bot" : "Human User",
	};
}

function makeMessage({
	bot = false,
	content = "hello from discord",
	createdTimestamp = Date.now(),
	attachments = new Map(),
	stickers = new Map(),
	embeds = [],
}: {
	bot?: boolean;
	content?: string;
	createdTimestamp?: number;
	attachments?: Map<string, { contentType: string; url: string }>;
	stickers?: Map<string, { format: number; url: string }>;
	embeds?: Record<string, unknown>[];
} = {}): Message {
	return {
		applicationId: null,
		attachments,
		author: makeAuthor(bot),
		channelId: "channel-1",
		content,
		createdTimestamp,
		embeds,
		guildId: "guild-1",
		id: `message-${crypto.randomUUID()}-${nextMessageId++}`,
		member: null,
		stickers,
		webhookId: null,
	} as unknown as Message;
}

function makeReaction(): MessageReaction {
	return {
		emoji: {
			animated: false,
			id: null,
			name: "fire",
		},
		message: {
			channelId: "channel-1",
			guildId: "guild-1",
			id: `reaction-message-${nextMessageId++}`,
		},
		partial: false,
	} as unknown as MessageReaction;
}

function makeUser(bot: boolean): Pick<User, "bot" | "id"> {
	return {
		bot,
		id: bot ? "bot-reactor-1" : "user-reactor-1",
	};
}

beforeEach(() => {
	broadcasts.length = 0;
	allowBotAppSources = false;
	pausedUntil = null;
	nextMessageId = 1;
	isChannelAllowed.mockClear();
	getConfig.mockClear();
	canBroadcastReaction.mockClear();
});

describe("bot/app source dispatch gates", () => {
	test("mutes bot/app messages while the guild setting is disabled", () => {
		dispatchMedia(makeMessage({ bot: true }), true);

		expect(broadcasts).toHaveLength(0);
	});

	test("broadcasts bot/app media with source metadata when the guild setting is enabled", () => {
		allowBotAppSources = true;

		dispatchMedia(
			makeMessage({
				bot: true,
				content: "caption",
				attachments: new Map([
					[
						"attachment-1",
						{
							contentType: "image/png",
							url: "https://cdn.discordapp.com/attachments/guild/file.png",
						},
					],
				]),
			}),
			true,
		);

		expect(broadcasts).toHaveLength(1);
		expect(broadcasts[0]?.guildId).toBe("guild-1");
		expect(broadcasts[0]?.event).toMatchObject({
			type: "MEDIA",
			media_type: "image",
			source: "bot_app",
			text: "caption",
		});
	});

	test("broadcasts the dimensions of a heavy image next to its original URL", () => {
		const url = "https://cdn.discordapp.com/attachments/guild/heavy.png";
		const heavy = {
			contentType: "image/png",
			url,
			width: 2559,
			height: 1439,
			size: 9_744_450,
			flags: { has: () => false },
		};
		dispatchMedia(makeMessage({ attachments: new Map([["attachment-1", heavy]]) }), true);

		expect(broadcasts[0]?.event).toMatchObject({ media_url: url, width: 2559, height: 1439 });
	});

	test("broadcasts user messages without source metadata even when bot/app sources are muted", () => {
		dispatchMedia(makeMessage(), true);

		expect(broadcasts).toHaveLength(1);
		expect(broadcasts[0]?.event).toMatchObject({
			type: "TEXT",
			text: "hello from discord",
		});
		expect(broadcasts[0]?.event).not.toHaveProperty("source");
	});

	test("mutes bot/app reactions before rate limiting while the guild setting is disabled", async () => {
		await dispatchReaction(makeReaction(), makeUser(true) as User);

		expect(broadcasts).toHaveLength(0);
		expect(canBroadcastReaction).not.toHaveBeenCalled();
	});

	test("broadcasts bot/app reactions with source metadata when the guild setting is enabled", async () => {
		allowBotAppSources = true;

		await dispatchReaction(makeReaction(), makeUser(true) as User);

		expect(broadcasts).toHaveLength(1);
		expect(broadcasts[0]?.event).toMatchObject({
			type: "REACTION",
			emoji: "fire",
			source: "bot_app",
			user_id: "bot-reactor-1",
		});
	});

	test("broadcasts user reactions without source metadata even when bot/app sources are muted", async () => {
		await dispatchReaction(makeReaction(), makeUser(false) as User);

		expect(broadcasts).toHaveLength(1);
		expect(broadcasts[0]?.event).toMatchObject({
			type: "REACTION",
			emoji: "fire",
			user_id: "user-reactor-1",
		});
		expect(broadcasts[0]?.event).not.toHaveProperty("source");
	});
});

test("text only strips URLs", () => {
	dispatchMedia(makeMessage({ content: "hello https://x/a" }), true);
	expect(broadcasts).toHaveLength(1);
	expect(broadcasts[0].event).toMatchObject({ type: "TEXT", text: "hello" });
});
test("text disabled emits nothing", () => {
	dispatchMedia(makeMessage(), false);
	expect(broadcasts).toEqual([]);
});
test("sticker dispatch", () => {
	dispatchMedia(
		makeMessage({
			content: "",
			stickers: new Map([["s", { format: 1, url: "https://cdn.discordapp.com/s.png" }]]),
		}),
		false,
	);
	expect(broadcasts).toHaveLength(1);
	expect(broadcasts[0].event).toMatchObject({ type: "MEDIA", media_type: "sticker" });
});
test("media dedup with two attachments and captions", () => {
	const message = makeMessage({
		content: "caption",
		attachments: new Map([
			["a", { contentType: "image/png", url: "https://cdn.discordapp.com/a.png" }],
			["b", { contentType: "video/mp4", url: "https://cdn.discordapp.com/b.mp4" }],
		]),
	});
	dispatchMedia(message, true);
	dispatchMedia(message, true);
	expect(broadcasts).toHaveLength(2);
	for (const b of broadcasts) expect(b.event).toMatchObject({ type: "MEDIA", text: "caption" });
});
test("unwatched channel dropped", () => {
	isChannelAllowed.mockReturnValueOnce(false);
	dispatchMedia(makeMessage(), true);
	expect(broadcasts).toEqual([]);
});
test("embed resolution update requires a cached message without embeds", () => {
	const content = "https://tenor.com/view/cat-123";
	const mediaUrl = "https://media.tenor.com/abc/cat.mp4";
	const embeds = [{ video: { url: mediaUrl } }];
	const resolved = makeMessage({ content, embeds });
	const cachedBefore = makeMessage({ content });
	const uncachedBefore = Object.assign(makeMessage({ content: "" }), { partial: true });
	const alreadyEmbedded = makeMessage({ content, embeds });

	dispatchEmbedResolution(uncachedBefore, resolved);
	dispatchEmbedResolution(alreadyEmbedded, resolved);
	expect(broadcasts).toHaveLength(0);

	dispatchEmbedResolution(cachedBefore, resolved);
	expect(broadcasts).toHaveLength(1);
	expect(broadcasts[0]?.event.media_url).toBe(mediaUrl);
});
test("expired Discord CDN content URL followed by a refreshed Discord embed delivers once", () => {
	const freshHex = Math.floor((Date.now() + 3_600_000) / 1000).toString(16);
	const expiredContentUrl =
		"https://media.discordapp.net/attachments/100/200/favorite.gif?ex=1&is=1&hm=old";
	const refreshedEmbedUrl = `https://media.discordapp.net/attachments/100/200/favorite.gif?ex=${freshHex}&is=60000000&hm=fresh`;

	const initial = makeMessage({ content: expiredContentUrl, embeds: [] });
	dispatchMedia(initial, true);
	expect(broadcasts).toHaveLength(0);

	const updated = Object.assign(
		makeMessage({
			content: expiredContentUrl,
			embeds: [{ thumbnail: { url: refreshedEmbedUrl } }],
		}),
		{ id: initial.id },
	);
	dispatchEmbedResolution(initial, updated);

	expect(broadcasts).toHaveLength(1);
	expect(broadcasts[0]?.event).toMatchObject({
		type: "MEDIA",
		media_type: "gif",
		media_url: refreshedEmbedUrl,
	});
});
test("a late refreshed preview does not replay delivered media", () => {
	const createdTimestamp = Date.now();
	const path = "https://media.discordapp.net/attachments/100/200/item.gif";
	const expires = Math.floor((createdTimestamp + 30_000) / 1000).toString(16);
	const renewed = Math.floor((createdTimestamp + 3_600_000) / 1000).toString(16);
	const originalUrl = `${path}?ex=${expires}`;
	const refreshedUrl = `${path}?ex=${renewed}`;
	const otherUrl = "https://cdn.discordapp.com/attachments/100/201/other.png";
	const attachmentUrl = "https://cdn.discordapp.com/attachments/100/202/attachment.png";
	const attachments = new Map([["attachment", { contentType: "image/png", url: attachmentUrl }]]);
	const initial = makeMessage({ content: originalUrl, createdTimestamp, attachments });
	const now = spyOn(Date, "now").mockReturnValue(createdTimestamp);
	try {
		dispatchMedia(initial, true);
		expect(broadcasts.map(({ event }) => event.media_url)).toEqual([attachmentUrl, originalUrl]);

		now.mockReturnValue(createdTimestamp + 61_000);
		const embeds = [{ thumbnail: { url: refreshedUrl } }, { thumbnail: { url: otherUrl } }];
		const updated = Object.assign(
			makeMessage({ content: originalUrl, createdTimestamp, attachments, embeds }),
			{ id: initial.id },
		);
		dispatchEmbedResolution(initial, updated);

		expect(broadcasts.map(({ event }) => event.media_url)).toEqual([
			attachmentUrl,
			originalUrl,
			otherUrl,
		]);
	} finally {
		now.mockRestore();
	}
});
function makePartialReaction(): { reaction: MessageReaction; fetch: ReturnType<typeof mock> } {
	const reaction = makeReaction();
	const fetch = mock(async () => {
		throw new Error("Missing Access");
	});
	Object.assign(reaction, { partial: true, fetch });
	return { reaction, fetch };
}
test("partial reaction outside a watched channel never reaches the Discord API", async () => {
	const { reaction, fetch } = makePartialReaction();
	Object.assign(reaction.message, { guildId: "unregistered-guild" });
	await dispatchReaction(reaction, makeUser(false) as User);
	expect(fetch).not.toHaveBeenCalled();
	expect(broadcasts).toEqual([]);
});
test("partial reaction in a paused or rate-limited guild never reaches Discord", async () => {
	const paused = makePartialReaction();
	pausedUntil = Date.now() + 60_000;
	await dispatchReaction(paused.reaction, makeUser(false) as User);
	pausedUntil = null;

	const limited = makePartialReaction();
	canBroadcastReaction.mockReturnValueOnce(false);
	await dispatchReaction(limited.reaction, makeUser(false) as User);

	expect(paused.fetch).not.toHaveBeenCalled();
	expect(limited.fetch).not.toHaveBeenCalled();
	expect(broadcasts).toEqual([]);
});
test("partial reaction in a watched channel is broadcast even when Discord would refuse a fetch", async () => {
	const { reaction, fetch } = makePartialReaction();
	await dispatchReaction(reaction, makeUser(false) as User);
	expect(fetch).not.toHaveBeenCalled();
	expect(broadcasts).toHaveLength(1);
	expect(broadcasts[0].event).toMatchObject({ type: "REACTION", emoji: "fire" });
});
for (const animated of [true, false])
	test(`custom reaction animated=${animated}`, async () => {
		const reaction = makeReaction();
		Object.assign(reaction.emoji, { animated, id: "123", name: "custom" });
		await dispatchReaction(reaction, makeUser(false) as User);
		expect(broadcasts[0].event).toMatchObject({
			emoji_url: `https://cdn.discordapp.com/emojis/123.${animated ? "gif" : "png"}?size=64&quality=lossless`,
		});
	});
test("unicode reaction has no CDN URL", async () => {
	await dispatchReaction(makeReaction(), makeUser(false) as User);
	expect(broadcasts[0].event.emoji_url).toBeUndefined();
});
test("empty emoji dropped", async () => {
	const reaction = makeReaction();
	Object.assign(reaction.emoji, { name: null, id: null });
	await dispatchReaction(reaction, makeUser(false) as User);
	expect(broadcasts).toEqual([]);
});
test("reaction quota rejects broadcast", async () => {
	canBroadcastReaction.mockReturnValueOnce(false);
	await dispatchReaction(makeReaction(), makeUser(false) as User);
	expect(broadcasts).toEqual([]);
});

test("paused guild drops text, media and reactions before admission", async () => {
	pausedUntil = Date.now() + 60_000;
	dispatchMedia(makeMessage({}), true);
	dispatchMedia(
		makeMessage({
			attachments: new Map([
				["a", { contentType: "image/png", url: "https://cdn.discordapp.com/a.png" }],
			]),
		}),
		true,
	);
	await dispatchReaction(makeReaction(), makeUser(false) as User);
	expect(broadcasts).toHaveLength(0);
	expect(canBroadcastReaction).not.toHaveBeenCalled();
});
describe("GIF links with a lighter MP4", () => {
	const CLIP = "https://i.imgur.com/";
	const PNG = "https://i.imgur.com/still.png";
	// 300 x 200, no palette, one opaque full frame.
	const head = new Uint8Array([
		...[71, 73, 70, 56, 57, 97, 44, 1, 200, 0, 0, 0, 0],
		...[0x21, 0xf9, 4, 4, 5, 0, 0, 0, 0x2c, 0, 0, 0, 0, 44, 1, 200, 0, 0, 2, 0],
	]);
	/** Answers for each clip id, held until the test releases them. */
	let answers: Map<string, () => void>;
	let restoreFetch: () => void;

	const answer = async (...ids: string[]) => {
		for (const id of ids) answers.get(id)?.();
		await Bun.sleep(5);
	};
	const gif = (id: string) => `${CLIP}${id}.gif`;
	const mp4 = (id: string) => `${CLIP}${id}.mp4`;
	const sent = () => broadcasts.map(({ event }) => event.media_url ?? event.text);
	const inChannel = (content: string, channelId: string) =>
		Object.assign(makeMessage({ content }), { channelId });

	beforeEach(() => {
		store.addClient("overlay", { send: () => 1, close: () => {} } as never);
		store.joinGuild("overlay", "guild-1");
		answers = new Map();
		const fetchMock = spyOn(globalThis, "fetch").mockImplementation((async (url: string) => {
			const id = /(\w+)\.(?:gif|mp4)$/.exec(url)?.[1] ?? "";
			await new Promise<void>((resolve) => {
				const release = answers.get(id);
				answers.set(id, () => {
					release?.();
					resolve();
				});
			});
			return url.endsWith(".gif")
				? new Response(head, {
						status: 206,
						headers: { "content-range": "bytes 0-2047/4000000", "content-length": "33" },
					})
				: new Response(null, {
						headers: { "content-type": "video/mp4", "content-length": "300000" },
					});
		}) as unknown as typeof fetch);
		restoreFetch = () => fetchMock.mockRestore();
	});
	afterEach(async () => {
		await answer(...answers.keys());
		store.removeClient("overlay");
		restoreFetch();
	});

	test("broadcasts the MP4, still as a GIF, with its caption", async () => {
		dispatchMedia(makeMessage({ content: `look ${gif("a")}` }), true);
		expect(broadcasts).toHaveLength(0);
		await answer("a");
		expect(broadcasts).toHaveLength(1);
		expect(broadcasts[0]?.event).toMatchObject({
			type: "MEDIA",
			media_type: "gif",
			media_url: mp4("a"),
			text: "look",
		});
	});

	test("asks the host nothing while no overlay is connected", () => {
		store.removeClient("overlay");
		dispatchMedia(makeMessage({ content: gif("a") }), true);
		expect(sent()).toEqual([gif("a")]);
		expect(answers.size).toBe(0);
	});

	test("ten links in a message keep their order whatever the host answers first", async () => {
		const ids = Array.from("abcdefghij");
		dispatchMedia(makeMessage({ content: ids.map(gif).join(" ") }), true);
		await answer(...ids.slice(1).reverse());
		expect(sent()).toEqual([]);
		await answer("a");
		expect(sent()).toEqual(ids.map(mp4));
	});

	test("links from two messages of a channel keep their order", async () => {
		dispatchMedia(makeMessage({ content: gif("a") }), true);
		dispatchMedia(makeMessage({ content: gif("b") }), true);
		await answer("b");
		expect(sent()).toEqual([]);
		await answer("a");
		expect(sent()).toEqual([mp4("a"), mp4("b")]);
	});

	test.each([PNG, "just text"])(
		"%s posted next goes out at once, after the GIF it follows",
		async (content) => {
			dispatchMedia(makeMessage({ content: `${gif("a")} ${gif("b")}` }), true);
			await answer("a");
			dispatchMedia(makeMessage({ content }), true);
			expect(sent()).toEqual([mp4("a"), gif("b"), content]);
			await answer("b");
			expect(broadcasts).toHaveLength(3);
		},
	);

	test("an image in the same message is not held back either", () => {
		dispatchMedia(makeMessage({ content: `${gif("a")} ${PNG}` }), true);
		expect(sent()).toEqual([gif("a"), PNG]);
	});

	test("another channel does not wait", async () => {
		isChannelAllowed.mockReturnValue(true);
		try {
			dispatchMedia(makeMessage({ content: gif("a") }), true);
			dispatchMedia(inChannel(PNG, "channel-2"), true);
			expect(sent()).toEqual([PNG]);
			await answer("a");
			expect(sent()).toEqual([PNG, mp4("a")]);
		} finally {
			isChannelAllowed.mockImplementation(
				(guildId, channelId) => guildId === "guild-1" && channelId === "channel-1",
			);
		}
	});

	test("nothing goes out if the guild pauses or drops the channel during the lookup", async () => {
		dispatchMedia(makeMessage({ content: gif("a") }), true);
		pausedUntil = Date.now() + 60_000;
		await answer("a");
		pausedUntil = null;
		dispatchMedia(makeMessage({ content: gif("b") }), true);
		isChannelAllowed.mockReturnValueOnce(false);
		await answer("b");
		expect(sent()).toEqual([]);
	});

	test("a message received twice plays once", async () => {
		const message = makeMessage({ content: gif("a") });
		dispatchMedia(message, true);
		dispatchMedia(message, true);
		await answer("a");
		dispatchMedia(message, true);
		expect(sent()).toEqual([mp4("a")]);
	});

	const GIPHY = "https://media.giphy.com/media/fHoqSTQTsgSbfUoiTw/giphy.gif";
	const GIPHY_PREVIEW =
		"https://media1.giphy.com/media/v1.Y2lkPTc5MGI3NjEx/fHoqSTQTsgSbfUoiTw/giphy.mp4";

	test.each([
		["imgur", gif("a"), mp4("a"), "a", mp4("a")],
		["GIPHY", GIPHY, GIPHY_PREVIEW, "giphy", GIPHY.replace(".gif", ".mp4")],
	])(
		"the preview Discord adds later does not play again: %s",
		async (_, link, video, id, played) => {
			for (const previewFirst of [true, false]) {
				broadcasts.length = 0;
				const embeds = [{ data: { type: "gifv" }, video: { url: video } }];
				const initial = makeMessage({ content: link });
				const updated = Object.assign(makeMessage({ content: link, embeds }), { id: initial.id });
				dispatchMedia(initial, true);
				if (previewFirst) dispatchEmbedResolution(initial, updated);
				await answer(id);
				if (!previewFirst) dispatchEmbedResolution(initial, updated);
				expect(sent()).toEqual([played]);
			}
		},
	);

	test("a preview already in the message plays once, in its place", async () => {
		const other = "https://media.tenor.com/abc/cat.mp4";
		const embeds = [
			{ data: { type: "gifv" }, video: { url: mp4("a") } },
			{ data: { type: "gifv" }, video: { url: other } },
		];
		dispatchMedia(
			makeMessage({ content: `${gif("a")} https://tenor.com/view/cat-1`, embeds }),
			true,
		);
		expect(sent()).toEqual([gif("a"), other]);
	});
});
