import { timingSafeEqual } from "node:crypto";
import type { JoinMessage, LeaveMessage, ServerMessage } from "@memeover/shared";
import {
	ClientMessageSchema,
	JOIN_ACK_ERRORS,
	PEOPLE_FEATURE,
	type SessionRevocationCode,
} from "@memeover/shared";
import { Effect, type ManagedRuntime, Redacted } from "effect";
import { Elysia } from "elysia";
import { websocket } from "elysia/websocket";
import {
	type createDiscordLoginBroker,
	DISCORD_LOGIN_BASE_PATH,
	disabledDiscordLogin,
} from "./discord-login/broker";
import { BotRuntime } from "./runtime";
import { Heartbeats } from "./services/heartbeats";
import { MemberCounts } from "./services/member-counts";
import { PeopleUpdates } from "./services/people-updates";
import { config } from "./utils/config";
import { isDiscordGatewayUsable } from "./utils/discord-gateway";
import { SERVER_FEATURES } from "./utils/features";
import { isPausedAt } from "./utils/guild-pause";
import { discordRefLogFields } from "./utils/log-privacy";
import { logger } from "./utils/logger";
import { schedulePresenceRefresh } from "./utils/presence";
import { guildRegistry } from "./utils/registry";
import { stats } from "./utils/stats";
import { store } from "./utils/store";
import type { Identity, WSConnection } from "./utils/types";

const log = logger.child({ module: "server" });

const metricsTokenBuf = config.metricsToken
	? Buffer.from(Redacted.value(config.metricsToken), "utf8")
	: null;

// ─── Broadcast ────────────────────────────────────────────────────────────────

/** Bun returns 0 for a dropped message; -1 means queued under backpressure. */
function delivered(ws: WSConnection, payload: string): boolean {
	try {
		return ws.send(payload) !== 0;
	} catch {
		return false;
	}
}

function updatePeople(guildId: string): void {
	BotRuntime.runSync(Effect.flatMap(PeopleUpdates, (people) => people.changed(guildId)));
}

function announceMembership(guildId: string): void {
	BotRuntime.runSync(Effect.flatMap(MemberCounts, (counts) => counts.changed(guildId)));
	updatePeople(guildId);
}

export function broadcastToGuild(guildId: string, event: ServerMessage): number {
	// Snapshot the Set before iterating — removeClient() mutates the live Set
	return sendToSockets([...store.getGuildMembers(guildId)], event);
}

/** Puts a verified Discord identity on a connection. False when that connection is gone. */
export function identifyConnection(
	connectionId: string,
	guildId: string,
	identity: Identity,
): boolean {
	if (!store.identify(connectionId, guildId, identity)) return false;
	updatePeople(guildId);
	return true;
}

/** Signing out, or leaving a guild, hides the person. Their overlay keeps receiving its memes. */
export function forgetDiscordSession(session: string, onlyGuildId?: string): void {
	for (const guildId of store.forgetSession(session, onlyGuildId)) updatePeople(guildId);
}

/** Plays an event for one person, on every install they are signed in on. */
export function sendToPerson(guildId: string, personId: string, event: ServerMessage): boolean {
	return sendToSockets(store.getPersonSockets(guildId, personId), event) > 0;
}

function sendToSockets(wsIds: readonly string[], event: ServerMessage): number {
	const payload = JSON.stringify(event satisfies ServerMessage);
	let accepted = 0;

	for (const wsId of wsIds) {
		const client = store.getClient(wsId);
		if (!client) continue;

		if (delivered(client.ws_ref, payload)) {
			accepted++;
		} else {
			log.warn(
				{ ...discordRefLogFields({ wsId }), event: "send_failed" },
				"Failed to send to client, removing",
			);
			dropClient(client.ws_ref);
		}
	}

	// Count one event regardless of how many sockets receive it.
	stats.messageBroadcast();
	if (event.type === "MEDIA" && accepted > 0) recordMemeSafely();
	return accepted;
}

/** Remove membership synchronously before notifying or closing revoked clients. */
export function evictGuild(
	guildId: string,
	code: SessionRevocationCode,
	message: string,
	closeReason = "Session revoked",
): number {
	let evicted = 0;
	for (const wsId of [...store.getGuildMembers(guildId)]) {
		const client = store.getClient(wsId);
		store.leaveGuild(wsId, guildId);
		if (!client) continue;
		evicted++;
		try {
			client.ws_ref.send(JSON.stringify({ type: "ERROR", code, message } satisfies ServerMessage));
		} catch (err) {
			log.warn(
				{ ...discordRefLogFields({ guildId, wsId }), event: "guild_eviction_send_failed", err },
				"Failed to notify revoked client",
			);
		}
		if (client.joined_guilds.size === 0) {
			try {
				client.ws_ref.close(1008, closeReason);
			} catch (err) {
				log.warn(
					{ ...discordRefLogFields({ guildId, wsId }), event: "guild_eviction_close_failed", err },
					"Failed to close revoked client",
				);
			}
		}
	}
	// The room is now empty: this drops a pending count instead of sending one.
	announceMembership(guildId);
	log.info(
		{ ...discordRefLogFields({ guildId }), event: "guild_evicted", code, evicted },
		"Guild sessions revoked",
	);
	return evicted;
}

// ─── Rate limiting ─────────────────────────────────────────────────────────────

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 1_000;

interface RateLimitState {
	count: number;
	resetAt: number;
}

const rateLimiters = new Map<string, RateLimitState>();

function checkRateLimit(wsId: string): boolean {
	const now = Date.now();
	let state = rateLimiters.get(wsId);

	if (!state || now >= state.resetAt) {
		state = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
		rateLimiters.set(wsId, state);
	}

	state.count++;
	return state.count <= RATE_LIMIT_MAX;
}

// ─── Heartbeat ────────────────────────────────────────────────────────────────

const PING_PAYLOAD = JSON.stringify({ type: "PING" } satisfies ServerMessage);
const heartbeatStops = new Map<string, () => void>();

function clearHeartbeat(wsId: string): void {
	const stop = heartbeatStops.get(wsId);
	heartbeatStops.delete(wsId);
	stop?.();
}

/** Activity only feeds inactivity cleanup: losing one update must not break session cleanup. */
function recordGuildActivitySafely(guildId: string): void {
	try {
		guildRegistry.recordGuildActivity(guildId);
	} catch (err) {
		log.error(
			{ ...discordRefLogFields({ guildId }), event: "activity_write_failed", err },
			"Could not record guild activity",
		);
	}
}

/** The total is only for show: losing one meme from it must not break the broadcast. */
function recordMemeSafely(): void {
	try {
		guildRegistry.recordMeme();
	} catch (err) {
		log.error({ event: "meme_count_failed", err }, "Could not count a meme");
	}
}

/** Activity only feeds retention and install stats: losing one update must not block JOIN. */
function recordClientActivitySafely(guildId: string, clientId: string, wsId: string): void {
	try {
		guildRegistry.recordClientActivity(guildId, clientId);
	} catch (err) {
		log.error(
			{ ...discordRefLogFields({ guildId, wsId }), event: "activity_write_failed", err },
			"Could not record client activity",
		);
	}
}

function removeClientSession(wsId: string): void {
	clearHeartbeat(wsId);
	rateLimiters.delete(wsId);
	const client = store.getClient(wsId);
	if (!client) return;
	const guilds = [...client.joined_guilds];
	store.removeClient(wsId);
	for (const guildId of guilds) {
		recordGuildActivitySafely(guildId);
	}
	for (const guildId of guilds) {
		announceMembership(guildId);
	}
	schedulePresenceRefresh();
}

/**
 * Removes the session and closes the transport. A socket left open without
 * membership or heartbeat would look connected to the overlay while receiving nothing;
 * closing it lets the app reconnect.
 */
function dropClient(ws: WSConnection): void {
	removeClientSession(ws.id);
	try {
		ws.close();
	} catch {
		// Session cleanup is complete even if closing the transport fails.
	}
}

// ─── Handlers ─────────────────────────────────────────────────────────────────

function sendGuildState(ws: WSConnection, guildId: string): boolean {
	const cfg = guildRegistry.getConfig(guildId);
	return delivered(
		ws,
		JSON.stringify({
			type: "GUILD_STATE",
			guild_id: guildId,
			paused_until: isPausedAt(cfg, Date.now()) ? (cfg?.paused_until ?? null) : null,
		} satisfies ServerMessage),
	);
}

function handleJoin(ws: WSConnection, msg: JoinMessage, namesPeople: boolean): void {
	const wsLog = log.child(discordRefLogFields({ wsId: ws.id, guildId: msg.guild_id }));

	if (!guildRegistry.isRegistered(msg.guild_id)) {
		wsLog.warn({ event: "join_rejected", reason: "unknown_guild" }, "Join rejected: unknown guild");
		stats.joinRejected();
		if (
			!delivered(
				ws,
				JSON.stringify({
					type: "JOIN_ACK",
					guild_id: msg.guild_id,
					success: false,
					error: JOIN_ACK_ERRORS.unknownGuild,
				} satisfies ServerMessage),
			)
		) {
			dropClient(ws);
		}
		return;
	}

	if (!guildRegistry.verifyToken(msg.guild_id, msg.token)) {
		wsLog.warn({ event: "join_rejected", reason: "invalid_token" }, "Join rejected: invalid token");
		stats.joinRejected();
		if (
			!delivered(
				ws,
				JSON.stringify({
					type: "JOIN_ACK",
					guild_id: msg.guild_id,
					success: false,
					error: JOIN_ACK_ERRORS.invalidToken,
				} satisfies ServerMessage),
			)
		) {
			dropClient(ws);
		}
		return;
	}

	const ackPayload = JSON.stringify({
		type: "JOIN_ACK",
		guild_id: msg.guild_id,
		success: true,
		features: namesPeople ? [...SERVER_FEATURES, PEOPLE_FEATURE] : [...SERVER_FEATURES],
		connection_id: namesPeople ? store.getClient(ws.id)?.connection_id : undefined,
	} satisfies ServerMessage);

	// Idempotent: already joined → just ACK
	if (store.isClientInGuild(ws.id, msg.guild_id)) {
		if (!delivered(ws, ackPayload) || !sendGuildState(ws, msg.guild_id)) {
			wsLog.warn({ event: "send_failed" }, "Failed to send JOIN response, removing client");
			dropClient(ws);
			return;
		}
		recordClientActivitySafely(msg.guild_id, msg.client_id ?? ws.id, ws.id);
		return;
	}

	if (!delivered(ws, ackPayload) || !sendGuildState(ws, msg.guild_id)) {
		wsLog.warn({ event: "send_failed" }, "Failed to send JOIN response, removing client");
		dropClient(ws);
		return;
	}

	store.joinGuild(ws.id, msg.guild_id);
	store.setClientId(ws.id, msg.client_id);
	recordClientActivitySafely(msg.guild_id, msg.client_id ?? ws.id, ws.id);
	wsLog.info({ event: "join_success" }, "Client joined guild");
	stats.joinSuccess();
	announceMembership(msg.guild_id);
	schedulePresenceRefresh();
}

function handleLeave(ws: WSConnection, msg: LeaveMessage): void {
	// LEAVE carries no token: only a socket admitted by JOIN may touch the guild's
	// retention timestamp, member count and presence.
	if (!store.isClientInGuild(ws.id, msg.guild_id)) return;
	store.leaveGuild(ws.id, msg.guild_id);
	recordGuildActivitySafely(msg.guild_id);
	log
		.child(discordRefLogFields({ wsId: ws.id, guildId: msg.guild_id }))
		.info({ event: "leave" }, "Client left guild");
	announceMembership(msg.guild_id);
	schedulePresenceRefresh();
}

// ─── Server factory ───────────────────────────────────────────────────────────

export function createServer(
	heartbeatRuntime: Pick<ManagedRuntime.ManagedRuntime<Heartbeats, never>, "runSync"> = BotRuntime,
	discordLogin?: ReturnType<typeof createDiscordLoginBroker>,
) {
	const runHeartbeat = (effect: Effect.Effect<void, never, Heartbeats>) =>
		heartbeatRuntime.runSync(effect);
	const login = (
		route: Parameters<typeof disabledDiscordLogin>[0],
		request: Request,
		guildId?: string,
	) => discordLogin?.handle(route, request, guildId) ?? disabledDiscordLogin(route, request);
	return new Elysia()
		.use(websocket())
		.group(DISCORD_LOGIN_BASE_PATH, (app) =>
			app
				.get("/capability", ({ request }) => login("capability", request))
				.post("/start", { parse: "none" }, ({ request }) => login("start", request))
				.get("/callback", ({ request }) => login("callback", request))
				.post("/exchange", { parse: "none" }, ({ request }) => login("exchange", request))
				.get("/guilds", ({ request }) => login("guilds", request))
				.post("/guilds/:guildId/connection", { parse: "none" }, ({ request, params }) =>
					login("connection", request, params.guildId),
				)
				.post("/guilds/:guildId/presence", { parse: "none" }, ({ request, params }) =>
					login("presence", request, params.guildId),
				)
				.post("/guilds/:guildId/send", { parse: "none" }, ({ request, params }) =>
					login("send", request, params.guildId),
				)
				.delete("/session", { parse: "none" }, ({ request }) => login("revoke", request)),
		)
		.get("/health", (ctx) => {
			const snapshot = stats.snapshot();
			const discordUsable = isDiscordGatewayUsable();
			if (!discordUsable) ctx.set.status = 503;
			return {
				status: discordUsable ? ("ok" as const) : ("discord_unavailable" as const),
				uptime: process.uptime(),
				connections: { active: snapshot.connections.active },
				guilds: { active: snapshot.guilds.active },
			};
		})
		.get("/metrics", (ctx) => {
			if (!metricsTokenBuf) {
				ctx.set.status = 403;
				return { error: "Forbidden" };
			}
			const auth = ctx.headers.authorization as string | undefined;
			const token = auth?.startsWith("Bearer ") ? auth.slice(7) : undefined;
			const tokenBuf = token !== undefined ? Buffer.from(token, "utf8") : undefined;
			const valid =
				tokenBuf !== undefined &&
				tokenBuf.length === metricsTokenBuf.length &&
				timingSafeEqual(tokenBuf, metricsTokenBuf);
			if (!valid) {
				ctx.set.status = 401;
				return { error: "Unauthorized" };
			}
			return stats.snapshot();
		})
		.ws("/ws", {
			// Bound incoming messages before parsing.
			maxPayloadLength: 4 * 1024,
			open(socket) {
				// Closing through Elysia waits for its close hook before sending the
				// close frame. Bun must send that frame before app.stop() can terminate it.
				const ws: WSConnection = {
					id: socket.id,
					send: socket.raw.send.bind(socket.raw),
					close: socket.raw.close.bind(socket.raw),
				};
				store.addClient(ws.id, ws);
				heartbeatStops.set(ws.id, () =>
					runHeartbeat(Effect.flatMap(Heartbeats, (heartbeats) => heartbeats.stop(ws.id))),
				);
				runHeartbeat(
					Effect.flatMap(Heartbeats, (heartbeats) =>
						heartbeats.start({
							id: ws.id,
							sendPing: () => delivered(ws, PING_PAYLOAD),
							onSendFailure: () => dropClient(ws),
							onTimeout: () => {
								log.warn(
									{ ...discordRefLogFields({ wsId: ws.id }), event: "heartbeat_timeout" },
									"Client missed PONG, closing connection",
								);
								stats.errorHeartbeatTimeout();
								dropClient(ws);
							},
						}),
					),
				);
				stats.connectionOpened();
				log.info(
					{ ...discordRefLogFields({ wsId: ws.id }), event: "connected" },
					"Client connected",
				);
			},

			message(ws: WSConnection, raw: unknown) {
				const client = store.getClient(ws.id);
				if (!client) return;
				const conn = client.ws_ref;

				if (!checkRateLimit(conn.id)) {
					stats.errorRateLimit();
					log.warn(
						{ ...discordRefLogFields({ wsId: conn.id }), event: "rate_limited" },
						"Client rate limited",
					);
					if (
						!delivered(
							conn,
							JSON.stringify({
								type: "ERROR",
								code: "RATE_LIMITED",
								message: "Too many messages — max 5 per second",
							} satisfies ServerMessage),
						)
					) {
						dropClient(conn);
					}
					return;
				}

				let parsed: unknown;
				try {
					const text = typeof raw === "string" ? raw : JSON.stringify(raw);
					parsed = JSON.parse(text);
				} catch {
					stats.errorParse();
					log.warn(
						{ ...discordRefLogFields({ wsId: conn.id }), event: "parse_error" },
						"Invalid JSON from client",
					);
					if (
						!delivered(
							conn,
							JSON.stringify({
								type: "ERROR",
								code: "PARSE_ERROR",
								message: "Invalid JSON",
							} satisfies ServerMessage),
						)
					) {
						dropClient(conn);
					}
					return;
				}

				const result = ClientMessageSchema.safeParse(parsed);
				if (!result.success) {
					stats.errorValidation();
					log.warn(
						{ ...discordRefLogFields({ wsId: conn.id }), event: "validation_error" },
						"Invalid message format from client",
					);
					if (
						!delivered(
							conn,
							JSON.stringify({
								type: "ERROR",
								code: "VALIDATION_ERROR",
								message: "Invalid message format",
							} satisfies ServerMessage),
						)
					) {
						dropClient(conn);
					}
					return;
				}

				const msg = result.data;

				switch (msg.type) {
					case "JOIN":
						handleJoin(conn, msg, discordLogin !== undefined);
						break;
					case "LEAVE":
						handleLeave(conn, msg);
						break;
					case "PONG": {
						runHeartbeat(Effect.flatMap(Heartbeats, (heartbeats) => heartbeats.pong(conn.id)));
						break;
					}
					default: {
						const _: never = msg;
						void _;
					}
				}
			},

			close(ws: WSConnection) {
				removeClientSession(ws.id);
				stats.connectionClosed();
				log.info(
					{ ...discordRefLogFields({ wsId: ws.id }), event: "disconnected" },
					"Client disconnected",
				);
			},
		});
}
