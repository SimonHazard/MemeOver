import { Redacted } from "effect";
import type { BotConfig } from "../utils/config";
import { DISCORD_LOGIN_BASE_PATH } from "./broker";
import type { DiscordLoginConfig } from "./discord";

export function loadDiscordLoginConfig(
	bot: Pick<BotConfig, "discordClientId" | "discordToken" | "publicWsUrl">,
	env: Record<string, string | undefined> = process.env,
): DiscordLoginConfig | undefined {
	if (env.DISCORD_LOGIN_ENABLED !== "true") return undefined;

	const clientSecret = env.DISCORD_OAUTH_CLIENT_SECRET;
	if (!clientSecret?.trim()) {
		throw new Error(
			"[Config] DISCORD_OAUTH_CLIENT_SECRET is required when Discord login is enabled",
		);
	}

	const redirect = URL.parse(env.DISCORD_OAUTH_REDIRECT_URI ?? "");
	const websocket = URL.parse(bot.publicWsUrl);
	if (
		redirect?.protocol !== "https:" ||
		redirect.href !== `${redirect.origin}${DISCORD_LOGIN_BASE_PATH}/callback` ||
		websocket?.protocol !== "wss:" ||
		redirect.host !== websocket.host
	) {
		throw new Error(
			"[Config] DISCORD_OAUTH_REDIRECT_URI must be the HTTPS Discord login callback on the public bot host",
		);
	}

	return {
		clientId: bot.discordClientId,
		clientSecret: Redacted.make(clientSecret),
		botToken: bot.discordToken,
		redirectUri: redirect.toString(),
	};
}
