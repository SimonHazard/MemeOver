import type { ReactionEvent } from "@memeover/shared";
import type { MessageReaction, PartialMessageReaction, PartialUser, User } from "discord.js";
import { broadcastToGuild } from "../server";
import { canBroadcastReaction } from "../utils/reaction-rate-limit";
import { guildRegistry } from "../utils/registry";
import { admitGuildEvent } from "./admission";
import { classifyReactionSource, sourceField } from "./source";

export async function dispatchReaction(
	reaction: MessageReaction | PartialMessageReaction,
	user: User | PartialUser,
): Promise<void> {
	// Partial messages still carry their guild and channel ids from the gateway payload.
	const { guildId, channelId, id: messageId } = reaction.message;
	if (!guildId || !channelId) return;

	const source = classifyReactionSource(user);
	if (
		admitGuildEvent({
			channelAllowed: guildRegistry.isChannelAllowed(guildId, channelId),
			config: guildRegistry.getConfig(guildId),
			source,
			now: Date.now(),
			enforceSourcePolicy: true,
		}) !== "ok"
	)
		return;

	// The gateway payload carries the whole emoji, so a partial reaction (message older than the
	// bot's cache) needs no REST fetch. Read the getter once: for a custom emoji the bot does not
	// know, discord.js rebuilds a map of every guild's emojis on each access.
	const { emoji } = reaction;
	const emojiId = emoji.id;
	const emojiName = emoji.name;
	if (!emojiName && !emojiId) return;
	if (!canBroadcastReaction(guildId)) return;

	const emoji_url =
		emojiId !== null
			? `https://cdn.discordapp.com/emojis/${emojiId}.${emoji.animated ? "gif" : "png"}?size=64&quality=lossless`
			: undefined;

	const event: ReactionEvent = {
		type: "REACTION",
		guild_id: guildId,
		channel_id: channelId,
		message_id: messageId,
		emoji: emojiName ?? "",
		emoji_url,
		user_id: user.id,
		timestamp: Date.now(),
		...sourceField(source),
	};
	broadcastToGuild(guildId, event);
}
