import { Database } from "bun:sqlite";
import { afterAll, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import { join } from "node:path";
import { Client, Events, type Guild } from "discord.js";
import pino from "pino";
import { connect, joinGuild, startServer } from "./test-utils/ws-harness";

const logged: { event?: string; err?: Error }[] = [];
mock.module("./utils/logger", () => ({
	logger: pino({ level: "error" }, { write: (line) => logged.push(JSON.parse(line)) }),
}));

let discord: Client | undefined;
spyOn(Client.prototype, "login").mockImplementation(async function (this: Client) {
	discord = this;
	return "";
});
const { startBot, destroyDiscordClient } = await import("./bot");
const { BotRuntime } = await import("./runtime");
const { broadcastToGuild, createServer } = await import("./server");
const { runGuildCleanup } = await import("./utils/cleanup");
const { createGuildRegistry, guildRegistry, resolveDataDir } = await import("./utils/registry");

const HOUR = 60 * 60 * 1000;
const removed = "123456789012345678";
const other = "223456789012345678";
const dataDir = resolveDataDir(process.env, process.cwd());
const server = startServer(() => createServer(BotRuntime));

afterAll(async () => {
	setSystemTime();
	await server.stop();
	await BotRuntime.dispose();
	await destroyDiscordClient();
	for (const guildId of [removed, other]) guildRegistry.unregister(guildId);
	mock.restore();
});

/** What the running bot knows, and what it would read back after a restart. */
function registered(guildId: string) {
	const reopened = createGuildRegistry(dataDir);
	try {
		return { memory: guildRegistry.isRegistered(guildId), disk: reopened.isRegistered(guildId) };
	} finally {
		reopened.close();
	}
}

const reaches = (guildId: string) =>
	broadcastToGuild(guildId, { type: "GUILD_STATE", guild_id: guildId, paused_until: null });

test("a removal the disk refuses leaves every overlay connected and is cleaned up later", async () => {
	await startBot();
	if (!discord) throw new Error("The bot never logged in");
	// Discord's answer once the bot is out of the server.
	spyOn(discord.guilds, "fetch").mockRejectedValue(new Error("Unknown Guild"));
	const overlays = [];
	for (const guildId of [removed, other]) {
		const token = guildRegistry.register(guildId, null);
		guildRegistry.recordClientActivity(guildId, "a");
		const overlay = await connect(server.wsUrl);
		expect(await joinGuild(overlay, guildId, token)).toMatchObject({ success: true });
		overlays.push(overlay);
	}

	// While this transaction is open SQLite refuses every other write, as it does on a full disk.
	const blocker = new Database(join(dataDir, "memeover.db"));
	blocker.run("BEGIN IMMEDIATE");
	try {
		discord.emit(Events.GuildDelete, { id: removed } as Guild);
	} finally {
		blocker.run("ROLLBACK");
		blocker.close();
	}
	expect(logged.map(({ event }) => event)).toEqual(["guild_unregister_failed"]);
	expect(registered(removed)).toEqual({ memory: true, disk: true });
	expect([reaches(removed), reaches(other)]).toEqual([1, 1]);

	// The 48 hours start when the last overlay leaves.
	const start = Date.now();
	setSystemTime(start + 72 * HOUR);
	await runGuildCleanup(discord);
	expect(registered(removed)).toEqual({ memory: true, disk: true });
	overlays[0]?.close();
	await overlays[0]?.closed;
	while (reaches(removed) > 0) await Bun.sleep(1);
	setSystemTime(start + 119 * HOUR);
	await runGuildCleanup(discord);
	expect(registered(removed)).toEqual({ memory: true, disk: true });
	setSystemTime(start + 121 * HOUR);
	await runGuildCleanup(discord);
	expect(registered(removed)).toEqual({ memory: false, disk: false });

	expect(registered(other)).toEqual({ memory: true, disk: true });
	expect(reaches(other)).toBe(1);
	overlays[1]?.close();
	await overlays[1]?.closed;
});

test("a removal the disk accepts still deletes the server and disconnects its overlays", async () => {
	const token = guildRegistry.register(removed, null);
	const overlay = await connect(server.wsUrl);
	await joinGuild(overlay, removed, token);
	discord?.emit(Events.GuildDelete, { id: removed } as Guild);
	expect(registered(removed)).toEqual({ memory: false, disk: false });
	expect(await overlay.closed).toMatchObject({ code: 1008, reason: "Bot removed from guild" });
});
