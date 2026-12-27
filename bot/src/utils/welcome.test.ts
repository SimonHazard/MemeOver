import { expect, test } from "bun:test";
import { ChannelType, type Guild } from "discord.js";
import { postWelcome } from "./welcome";

function server(
	channels: {
		id: string;
		position: number;
		type?: ChannelType;
		readable?: boolean;
		refuses?: boolean;
	}[],
	ids: { system?: string; rules?: string } = {},
) {
	const tried: string[] = [];
	const sent: unknown[] = [];
	const guild = {
		id: "123456789012345676",
		preferredLocale: "fr",
		systemChannelId: ids.system ?? null,
		rulesChannelId: ids.rules ?? null,
		members: { me: {} },
		channels: {
			cache: new Map(
				channels.map(({ id, position, type = ChannelType.GuildText, readable = true, refuses }) => [
					id,
					{
						id,
						type,
						rawPosition: position,
						permissionsFor: () => ({ has: () => readable }),
						send: async (message: unknown) => {
							tried.push(id);
							if (refuses) throw new Error("Fixture forbidden channel");
							sent.push(message);
						},
					},
				]),
			),
		},
	} as unknown as Guild;
	return { guild, tried, sent };
}

test("greets once, in the server's language, where Discord greets new members", async () => {
	const s = server(
		[
			{ id: "top", position: 0 },
			{ id: "greetings", position: 5 },
		],
		{ system: "greetings" },
	);
	await postWelcome(s.guild);
	expect(s.tried).toEqual(["greetings"]);
	expect(JSON.stringify(s.sent)).toContain("Configurer ce serveur");
});

test("otherwise takes the first text channel open to it, never the rules or a voice channel", async () => {
	const s = server(
		[
			{ id: "general", position: 4 },
			{ id: "refused", position: 3, refuses: true },
			{ id: "private", position: 2, readable: false },
			{ id: "voice", position: 1, type: ChannelType.GuildVoice },
			{ id: "rules", position: 0 },
		],
		{ system: "private", rules: "rules" },
	);
	await postWelcome(s.guild);
	expect(s.tried).toEqual(["refused", "general"]);
	expect(s.sent).toHaveLength(1);
});

test("gives up after three refusals without failing", async () => {
	const s = server(
		Array.from({ length: 10 }, (_, position) => ({ id: `c${position}`, position, refuses: true })),
	);
	await postWelcome(s.guild);
	expect(s.tried).toEqual(["c0", "c1", "c2"]);
});
