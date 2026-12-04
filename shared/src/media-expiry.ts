import { tryParseUrl } from "./url";

export const DISCORD_CDN_HOSTS: ReadonlySet<string> = new Set([
	"cdn.discordapp.com",
	"media.discordapp.net",
]);
export function getCdnUrlExpiresAt(url: string): number | undefined {
	const ex = tryParseUrl(url)?.searchParams.get("ex");
	if (!ex) return undefined;
	const seconds = Number.parseInt(ex, 16);
	return Number.isNaN(seconds) ? undefined : seconds * 1000;
}
export function isCdnUrlExpired(url: string, now: number = Date.now()): boolean {
	const expiresAt = getCdnUrlExpiresAt(url);
	return expiresAt !== undefined && expiresAt < now;
}
export function isDiscordCdnUrl(url: string): boolean {
	const parsed = tryParseUrl(url);
	return parsed !== null && DISCORD_CDN_HOSTS.has(parsed.hostname);
}
