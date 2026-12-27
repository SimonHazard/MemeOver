import type { Person } from "@memeover/shared";
import { CDN, calculateUserDefaultAvatarIndex, PermissionFlagsBits } from "discord.js";
import { Data, Redacted } from "effect";
import type { SessionIdentity } from "./session-store";

const DISCORD = "https://discord.com";
const API = `${DISCORD}/api/v10`;
const TIMEOUT_MS = 5_000;
export const SNOWFLAKE = /^\d{1,20}$/;

export interface DiscordLoginConfig {
	clientId: string;
	clientSecret: Redacted.Redacted<string>;
	botToken: Redacted.Redacted<string>;
	redirectUri: string;
}

export interface DiscordLoginProvider {
	authorize(state: string): string;
	identity(code: string): Promise<SessionIdentity>;
	/** The person as this guild knows them, or undefined when they are not a member. */
	member(guildId: string, accountId: string): Promise<Person | undefined>;
}

/** Where Discord refused, for the logs. Never a URL, a header or a response body. */
export interface DiscordRefusal {
	step: "token" | "account" | "guilds" | "member";
	status: number;
}

export class DiscordLoginUnavailable extends Data.TaggedError("DiscordLoginUnavailable")<{
	refusal?: DiscordRefusal;
}> {}

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

const cdn = new CDN();
// Still pictures: an animated avatar would play without end in a list.
const AVATAR = { size: 64, forceStatic: true } as const;

function text(value: unknown): string | undefined {
	return typeof value === "string" && value ? value : undefined;
}

function toPerson(
	guildId: string,
	accountId: string,
	member: Record<string, unknown>,
	user: Record<string, unknown>,
): Person {
	const guildAvatar = text(member.avatar);
	const avatar = text(user.avatar);
	return {
		id: accountId,
		name: text(member.nick) ?? text(user.global_name) ?? text(user.username) ?? accountId,
		avatar_url: guildAvatar
			? cdn.guildMemberAvatar(guildId, accountId, guildAvatar, AVATAR)
			: avatar
				? cdn.avatar(accountId, avatar, AVATAR)
				: cdn.defaultAvatar(calculateUserDefaultAvatarIndex(accountId)),
	};
}

export function createDiscordLoginProvider(
	config: DiscordLoginConfig,
	request: (url: string, init: RequestInit) => Promise<Response> = fetch,
): DiscordLoginProvider {
	async function fetchDiscord(path: string, init: RequestInit): Promise<Response> {
		try {
			return await request(`${API}${path}`, {
				...init,
				redirect: "error",
				signal: AbortSignal.timeout(TIMEOUT_MS),
			});
		} catch {
			throw new DiscordLoginUnavailable({});
		}
	}

	async function json(response: Response): Promise<unknown> {
		try {
			return await response.json();
		} catch {
			throw new DiscordLoginUnavailable({});
		}
	}

	async function successfulJson(
		response: Response,
		step: DiscordRefusal["step"],
	): Promise<unknown> {
		if (!response.ok) {
			await response.body?.cancel().catch(() => {});
			throw new DiscordLoginUnavailable({ refusal: { step, status: response.status } });
		}
		return json(response);
	}

	return {
		authorize(state) {
			const url = new URL("/oauth2/authorize", DISCORD);
			url.search = new URLSearchParams({
				client_id: config.clientId,
				redirect_uri: config.redirectUri,
				response_type: "code",
				scope: "identify guilds",
				state,
			}).toString();
			return url.toString();
		},
		async identity(code) {
			const token = await successfulJson(
				await fetchDiscord("/oauth2/token", {
					method: "POST",
					headers: { "content-type": "application/x-www-form-urlencoded" },
					body: new URLSearchParams({
						grant_type: "authorization_code",
						code,
						client_id: config.clientId,
						client_secret: Redacted.value(config.clientSecret),
						redirect_uri: config.redirectUri,
					}),
				}),
				"token",
			);
			if (!isRecord(token) || typeof token.access_token !== "string" || !token.access_token) {
				throw new DiscordLoginUnavailable({});
			}
			const headers = { authorization: `Bearer ${token.access_token}` };
			const [account, guilds] = await Promise.all([
				fetchDiscord("/users/@me", { headers }).then((res) => successfulJson(res, "account")),
				fetchDiscord("/users/@me/guilds", { headers }).then((res) => successfulJson(res, "guilds")),
			]);
			if (
				!isRecord(account) ||
				typeof account.id !== "string" ||
				!SNOWFLAKE.test(account.id) ||
				typeof account.username !== "string" ||
				!Array.isArray(guilds)
			) {
				throw new DiscordLoginUnavailable({});
			}

			const setupPermissions = PermissionFlagsBits.Administrator | PermissionFlagsBits.ManageGuild;
			return {
				account: {
					id: account.id,
					name:
						typeof account.global_name === "string" && account.global_name
							? account.global_name
							: account.username,
				},
				guilds: guilds.map((guild: unknown) => {
					if (
						!isRecord(guild) ||
						typeof guild.id !== "string" ||
						!SNOWFLAKE.test(guild.id) ||
						typeof guild.permissions !== "string" ||
						!SNOWFLAKE.test(guild.permissions)
					) {
						throw new DiscordLoginUnavailable({});
					}
					return {
						id: guild.id,
						canManage:
							guild.owner === true || (BigInt(guild.permissions) & setupPermissions) !== 0n,
					};
				}),
			};
		},
		async member(guildId, accountId) {
			const response = await fetchDiscord(`/guilds/${guildId}/members/${accountId}`, {
				headers: { authorization: `Bot ${Redacted.value(config.botToken)}` },
			});
			if (response.status === 404) {
				const body = await json(response);
				if (isRecord(body) && (body.code === 10007 || body.code === 10004)) return undefined;
				throw new DiscordLoginUnavailable({});
			}
			const member = await successfulJson(response, "member");
			if (
				!isRecord(member) ||
				!isRecord(member.user) ||
				member.user.id !== accountId ||
				(member.pending !== undefined && typeof member.pending !== "boolean")
			) {
				throw new DiscordLoginUnavailable({});
			}
			return member.pending === true
				? undefined
				: toPerson(guildId, accountId, member, member.user);
		},
	};
}
