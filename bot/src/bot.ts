import {
	Client,
	Events,
	GatewayCloseCodes,
	GatewayIntentBits,
	type Message,
	Options,
	type PartialMessage,
	Partials,
} from "discord.js";
import { Redacted } from "effect";
import { handleInteraction } from "./commands/commands";
import { errorResponse } from "./commands/response-panel";
import { interactionLocale, t } from "./i18n";
import { dispatchEmbedResolution, dispatchMedia } from "./media/dispatcher";
import { dispatchReaction } from "./media/reactions";
import { startGuildCleanupScheduler, unregisterRemovedGuild } from "./utils/cleanup";
import { config } from "./utils/config";
import { markShardLost, markShardReady } from "./utils/discord-gateway";
import {
	DISCORD_MESSAGE_CONTENT_INTENT_ERROR,
	normalizeBotLoginError,
} from "./utils/discord-intents";
import { discordRefLogFields } from "./utils/log-privacy";
import { logger } from "./utils/logger";
import { attachPresenceClient, resendPresence } from "./utils/presence";
import { startPresenceRotation } from "./utils/presence-rotation";
import { resumeThroughMainAddress } from "./utils/resume-address";
import { postWelcome } from "./utils/welcome";

const log = logger.child({ module: "bot" });

// ─── Discord client ───────────────────────────────────────────────────────────

// While connecting, discord.js holds the events of every server until each one has arrived, or
// until none has for this long. Its default (15 s) lets one server in outage silence all others.
const WAIT_GUILD_TIMEOUT_MS = 2_000;
// Discord sign-in saves the servers it can name, so it still gives a late one the full 15 s.
const LATE_SERVER_SIGN_IN_MS = 15_000 - WAIT_GUILD_TIMEOUT_MS;
// Cleanup removes servers without an overlay. Overlays retry at least every 36 s after a restart.
const LATE_SERVER_CLEANUP_MS = 60_000;

const discordClient = new Client({
	allowedMentions: { parse: [] },
	waitGuildTimeout: WAIT_GUILD_TIMEOUT_MS,
	intents: [
		GatewayIntentBits.Guilds,
		GatewayIntentBits.GuildMessages,
		GatewayIntentBits.MessageContent,
		GatewayIntentBits.GuildMessageReactions,
	],
	// Required so we receive reactionAdd for messages that aren't in the cache
	// (e.g. anything older than the bot's current uptime).
	partials: [Partials.Message, Partials.Channel, Partials.Reaction],
	// The bot reads every message of every guild it is in, but only needs one on create and for
	// the few seconds before Discord resolves its Tenor/Giphy embeds. The default (200 messages
	// per channel, never swept) grows with uptime and guild count.
	makeCache: Options.cacheWithLimits({
		...Options.DefaultMakeCacheSettings,
		MessageManager: 25,
	}),
	sweepers: {
		...Options.DefaultSweeperSettings,
		messages: { interval: 5 * 60, lifetime: 30 * 60 },
	},
});
resumeThroughMainAddress(discordClient);

const hasEveryServer = () => discordClient.guilds.cache.every((guild) => guild.available);

let lateCleanupStart: ReturnType<typeof setTimeout> | undefined;

export const discordLoginGuilds = {
	isReady: () =>
		discordClient.isReady() && (discordClient.uptime >= LATE_SERVER_SIGN_IN_MS || hasEveryServer()),
	name: (guildId: string) => discordClient.guilds.cache.get(guildId)?.name,
};

discordClient.on(Events.ClientReady, (c) => {
	log.info({ event: "ready", tag: c.user.tag }, `Logged in as ${c.user.tag}`);
	attachPresenceClient(c);
	if (hasEveryServer()) startGuildCleanupScheduler(c);
	else lateCleanupStart = setTimeout(() => startGuildCleanupScheduler(c), LATE_SERVER_CLEANUP_MS);
	startPresenceRotation();
});

// discord.js emits GuildCreate for a server that adds the bot, not for those listed at login.
discordClient.on(Events.GuildCreate, (guild) => {
	void postWelcome(guild);
});

// discord.js emits GuildUnavailable for outages and GuildDelete for actual removal.
discordClient.on(Events.GuildDelete, (guild) => {
	try {
		unregisterRemovedGuild(guild.id);
	} catch (err) {
		// An error escaping a listener exits the process. A server whose removal the disk refused
		// stays registered: the cleanup deletes it once no overlay has been connected for 48 hours.
		log.error(
			{ event: "guild_unregister_failed", err, ...discordRefLogFields({ guildId: guild.id }) },
			"Could not unregister a removed guild",
		);
	}
});

// New messages — include text caption
discordClient.on(Events.MessageCreate, (message: Message) => {
	dispatchMedia(message, true);
});

// Discord can resolve Tenor/Giphy embeds after posting. Captions are handled on MessageCreate.
discordClient.on(
	Events.MessageUpdate,
	(oldMessage: Message | PartialMessage, newMessage: Message | PartialMessage) => {
		dispatchEmbedResolution(oldMessage, newMessage);
	},
);

discordClient.on(Events.MessageReactionAdd, (reaction, user) => {
	dispatchReaction(reaction, user).catch((err: unknown) => {
		log.error(
			{
				event: "reaction_dispatch_failed",
				err,
				...discordRefLogFields({
					guildId: reaction.message.guildId,
					channelId: reaction.message.channelId,
					messageId: reaction.message.id,
				}),
			},
			"Reaction dispatch failed",
		);
	});
});

discordClient.on(Events.Error, (err) => {
	log.error({ event: "client_error", err }, "Discord client error");
});
discordClient.on(Events.Warn, (warning) => {
	log.warn({ event: "client_warning", warning }, "Discord client warning");
});
discordClient.on(Events.ShardError, (err, shardId) => {
	log.warn({ event: "shard_error", err, shard_id: shardId }, "Discord shard error");
});
// discord.js emits ShardDisconnect only for close codes it will not recover from (token,
// intents, sharding); ordinary drops go through ShardReconnecting. /health reports it.
discordClient.on(Events.ShardDisconnect, (close, shardId) => {
	markShardLost(shardId, close.code);
	log.error(
		{ event: "shard_disconnect", shard_id: shardId, close_code: close.code },
		close.code === GatewayCloseCodes.DisallowedIntents
			? DISCORD_MESSAGE_CONTENT_INTENT_ERROR
			: "Discord closed the gateway permanently; fix the bot token or intents, then restart",
	);
});
discordClient.on(Events.ShardReady, (shardId) => {
	markShardReady(shardId);
	resendPresence();
});

discordClient.on(Events.InteractionCreate, (interaction) => {
	handleInteraction(interaction).catch(async (err: unknown) => {
		log.error({ event: "interaction_error", err }, "Interaction handler error");
		if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
			try {
				await interaction.reply(
					errorResponse(t(interactionLocale(interaction), "bot.genericError")),
				);
			} catch {
				// Interaction may have expired — ignore
			}
		}
	});
});

export async function startBot(): Promise<void> {
	try {
		await discordClient.login(Redacted.value(config.discordToken));
	} catch (err) {
		throw normalizeBotLoginError(err);
	}
}

export async function destroyDiscordClient(): Promise<void> {
	clearTimeout(lateCleanupStart);
	await discordClient.destroy();
}
