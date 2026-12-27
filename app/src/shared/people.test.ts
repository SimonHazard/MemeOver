import { expect, test } from "bun:test";
import { DirectMemeSchema } from "@memeover/shared";
import { recipientsOf, toDirectMeme } from "./people";

const common = {
	guild_id: "g",
	channel_id: "c",
	message_id: "m",
	author_id: "9",
	author_username: "original",
	author_avatar_url: "avatar",
	timestamp: 1,
	queueId: "q",
	recordedAt: 2,
};

test("a send carries the content and leaves the original author and local fields behind", () => {
	const media = toDirectMeme(
		{
			...common,
			type: "MEDIA",
			media_url: "https://cdn.discordapp.com/a.gif",
			media_type: "gif",
			width: 10,
			height: 20,
			text: "caption",
		},
		"2",
	);
	expect(media).toEqual({
		type: "MEDIA",
		recipient: "2",
		media_url: "https://cdn.discordapp.com/a.gif",
		media_type: "gif",
		width: 10,
		height: 20,
		text: "caption",
	});
	const text = toDirectMeme({ ...common, type: "TEXT", text: "hello" }, "2");
	expect(text).toEqual({ type: "TEXT", recipient: "2", text: "hello" });
	for (const meme of [media, text]) expect(DirectMemeSchema.safeParse(meme).success).toBe(true);
});

test("nobody can pick themselves", () => {
	const people = [
		{ id: "1", name: "Me", avatar_url: "" },
		{ id: "2", name: "Sam", avatar_url: "" },
	];
	expect(recipientsOf({ status: "ready", selfId: "1", people, guests: 0 })).toEqual([people[1]]);
	expect(recipientsOf({ status: "signed_out" })).toEqual([]);
	expect(recipientsOf(null)).toEqual([]);
});
