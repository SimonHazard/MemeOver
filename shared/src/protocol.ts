import { z } from "zod";
import officialBot from "./official-bot.json";
import { tryParseUrl } from "./url";

// ─── Shared constants ────────────────────────────────────────────────────────

export const DEFAULT_PUBLIC_WS_URL = officialBot.wsUrl;
export const LEGACY_PUBLIC_WS_URLS: readonly string[] = officialBot.legacyWsUrls;

const LEGACY_PUBLIC_WS_HREFS = new Set(
	LEGACY_PUBLIC_WS_URLS.map((url) => tryParseUrl(url)?.href).filter(
		(href): href is string => href !== undefined,
	),
);

/**
 * Rewrites retired official bot WebSocket URLs (such as bot-memeover.simonhazard.com) to the
 * current official endpoint while leaving self-hosted and malformed addresses untouched.
 */
export function normalizeOfficialBotWsUrl(value: string): string {
	const parsed = tryParseUrl(value);
	if (parsed && LEGACY_PUBLIC_WS_HREFS.has(parsed.href)) {
		return DEFAULT_PUBLIC_WS_URL;
	}
	return value;
}
export const DISCORD_SNOWFLAKE_REGEX = /^\d{17,20}$/;
export const DISCORD_SNOWFLAKE_SEARCH_REGEX = /\b\d{17,20}\b/;

// ─── Media type ───────────────────────────────────────────────────────────────

export const MediaTypeSchema = z.enum(["image", "gif", "video", "audio", "sticker"]);
export type MediaType = z.infer<typeof MediaTypeSchema>;

const EventSourceSchema = z.enum(["user", "bot_app"]);
export type EventSource = z.infer<typeof EventSourceSchema>;

export const ERROR_CODES = [
	"PARSE_ERROR",
	"UNKNOWN_TYPE",
	"VALIDATION_ERROR",
	"RATE_LIMITED",
	"SERVER_SHUTDOWN",
	"GUILD_UNREGISTERED",
	"TOKEN_ROTATED",
] as const;
export const ErrorCodeSchema = z.enum(ERROR_CODES);

/**
 * JOIN_ACK failure texts. The wire field stays a free string so older clients keep
 * working; newer clients match these exact values to show a localized message.
 */
export const JOIN_ACK_ERRORS = {
	unknownGuild: "Unknown guild — run /memeover setup in your Discord server first",
	invalidToken: "Invalid token",
} as const;
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

// ─── Server → Client schemas (messages sent by the bot to app clients) ────────

const MediaEventSchema = z.object({
	type: z.literal("MEDIA"),
	guild_id: z.string(),
	channel_id: z.string(),
	message_id: z.string(),
	author_id: z.string(),
	author_username: z.string(),
	author_display_name: z.string().optional(),
	author_avatar_url: z.string(),
	media_url: z.string(),
	media_type: MediaTypeSchema,
	/** Pixel size of a heavy still image, whose player may ask Discord for a smaller copy. */
	width: z.number().int().positive().optional(),
	height: z.number().int().positive().optional(),
	text: z.string().optional(),
	timestamp: z.number(),
	source: EventSourceSchema.optional(),
	/** When true, the overlay should hide all author metadata — used by /memeover secret. */
	anonymous: z.boolean().optional(),
	/** Sent by the author to this person only, from their history. */
	direct: z.boolean().optional(),
});

const TextEventSchema = z.object({
	type: z.literal("TEXT"),
	guild_id: z.string(),
	channel_id: z.string(),
	message_id: z.string(),
	author_id: z.string(),
	author_username: z.string(),
	author_display_name: z.string().optional(),
	author_avatar_url: z.string(),
	text: z.string(),
	timestamp: z.number(),
	source: EventSourceSchema.optional(),
	direct: z.boolean().optional(),
});

const JoinAckMessageSchema = z.object({
	type: z.literal("JOIN_ACK"),
	guild_id: z.string(),
	success: z.boolean(),
	error: z.string().optional(),
	features: z.array(z.string()).optional(),
	/** Known to this socket alone. A Discord session presents it to put a name on the connection. */
	connection_id: z.string().optional(),
});

const ErrorMessageSchema = z.object({
	type: z.literal("ERROR"),
	// Unknown future codes are dropped by old clients, like unknown message types.
	code: ErrorCodeSchema,
	message: z.string(),
});

const PingMessageSchema = z.object({
	type: z.literal("PING"),
});

const MemberCountUpdateMessageSchema = z.object({
	type: z.literal("MEMBER_COUNT_UPDATE"),
	guild_id: z.string(),
	count: z.number().int().nonnegative(),
});

const ReactionEventSchema = z.object({
	type: z.literal("REACTION"),
	guild_id: z.string(),
	channel_id: z.string(),
	message_id: z.string(),
	/** Unicode emoji sequence (e.g. "👍", "🔥") OR the name of a custom emoji (for logs/a11y). */
	emoji: z.string(),
	/** CDN URL when the reaction is a custom Discord emoji (static PNG or animated GIF). Absent for unicode emojis. */
	emoji_url: z.string().optional(),
	user_id: z.string(),
	timestamp: z.number(),
	source: EventSourceSchema.optional(),
});

/** `paused_until` value meaning "until an admin resumes". Never schedule it as a timer. */
export const PAUSE_INDEFINITE = Number.MAX_SAFE_INTEGER;

/** Largest delay a setTimeout-style timer accepts (2^31 - 1 ms); longer waits must be split. */
export const MAX_TIMER_MS = 2_147_483_647;

export const GUILD_STATE_FEATURE = "guild_state";
const GuildStateMessageSchema = z.object({
	type: z.literal("GUILD_STATE"),
	guild_id: z.string(),
	paused_until: z.number().int().nullable(),
});
export type GuildStateMessage = z.infer<typeof GuildStateMessageSchema>;

export const SKIP_CURRENT_FEATURE = "skip_current";
const SkipCurrentMessageSchema = z.object({
	type: z.literal("SKIP_CURRENT"),
	guild_id: z.string(),
	timestamp: z.number(),
});
export type SkipCurrentMessage = z.infer<typeof SkipCurrentMessageSchema>;

/** The bot offers Discord sign-in, so it can name the people connected and send to one of them. */
export const PEOPLE_FEATURE = "people";
/** People listed at most, so a crowded server does not send every name to every overlay. */
export const PEOPLE_LIMIT = 100;
const PersonSchema = z.object({
	/** Discord account id: the `author_id` of what this person posts or sends. */
	id: z.string(),
	name: z.string(),
	avatar_url: z.string(),
});
/** Sent only to connections a Discord session has identified. */
const PeopleUpdateMessageSchema = z.object({
	type: z.literal("PEOPLE_UPDATE"),
	guild_id: z.string(),
	people: z.array(PersonSchema),
	/** Installs connected without Discord sign-in: they have no name and cannot be picked. */
	guests: z.number().int().nonnegative(),
});
export type Person = z.infer<typeof PersonSchema>;
export type PeopleUpdateMessage = z.infer<typeof PeopleUpdateMessageSchema>;

/** Body of a send to one person. The bot signs it with the sender's Discord identity. */
export const DirectMemeSchema = z.discriminatedUnion("type", [
	z.object({
		type: z.literal("MEDIA"),
		recipient: z.string(),
		media_url: z.string().max(2048),
		media_type: MediaTypeSchema,
		width: z.number().int().positive().optional(),
		height: z.number().int().positive().optional(),
		text: z.string().optional(),
	}),
	z.object({ type: z.literal("TEXT"), recipient: z.string(), text: z.string() }),
]);
export type DirectMeme = z.infer<typeof DirectMemeSchema>;

export const ServerMessageSchema = z.discriminatedUnion("type", [
	MediaEventSchema,
	TextEventSchema,
	JoinAckMessageSchema,
	ErrorMessageSchema,
	PingMessageSchema,
	MemberCountUpdateMessageSchema,
	ReactionEventSchema,
	GuildStateMessageSchema,
	SkipCurrentMessageSchema,
	PeopleUpdateMessageSchema,
]);

export type MediaEvent = z.infer<typeof MediaEventSchema>;
export type TextEvent = z.infer<typeof TextEventSchema>;
export type JoinAckMessage = z.infer<typeof JoinAckMessageSchema>;
export type ErrorMessage = z.infer<typeof ErrorMessageSchema>;
export type PingMessage = z.infer<typeof PingMessageSchema>;
export type MemberCountUpdateMessage = z.infer<typeof MemberCountUpdateMessageSchema>;
export type ReactionEvent = z.infer<typeof ReactionEventSchema>;
export type ServerMessage = z.infer<typeof ServerMessageSchema>;

// ─── Client → Server schemas (messages sent by app clients to the bot) ────────

export const DiscordSnowflakeSchema = z.string().regex(DISCORD_SNOWFLAKE_REGEX);

const JoinMessageSchema = z.object({
	type: z.literal("JOIN"),
	guild_id: DiscordSnowflakeSchema,
	token: z.string().min(1),
	client_id: z.string().min(8).max(128).optional(),
});

const LeaveMessageSchema = z.object({
	type: z.literal("LEAVE"),
	guild_id: DiscordSnowflakeSchema,
});

const PongMessageSchema = z.object({
	type: z.literal("PONG"),
});

export const ClientMessageSchema = z.discriminatedUnion("type", [
	JoinMessageSchema,
	LeaveMessageSchema,
	PongMessageSchema,
]);

export type JoinMessage = z.infer<typeof JoinMessageSchema>;
export type LeaveMessage = z.infer<typeof LeaveMessageSchema>;
export type PongMessage = z.infer<typeof PongMessageSchema>;
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export const SESSION_REVOCATION_CODES = ["TOKEN_ROTATED", "GUILD_UNREGISTERED"] as const;
export type SessionRevocationCode = (typeof SESSION_REVOCATION_CODES)[number];
export function isSessionRevocationCode(code: string): code is SessionRevocationCode {
	return SESSION_REVOCATION_CODES.some((candidate) => candidate === code);
}

/** Missing features means an older bot; optional client messages must not be sent. */
export function supportsFeature(features: readonly string[] | undefined, feature: string): boolean {
	return features?.includes(feature) ?? false;
}
