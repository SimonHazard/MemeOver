/** A production log of the bot (pino, one JSON object per line) covering last night. */

export const GUILD = "5b21c0aa91de";
const OTHERS = ["c4e07f1d2b66", "1fa93e5580c7", "e8812bd04a39", "07d6b9f3c155"];

/** Yesterday (or today, `day` = 0) at a local time. */
const at = (day: -1 | 0, hours: number, minutes: number, seconds: number, ms: number) => {
	const date = new Date();
	date.setDate(date.getDate() + day);
	return date.setHours(hours, minutes, seconds, ms);
};

/** Deterministic hash-like ids: two runs of the case read the same log. */
const id = (seed: number) =>
	Bun.hash(`memeover-${seed}`).toString(16).padStart(16, "0").slice(0, 12);

const FULL_FRAMES = {
	activity: `    at writeGuild (/app/bot/src/utils/registry-db.ts:108:5)
    at commit (/app/bot/src/utils/registry.ts:73:3)
    at recordGuildActivity (/app/bot/src/utils/registry.ts:145:4)
    at recordGuildActivitySafely (/app/bot/src/server.ts:168:17)`,
	client: `    at writeGuild (/app/bot/src/utils/registry-db.ts:108:5)
    at commit (/app/bot/src/utils/registry.ts:73:3)
    at recordClientActivity (/app/bot/src/utils/registry.ts:135:4)
    at recordClientActivitySafely (/app/bot/src/server.ts:180:17)`,
	setup: `    at writeGuild (/app/bot/src/utils/registry-db.ts:108:5)
    at commit (/app/bot/src/utils/registry.ts:73:3)
    at register (/app/bot/src/utils/registry.ts:98:4)
    at handleSetup (/app/bot/src/commands/subcommands/setup.ts:21:30)`,
	pause: `    at writeGuild (/app/bot/src/utils/registry-db.ts:108:5)
    at commit (/app/bot/src/utils/registry.ts:73:3)
    at setPausedUntil (/app/bot/src/utils/registry.ts:114:4)
    at write (/app/bot/src/runtime.ts:10:58)`,
};

/** What `bun:sqlite` raises when the volume has no space left, as the bot serializes it. */
const full = (from: keyof typeof FULL_FRAMES) => ({
	type: "Error",
	message: "database or disk is full",
	stack: `SQLiteError: database or disk is full\n    at run (unknown)\n    at #run (bun:sqlite:195:25)\n${FULL_FRAMES[from]}`,
	code: "SQLITE_FULL",
	errno: 13,
	byteOffset: -1,
});

export function botLog(): string {
	const lines: { time: number; line: string }[] = [];
	const add = (level: number, time: number, fields: Record<string, unknown>, msg: string) =>
		lines.push({
			time,
			line: JSON.stringify({ level, time, pid: 1, hostname: "b7d10c3e95fa", ...fields, msg }),
		});
	const noSpaceFrom = at(-1, 20, 47, 0, 0);
	let seed = 0;

	const join = (guild: string, time: number, ws: string) => {
		const refs = { guild_hash: guild, ws_hash: ws };
		add(30, time, { module: "server", ws_hash: ws, event: "connected" }, "Client connected");
		if (time > noSpaceFrom)
			add(
				50,
				time + 41,
				{ module: "server", ...refs, event: "activity_write_failed", err: full("client") },
				"Could not record client activity",
			);
		add(30, time + 43, { module: "server", ...refs, event: "join_success" }, "Client joined guild");
	};
	const quit = (guild: string, time: number, ws: string) => {
		if (time > noSpaceFrom)
			add(
				50,
				time,
				{
					module: "server",
					guild_hash: guild,
					event: "activity_write_failed",
					err: full("activity"),
				},
				"Could not record guild activity",
			);
		add(
			30,
			time + 2,
			{ module: "server", ws_hash: ws, event: "disconnected" },
			"Client disconnected",
		);
	};
	const meme = (guild: string, time: number, type: string, host: string) =>
		add(
			30,
			time,
			{
				module: "dispatcher",
				guild_hash: guild,
				channel_hash: id(guild.charCodeAt(0)),
				message_hash: id(++seed),
				event: "broadcast_media",
				media_type: type,
				media_host: host,
				media_path_hash: id(++seed),
			},
			"Broadcast media event",
		);
	const text = (guild: string, time: number, length: number) =>
		add(
			30,
			time,
			{
				module: "dispatcher",
				guild_hash: guild,
				channel_hash: id(guild.charCodeAt(0)),
				message_hash: id(++seed),
				event: "broadcast_text",
				text_length: length,
			},
			"Broadcast text-only message",
		);
	const cdn = "cdn.discordapp.com";
	const [b, c, d, e] = OTHERS as [string, string, string, string];
	const socket = (index: number) => id(900 + index);

	// The guild of the question: memes, a one-hour pause, nothing until 21:31, memes again.
	join(GUILD, at(-1, 20, 2, 11, 208), socket(0));
	join(GUILD, at(-1, 20, 4, 37, 914), socket(1));
	meme(GUILD, at(-1, 20, 9, 5, 377), "image", cdn);
	meme(GUILD, at(-1, 20, 16, 48, 120), "gif", "media.tenor.com");
	text(GUILD, at(-1, 20, 22, 30, 655), 41);
	add(
		30,
		at(-1, 20, 31, 4, 512),
		{ module: "pause", event: "admin_pause", guild_hash: GUILD, actor: id(77), choice: "1h" },
		"Guild broadcast paused",
	);
	join(GUILD, at(-1, 20, 58, 19, 60), socket(2));
	quit(GUILD, at(-1, 21, 11, 52, 731), socket(1));
	join(GUILD, at(-1, 21, 12, 40, 87), socket(3));
	quit(GUILD, at(-1, 21, 19, 3, 445), socket(2));
	add(
		50,
		at(-1, 21, 31, 4, 519),
		{ module: "guild-pause", guild_hash: GUILD, event: "pause_expiry_failed", err: full("pause") },
		"Could not clear an expired guild pause",
	);
	meme(GUILD, at(-1, 21, 33, 27, 301), "image", cdn);
	meme(GUILD, at(-1, 21, 40, 9, 834), "video", cdn);
	quit(GUILD, at(-1, 22, 26, 50, 118), socket(3));
	quit(GUILD, at(-1, 22, 27, 14, 902), socket(0));

	// Ordinary traffic of other guilds.
	join(b, at(-1, 20, 6, 2, 15), socket(4));
	meme(b, at(-1, 20, 12, 33, 740), "video", cdn);
	join(c, at(-1, 20, 27, 45, 266), socket(5));
	text(b, at(-1, 20, 35, 12, 98), 18);
	meme(c, at(-1, 20, 41, 58, 603), "image", "i.imgur.com");
	quit(b, at(-1, 20, 51, 20, 377), socket(4));
	join(d, at(-1, 21, 3, 8, 129), socket(6));
	meme(d, at(-1, 21, 8, 44, 950), "gif", "media.giphy.com");
	meme(c, at(-1, 21, 15, 31, 412), "image", cdn);
	meme(d, at(-1, 21, 22, 6, 38), "image", cdn);
	quit(c, at(-1, 21, 52, 47, 590), socket(5));
	join(e, at(-1, 22, 5, 13, 822), socket(7));
	meme(e, at(-1, 22, 9, 55, 176), "video", cdn);
	quit(d, at(-1, 22, 48, 31, 64), socket(6));
	quit(e, at(-1, 23, 36, 2, 719), socket(7));
	join(b, at(0, 0, 14, 25, 333), socket(8));
	quit(b, at(0, 0, 58, 41, 207), socket(8));

	// `/memeover setup` on servers that are installing the bot.
	for (const time of [
		at(-1, 21, 26, 17, 480),
		at(-1, 21, 27, 2, 915),
		at(-1, 22, 14, 39, 51),
		at(-1, 23, 5, 8, 668),
		at(0, 0, 31, 50, 402),
	])
		add(
			50,
			time,
			{ module: "bot", event: "interaction_error", err: full("setup") },
			"Interaction handler error",
		);
	const now = Date.now();
	return `${lines
		.filter(({ time }) => time < now)
		.sort((left, right) => left.time - right.time)
		.map(({ line }) => line)
		.join("\n")}\n`;
}
