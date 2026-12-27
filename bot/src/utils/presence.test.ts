import { afterEach, expect, spyOn, test } from "bun:test";
import { ActivityType, type Client } from "discord.js";
import { attachPresenceClient, presenceLines, resendPresence, showNextPresence } from "./presence";
import { guildRegistry } from "./registry";
import { store } from "./store";

const spies: { mockRestore(): void }[] = [];
afterEach(() => {
	for (const spy of spies.splice(0)) spy.mockRestore();
});

test("shows the meme total from 1,000 and keeps singular and plural right", () => {
	const counts = { overlays: 31, activeGuilds: 23, registeredGuilds: 40, memes: 999 };
	expect(presenceLines(counts)).toEqual(["31 overlays live on 23 servers"]);
	expect(presenceLines({ ...counts, overlays: 1, activeGuilds: 1, memes: 12_480 })).toEqual([
		"1 overlay live on 1 server",
		"12,480 memes sent",
	]);
});

test("with no overlay connected, says where the bot is ready or how to start", () => {
	const idle = { overlays: 0, activeGuilds: 0, registeredGuilds: 5, memes: 0 };
	expect(presenceLines(idle)[0]).toBe("Ready on 5 servers");
	expect(presenceLines({ ...idle, registeredGuilds: 0 })[0]).toBe("Start with /memeover setup");
});

test("each turn sends the next line as a custom status, then starts over", () => {
	spies.push(
		spyOn(store, "getJoinedClientCount").mockReturnValue(31),
		spyOn(store, "getGuildCount").mockReturnValue(23),
		spyOn(guildRegistry, "getMemeCount").mockReturnValue(12_480),
	);
	const sent: unknown[] = [];
	attachPresenceClient({
		user: { setPresence: (presence: unknown) => sent.push(presence) },
	} as unknown as Client);
	for (let i = 0; i < 2; i++) showNextPresence();
	const line = (state: string) => ({
		status: "online",
		activities: [{ name: "MemeOver", type: ActivityType.Custom, state }],
	});
	expect(sent).toEqual([
		line("31 overlays live on 23 servers"),
		line("12,480 memes sent"),
		line("31 overlays live on 23 servers"),
	]);
});

test("a new Discord session gets the same status again", () => {
	const sent: unknown[] = [];
	attachPresenceClient({
		user: { setPresence: (presence: unknown) => sent.push(presence) },
	} as unknown as Client);
	sent.length = 0;
	resendPresence();
	resendPresence();
	expect(sent).toHaveLength(2);
	expect(sent[1]).toEqual(sent[0]);
});
