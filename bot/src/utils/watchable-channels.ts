import { ChannelType } from "discord.js";

/**
 * What `/memeover setup` can watch. A message carries the id of its own channel or thread, so
 * watching a category or a forum would match nothing and silence the whole server.
 */
export const WATCHABLE_CHANNEL_TYPES = [
	ChannelType.GuildText,
	ChannelType.GuildAnnouncement,
	ChannelType.GuildVoice,
	ChannelType.GuildStageVoice,
	ChannelType.PublicThread,
	ChannelType.PrivateThread,
	ChannelType.AnnouncementThread,
] as const;

export function isWatchableChannelType(type: ChannelType): boolean {
	return (WATCHABLE_CHANNEL_TYPES as readonly ChannelType[]).includes(type);
}
