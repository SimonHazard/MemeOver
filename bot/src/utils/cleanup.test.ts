import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { Client, Events, type Guild } from "discord.js";
import { Effect, Layer, ManagedRuntime } from "effect";
import { TestClock } from "effect/testing";
import {
	BackgroundJobs,
	cleanupReason,
	GuildCleanup,
	GuildEvictor,
} from "../services/guild-cleanup";
import { type GuildConfig, guildRegistry } from "./registry";
import { store } from "./store";

const evictions: unknown[][] = [];
const HOUR = 60 * 60 * 1000;
const guild = "123456789012345688";
const wsId = "cleanup-layer-test-ws";
const client = { guilds: { fetch: async () => null } } as unknown as Client;
const cfg: GuildConfig = {
	registered_at: 0,
	last_active_at: 0,
	unique_client_ids: ["a", "b"],
	channel_ids: [],
	paused_until: null,
	allow_bot_app_sources: false,
	token: "t",
};

let runtime: ManagedRuntime.ManagedRuntime<GuildCleanup | TestClock.TestClock, never>;
beforeEach(async () => {
	runtime = ManagedRuntime.make(
		GuildCleanup.layer.pipe(
			Layer.provide(
				Layer.mergeAll(
					BackgroundJobs.layer,
					Layer.succeed(GuildEvictor, {
						evict: (...args) => {
							evictions.push(args);
							return 0;
						},
					}),
				),
			),
			Layer.provideMerge(TestClock.layer()),
		),
	);
	// Registry writes use Date.now; the test clock must start at the same fixture epoch.
	await runtime.runPromise(TestClock.setTime(Date.now()));
});

afterEach(async () => {
	try {
		await runtime.dispose();
	} finally {
		mock.restore();
		guildRegistry.unregister(guild);
		store.removeClient(wsId);
		evictions.length = 0;
	}
});

function runGuildCleanup(discord: Client, scanAt?: number): Promise<void> {
	return runtime.runPromise(
		Effect.flatMap(GuildCleanup, (cleanup) => cleanup.run(discord, scanAt)),
	);
}

function unregisterRemovedGuild(guildId: string): boolean {
	return runtime.runSync(Effect.flatMap(GuildCleanup, (cleanup) => cleanup.unregister(guildId)));
}

// Stamp an old fixture through the real registry API, then restore the real clock before
// running the job. This exercises SQLite deletion without modifying registry internals.
function registerOldGuild(): string {
	const clock = spyOn(Date, "now").mockReturnValue(Date.now() - 49 * HOUR);
	try {
		const token = guildRegistry.register(guild, null);
		guildRegistry.recordClientActivity(guild, "a");
		guildRegistry.recordClientActivity(guild, "b");
		return token;
	} finally {
		clock.mockRestore();
	}
}

function noticeClient(onFetch: () => void): Client {
	return {
		guilds: {
			fetch: async () => {
				onFetch();
				return null;
			},
		},
	} as unknown as Client;
}

test("inactive registrations expire at 48 hours, not 24 or just before 48", () => {
	for (const now of [24 * HOUR, 47 * HOUR, 48 * HOUR - 1]) {
		expect(cleanupReason(guild, cfg, now)).toBeNull();
	}
	expect(cleanupReason(guild, cfg, 48 * HOUR)).toBe("inactive_48h");
});

test("registrations with no activity use their registration timestamp", () => {
	const unused = { ...cfg, last_active_at: null };
	expect(cleanupReason(guild, unused, 48 * HOUR - 1)).toBeNull();
	expect(cleanupReason(guild, unused, 48 * HOUR)).toBe("inactive_48h");
});

test("single-client registrations expire at age 48 hours despite recent activity", () => {
	const recent = { ...cfg, last_active_at: 47 * HOUR };
	for (const unique_client_ids of [[], ["a"]]) {
		const single = { ...recent, unique_client_ids };
		expect(cleanupReason(guild, single, 48 * HOUR - 1)).toBeNull();
		expect(cleanupReason(guild, single, 48 * HOUR)).toBe("single_unique_client");
	}
	expect(cleanupReason(guild, recent, 48 * HOUR)).toBeNull();
});

test("a connected overlay prevents both cleanup triggers", () => {
	store.addClient(wsId, {} as never);
	store.joinGuild(wsId, guild);
	expect(cleanupReason(guild, cfg, 72 * HOUR)).toBeNull();
	expect(cleanupReason(guild, { ...cfg, unique_client_ids: ["a"] }, 72 * HOUR)).toBeNull();
});

test("a future scan timestamp cannot bypass the real-clock recheck", async () => {
	guildRegistry.register(guild, null);
	await runGuildCleanup(client, Date.now() + 49 * HOUR);
	expect(guildRegistry.getConfig(guild)).toBeDefined();
	expect(evictions).toHaveLength(0);
});

test("reconnecting during the Discord notice preserves the registration", async () => {
	const token = registerOldGuild();
	await runGuildCleanup(
		noticeClient(() => {
			store.addClient(wsId, {} as never);
			store.joinGuild(wsId, guild);
		}),
	);
	expect(guildRegistry.verifyToken(guild, token)).toBe(true);
	expect(evictions).toHaveLength(0);
});

test("fresh activity during the Discord notice preserves a disconnected registration", async () => {
	const token = registerOldGuild();
	await runGuildCleanup(noticeClient(() => guildRegistry.recordGuildActivity(guild)));
	expect(guildRegistry.verifyToken(guild, token)).toBe(true);
	expect(evictions).toHaveLength(0);
});

test("a replacement registration during the Discord notice is preserved", async () => {
	registerOldGuild();
	let replacement: string | undefined;
	await runGuildCleanup(
		noticeClient(() => {
			guildRegistry.unregister(guild);
			replacement = registerOldGuild();
		}),
	);
	expect(guildRegistry.getConfig(guild)?.token).toBe(replacement);
	expect(evictions).toHaveLength(0);
});

test("Discord outages preserve registration, then actual removal deletes an unavailable guild", async () => {
	const discord = new Client({ intents: [] });
	const cachedGuild = {
		id: guild,
		available: true,
		channels: { cache: new Map() },
	} as unknown as Guild;
	discord.guilds.cache.set(guild, cachedGuild);
	discord.on(Events.GuildDelete, (removed) => unregisterRemovedGuild(removed.id));
	// Exercise the installed discord.js gateway action, including its outage/removal distinction.
	const action = (
		discord as unknown as {
			actions: { GuildDelete: { handle(data: { id: string; unavailable?: boolean }): void } };
		}
	).actions.GuildDelete;
	const token = guildRegistry.register(guild, null);
	try {
		action.handle({ id: guild, unavailable: true });
		expect(cachedGuild.available).toBe(false);
		expect(guildRegistry.verifyToken(guild, token)).toBe(true);
		expect(evictions).toHaveLength(0);
		action.handle({ id: guild });
		expect(guildRegistry.getConfig(guild)).toBeUndefined();
		expect(evictions).toHaveLength(1);
	} finally {
		await discord.destroy();
	}
});
