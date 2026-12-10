import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { type DiscordLoginProvider, DiscordLoginUnavailable, SNOWFLAKE } from "./discord";
import { acceptsHtml, type CallbackErrorKind, renderCallbackErrorPage } from "./page";
import type { openSessionStore } from "./session-store";

export const DISCORD_LOGIN_BASE_PATH = "/v1/discord-login";
const OAUTH_TTL_MS = 5 * 60 * 1000;
const RETURN_TTL_MS = 60 * 1000;
const MAX_PENDING = 512;
const MAX_CONCURRENT_DISCORD = 16;
const MAX_DISCORD_OPERATIONS_PER_SECOND = 10;
const HEX_TOKEN = /^[a-f0-9]{64}$/;
const MAX_JSON_BYTES = 512;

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
};

type Route = "capability" | "start" | "callback" | "exchange" | "guilds" | "connection" | "revoke";
type ErrorCode = keyof typeof ERRORS;
type Pending = { challenge: string; expiresAt: number };
type Handoff = Pending & { discordCode: string | null };
type Sessions = ReturnType<typeof openSessionStore>;

interface BrokerOptions {
	provider: DiscordLoginProvider;
	sessions: Sessions;
	publicWsUrl: string;
	isReady: () => boolean;
	guildName: (guildId: string) => string | undefined;
	connectionToken: (guildId: string) => string | undefined;
	reportFailure: (event: "discord_login_discord_unavailable" | "discord_login_failed") => void;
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

async function readObject(request: Request): Promise<Record<string, unknown>> {
	const type = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
	if (type !== "application/json" || !request.body) return {};
	const reader = request.body.getReader();
	const bytes = new Uint8Array(MAX_JSON_BYTES);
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
	const { provider, sessions, publicWsUrl, reportFailure } = options;
	const now = options.now ?? Date.now;
	const authorizations = new Map<string, Pending & { port: number }>();
	const handoffs = new Map<string, Handoff>();
	let activeDiscord = 0;
	let operations = 0;
	let resetOperationsAt = 0;
	let closed = false;

	function purgePending(at: number) {
		for (const pending of [authorizations, handoffs]) {
			for (const [key, value] of pending) {
				if (at >= value.expiresAt) pending.delete(key);
			}
		}
	}

	function reserveDiscordOperation(): boolean {
		const at = now();
		if (at >= resetOperationsAt) {
			operations = 0;
			resetOperationsAt = at + 1000;
		}
		if (
			activeDiscord >= MAX_CONCURRENT_DISCORD ||
			operations >= MAX_DISCORD_OPERATIONS_PER_SECOND
		) {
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
		route: "guilds" | "connection" | "revoke",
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
		if (!reserveDiscordOperation()) return failure("rate_limited");
		try {
			const isMember = await provider.isMember(guildId, identity.account.id);
			if (closed) return failure("disabled");
			if (!options.isReady()) return failure("discord_unavailable");
			if (!isMember || options.guildName(guildId) === undefined) return failure("not_member");
			if (!sessions.touch(key, now())) return failure("session_expired");
			const token = options.connectionToken(guildId);
			return token ? json({ guildId, token, wsUrl: publicWsUrl }) : failure("needs_setup");
		} finally {
			activeDiscord--;
		}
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
					reportFailure("discord_login_discord_unavailable");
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
			sessions.close();
		},
	};
}
