import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { DirectMemeSchema, type Person, type ServerMessage } from "@memeover/shared";
import { directEvent } from "../media/direct";
import type { Identity } from "../utils/types";
import {
	type DiscordLoginProvider,
	DiscordLoginUnavailable,
	type DiscordRefusal,
	SNOWFLAKE,
} from "./discord";
import { acceptsHtml, type CallbackErrorKind, renderCallbackErrorPage } from "./page";
import type { openSessionStore } from "./session-store";

export const DISCORD_LOGIN_BASE_PATH = "/v1/discord-login";
const OAUTH_TTL_MS = 5 * 60 * 1000;
const RETURN_TTL_MS = 60 * 1000;
const MAX_PENDING = 512;
const MAX_CONCURRENT_DISCORD = 16;
const MAX_DISCORD_OPERATIONS_PER_SECOND = 10;
// Every overlay asks for its name after a bot restart: sign-in keeps the other half of the budget.
const MAX_PRESENCE_CHECKS_PER_SECOND = 5;
/** How long a verified member may show their name and send without asking Discord again. */
const MEMBER_TTL_MS = 10 * 60 * 1000;
const MAX_SENDS = 10;
const SENDS_WINDOW_MS = 10_000;
const HEX_TOKEN = /^[a-f0-9]{64}$/;
const MAX_JSON_BYTES = 512;
const MAX_MEME_BYTES = 16 * 1024;

const HEADERS = {
	"cache-control": "no-store",
	"content-security-policy": "default-src 'none'; frame-ancestors 'none'",
	"referrer-policy": "no-referrer",
	"x-content-type-options": "nosniff",
};

const ERRORS = {
	disabled: 503,
	invalid_request: 400,
	invalid_return: 400,
	access_denied: 403,
	session_expired: 401,
	not_member: 403,
	needs_setup: 409,
	discord_unavailable: 503,
	rate_limited: 429,
	service_unavailable: 503,
	connection_closed: 409,
	recipient_offline: 404,
	media_unavailable: 422,
	paused: 409,
};

type GuildRoute = "connection" | "presence" | "send";
type Route = "capability" | "start" | "callback" | "exchange" | "guilds" | "revoke" | GuildRoute;
type ErrorCode = keyof typeof ERRORS;
type Pending = { challenge: string; expiresAt: number };
type Handoff = Pending & { discordCode: string | null };
type Sessions = ReturnType<typeof openSessionStore>;

/** The live overlay connections, which know nothing of Discord sessions. */
export interface ConnectedPeople {
	identify: (connectionId: string, guildId: string, identity: Identity) => boolean;
	forget: (session: string, onlyGuildId?: string) => void;
	send: (guildId: string, personId: string, event: ServerMessage) => boolean;
	isPaused: (guildId: string) => boolean;
}

interface BrokerOptions {
	provider: DiscordLoginProvider;
	sessions: Sessions;
	publicWsUrl: string;
	isReady: () => boolean;
	guildName: (guildId: string) => string | undefined;
	connectionToken: (guildId: string) => string | undefined;
	people: ConnectedPeople;
	reportFailure: (
		event: "discord_login_discord_unavailable" | "discord_login_failed",
		refusal?: DiscordRefusal,
	) => void;
	now?: () => number;
}

function issueToken(): string {
	return randomBytes(32).toString("hex");
}

function fingerprint(token: string): string {
	return createHash("sha256").update(token).digest("hex");
}

function json(body: object, status = 200): Response {
	return Response.json(body, { headers: HEADERS, status });
}

function failure(error: ErrorCode): Response {
	if (error === "rate_limited") {
		return Response.json({ error }, { status: 429, headers: { ...HEADERS, "retry-after": "1" } });
	}
	return json({ error }, ERRORS[error]);
}

async function readObject(
	request: Request,
	maxBytes = MAX_JSON_BYTES,
): Promise<Record<string, unknown>> {
	const type = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
	if (type !== "application/json" || !request.body) return {};
	const reader = request.body.getReader();
	const bytes = new Uint8Array(maxBytes);
	let length = 0;
	try {
		for (;;) {
			const chunk = await reader.read();
			if (chunk.done) break;
			if (length + chunk.value.byteLength > bytes.length) {
				await reader.cancel();
				return {};
			}
			bytes.set(chunk.value, length);
			length += chunk.value.byteLength;
		}
		const result = JSON.parse(
			new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length)),
		);
		return result !== null && typeof result === "object" && !Array.isArray(result) ? result : {};
	} catch {
		return {};
	} finally {
		reader.releaseLock();
	}
}

function callbackFailure(error: CallbackErrorKind, request?: Request): Response {
	if (acceptsHtml(request)) {
		return renderCallbackErrorPage(error, ERRORS[error], request);
	}
	return failure(error);
}

export function disabledDiscordLogin(route: Route, request?: Request): Response {
	if (route === "capability") return json({ enabled: false });
	if (route === "callback") return callbackFailure("disabled", request);
	return failure("disabled");
}

export function createDiscordLoginBroker(options: BrokerOptions) {
	const { provider, sessions, publicWsUrl, people, reportFailure } = options;
	const now = options.now ?? Date.now;
	const authorizations = new Map<string, Pending & { port: number }>();
	const handoffs = new Map<string, Handoff>();
	const members = new Map<string, { person: Person; expiresAt: number }>();
	const sends = new Map<string, { count: number; expiresAt: number }>();
	let activeDiscord = 0;
	let operations = 0;
	let resetOperationsAt = 0;
	let closed = false;

	function purgePending(at: number) {
		for (const pending of [authorizations, handoffs, members, sends]) {
			for (const [key, value] of pending) {
				if (at >= value.expiresAt) pending.delete(key);
			}
		}
	}

	function canSend(accountId: string): boolean {
		const at = now();
		const recent = sends.get(accountId);
		if (!recent || at >= recent.expiresAt) {
			sends.set(accountId, { count: 1, expiresAt: at + SENDS_WINDOW_MS });
			return true;
		}
		return ++recent.count <= MAX_SENDS;
	}

	function reserveDiscordOperation(perSecond = MAX_DISCORD_OPERATIONS_PER_SECOND): boolean {
		const at = now();
		if (at >= resetOperationsAt) {
			operations = 0;
			resetOperationsAt = at + 1000;
		}
		if (activeDiscord >= MAX_CONCURRENT_DISCORD || operations >= perSecond) {
			return false;
		}
		operations++;
		activeDiscord++;
		return true;
	}

	async function start(request: Request): Promise<Response> {
		const { port, challenge } = await readObject(request);
		if (closed) return failure("disabled");
		if (
			typeof port !== "number" ||
			!Number.isInteger(port) ||
			port < 1024 ||
			port > 65535 ||
			typeof challenge !== "string" ||
			!HEX_TOKEN.test(challenge)
		) {
			return failure("invalid_request");
		}

		const at = now();
		purgePending(at);
		if (authorizations.size + handoffs.size >= MAX_PENDING) return failure("rate_limited");
		const state = issueToken();
		const authorizationUrl = provider.authorize(state);
		authorizations.set(fingerprint(state), { challenge, port, expiresAt: at + OAUTH_TTL_MS });
		return json({ authorizationUrl });
	}

	function callback(request: Request): Response {
		const { searchParams } = new URL(request.url);
		const state = searchParams.get("state");
		const discordCode = searchParams.get("code");
		const denial = searchParams.get("error") === "access_denied";
		if (
			!state ||
			!HEX_TOKEN.test(state) ||
			searchParams.getAll("state").length !== 1 ||
			(denial ? discordCode !== null : !discordCode || discordCode.length > 1024) ||
			searchParams.getAll(denial ? "error" : "code").length !== 1 ||
			(!denial && searchParams.has("error"))
		) {
			return callbackFailure("invalid_return", request);
		}
		const key = fingerprint(state);
		const pending = authorizations.get(key);
		if (!pending) return callbackFailure("invalid_return", request);
		authorizations.delete(key);
		const at = now();
		if (at >= pending.expiresAt) return callbackFailure("invalid_return", request);

		const code = issueToken();
		handoffs.set(fingerprint(code), {
			challenge: pending.challenge,
			expiresAt: at + RETURN_TTL_MS,
			discordCode,
		});
		return new Response(null, {
			status: 303,
			headers: {
				...HEADERS,
				location: `http://127.0.0.1:${pending.port}/discord-login/callback?code=${code}`,
			},
		});
	}

	async function exchange(request: Request): Promise<Response> {
		const { code, verifier } = await readObject(request);
		if (closed) return failure("disabled");
		if (
			typeof code !== "string" ||
			!HEX_TOKEN.test(code) ||
			typeof verifier !== "string" ||
			!HEX_TOKEN.test(verifier)
		) {
			return failure("invalid_request");
		}
		const key = fingerprint(code);
		const handoff = handoffs.get(key);
		if (
			!handoff ||
			now() >= handoff.expiresAt ||
			!timingSafeEqual(Buffer.from(fingerprint(verifier)), Buffer.from(handoff.challenge))
		) {
			return failure("invalid_return");
		}
		if (!handoff.discordCode) {
			handoffs.delete(key);
			return failure("access_denied");
		}
		if (!options.isReady()) return failure("discord_unavailable");
		if (!reserveDiscordOperation()) return failure("rate_limited");

		// Consume the return before awaiting Discord or writing a session.
		handoffs.delete(key);
		try {
			const identity = await provider.identity(handoff.discordCode);
			if (closed) return failure("disabled");
			if (!options.isReady()) return failure("discord_unavailable");
			const token = issueToken();
			sessions.insert(
				fingerprint(token),
				{
					account: identity.account,
					guilds: identity.guilds.filter(({ id }) => options.guildName(id) !== undefined),
				},
				now(),
			);
			return json({ token, account: identity.account });
		} finally {
			activeDiscord--;
		}
	}

	async function sessionRequest(
		route: "guilds" | "revoke" | GuildRoute,
		request: Request,
		guildId?: string,
	) {
		const sessionToken = request.headers
			.get("authorization")
			?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
		if (!sessionToken) return failure("session_expired");
		const key = fingerprint(sessionToken);
		if (route === "revoke") {
			sessions.revoke(key);
			people.forget(key);
			return new Response(null, { status: 204, headers: HEADERS });
		}
		const identity = sessions.read(key, now());
		if (!identity) return failure("session_expired");
		if (!options.isReady()) return failure("discord_unavailable");

		if (route === "guilds") {
			const guilds = identity.guilds.flatMap(({ id, canManage }) => {
				const name = options.guildName(id);
				return name === undefined
					? []
					: [
							{
								id,
								name,
								status: options.connectionToken(id) ? "ready" : "needs_setup",
								canManage,
							},
						];
			});
			if (!sessions.touch(key, now())) return failure("session_expired");
			return json({ account: identity.account, guilds });
		}

		if (!guildId || !SNOWFLAKE.test(guildId)) return failure("invalid_request");
		if (
			!identity.guilds.some(({ id }) => id === guildId) ||
			options.guildName(guildId) === undefined
		) {
			return failure("not_member");
		}

		const body = route === "connection" ? {} : await readObject(request, MAX_MEME_BYTES);
		if (closed) return failure("disabled");
		const person = await member(route, guildId, identity.account.id);
		if (closed) return failure("disabled");
		if (!options.isReady()) return failure("discord_unavailable");
		if (person === "rate_limited") return failure("rate_limited");
		if (!person || options.guildName(guildId) === undefined) {
			people.forget(key, guildId);
			return failure("not_member");
		}
		if (!sessions.touch(key, now())) return failure("session_expired");
		const token = options.connectionToken(guildId);
		if (!token) return failure("needs_setup");

		switch (route) {
			case "connection":
				return json({ guildId, token, wsUrl: publicWsUrl });
			case "presence":
				if (typeof body.connectionId !== "string") return failure("invalid_request");
				return people.identify(body.connectionId, guildId, { person, session: key })
					? json({ id: person.id })
					: failure("connection_closed");
			case "send":
				return send(guildId, person, body);
		}
	}

	/** Handing out the server token always asks Discord. Names and sends accept a recent answer. */
	async function member(route: GuildRoute, guildId: string, accountId: string) {
		const key = `${guildId}:${accountId}`;
		const known = members.get(key);
		if (route !== "connection" && known && now() < known.expiresAt) return known.person;
		const perSecond = route === "presence" ? MAX_PRESENCE_CHECKS_PER_SECOND : undefined;
		if (!reserveDiscordOperation(perSecond)) return "rate_limited";
		try {
			const person = await provider.member(guildId, accountId);
			if (person) members.set(key, { person, expiresAt: now() + MEMBER_TTL_MS });
			else members.delete(key);
			return person;
		} finally {
			activeDiscord--;
		}
	}

	function send(guildId: string, sender: Person, body: Record<string, unknown>): Response {
		const meme = DirectMemeSchema.safeParse(body);
		if (!meme.success) return failure("invalid_request");
		if (people.isPaused(guildId)) return failure("paused");
		const event = directEvent(guildId, sender, meme.data, now());
		if (typeof event === "string") return failure(event);
		if (!canSend(sender.id)) return failure("rate_limited");
		return people.send(guildId, meme.data.recipient, event)
			? new Response(null, { status: 204, headers: HEADERS })
			: failure("recipient_offline");
	}

	return {
		async handle(route: Route, request: Request, guildId?: string): Promise<Response> {
			if (closed) return disabledDiscordLogin(route, request);
			try {
				switch (route) {
					case "capability":
						return json({ enabled: true });
					case "start":
						return await start(request);
					case "callback":
						return callback(request);
					case "exchange":
						return await exchange(request);
					default:
						return await sessionRequest(route, request, guildId);
				}
			} catch (error) {
				// Upstream errors may carry a URL, authorization header or response body.
				if (error instanceof DiscordLoginUnavailable) {
					reportFailure("discord_login_discord_unavailable", error.refusal);
					return route === "callback"
						? callbackFailure("discord_unavailable", request)
						: failure("discord_unavailable");
				}
				reportFailure("discord_login_failed");
				return route === "callback"
					? callbackFailure("service_unavailable", request)
					: failure("service_unavailable");
			}
		},
		purge() {
			if (closed) return;
			const at = now();
			purgePending(at);
			sessions.purge(at);
		},
		close() {
			closed = true;
			authorizations.clear();
			handoffs.clear();
			members.clear();
			sends.clear();
			sessions.close();
		},
	};
}
