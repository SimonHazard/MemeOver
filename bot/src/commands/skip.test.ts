import { afterEach, expect, test } from "bun:test";
import type { ChatInputCommandInteraction, Interaction } from "discord.js";
import { guildRegistry } from "../utils/registry";
import { store } from "../utils/store";
import type { WSConnection } from "../utils/types";
import { handleInteraction, memeover } from "./commands";

const guild = "123456789012345699";
const otherGuild = "987654321098765432";

function makeInteraction(
	opts: { guildId?: string | null; allowed?: boolean; locale?: string } = {},
) {
	const replies: unknown[] = [];
	return {
		replies,
		value: {
			guildId: opts.guildId === undefined ? guild : opts.guildId,
			locale: opts.locale ?? "en",
			commandName: "memeover",
			user: { id: "424242424242424242" },
			isButton: () => false,
			isChatInputCommand: () => true,
			memberPermissions: { has: () => opts.allowed ?? false },
			options: { getSubcommand: () => "skip" },
			reply: async (value: unknown) => {
				replies.push(value);
			},
		} as unknown as ChatInputCommandInteraction,
	};
}

function makeFakeSocket(id: string) {
	const sent: string[] = [];
	const ws: WSConnection = {
		id,
		send(data) {
			sent.push(typeof data === "string" ? data : String(data));
		},
		close() {},
	};
	return { sent, ws };
}

afterEach(() => {
	guildRegistry.unregister(guild);
	guildRegistry.unregister(otherGuild);
	for (const client of store.getAllClients()) {
		store.removeClient(client.ws_id);
	}
});

test("slash builder defines localized /memeover skip subcommand", () => {
	const skip = memeover.toJSON().options?.find((option) => option.name === "skip");
	expect(skip).toBeDefined();
	expect(skip?.description_localizations?.fr).toBeTruthy();
});

test("skip rejects unregistered guilds", async () => {
	const input = makeInteraction();
	await handleInteraction(input.value as Interaction);
	expect(input.replies).toHaveLength(1);
});

test("skip replies with info when no overlay is connected", async () => {
	guildRegistry.register(guild, null);
	const input = makeInteraction({ allowed: false });
	await handleInteraction(input.value as Interaction);
	expect(input.replies).toHaveLength(1);
});

test("skip is open to non-admin members and broadcasts SKIP_CURRENT only to the guild room", async () => {
	guildRegistry.register(guild, null);
	guildRegistry.register(otherGuild, null);

	const desktop = makeFakeSocket("ws-desktop");
	const browserSource = makeFakeSocket("ws-source");
	const outsider = makeFakeSocket("ws-other");

	store.addClient("ws-desktop", desktop.ws);
	store.addClient("ws-source", browserSource.ws);
	store.addClient("ws-other", outsider.ws);
	store.joinGuild("ws-desktop", guild);
	store.joinGuild("ws-source", guild);
	store.joinGuild("ws-other", otherGuild);

	const input = makeInteraction({ allowed: false, locale: "fr" });
	await handleInteraction(input.value as Interaction);

	expect(input.replies).toHaveLength(1);
	expect(JSON.stringify(input.replies)).toContain("Demande envoyée");
	expect(JSON.stringify(input.replies)).toContain("1.19+");
	expect(desktop.sent).toHaveLength(1);
	expect(browserSource.sent).toHaveLength(1);
	expect(outsider.sent).toHaveLength(0);

	const parsed = JSON.parse(desktop.sent[0] ?? "{}") as Record<string, unknown>;
	expect(parsed.type).toBe("SKIP_CURRENT");
	expect(parsed.guild_id).toBe(guild);
	expect(typeof parsed.timestamp).toBe("number");
});

test("skip only confirms a send when at least one transport accepts it", async () => {
	guildRegistry.register(guild, null);
	for (const result of [0, -1]) {
		const { ws } = makeFakeSocket(String(result));
		ws.send = () => result;
		store.addClient(ws.id, ws);
		store.joinGuild(ws.id, guild);
		const input = makeInteraction();
		await handleInteraction(input.value as Interaction);
		const reply = JSON.stringify(input.replies);
		if (result === 0) {
			expect(reply).toContain("No connected overlays");
			expect(reply).not.toContain("Skip request sent");
		} else {
			expect(reply).toContain("Skip request sent");
			expect(reply).toContain("1.19+");
		}
	}
});
