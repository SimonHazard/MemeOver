import { join } from "node:path";
import type { ServerMessage } from "@memeover/shared";
import { Effect } from "effect";
import { destroyDiscordClient, discordLoginGuilds, startBot } from "./bot";
import { registerCommands } from "./commands/commands";
import { createDiscordLoginBroker } from "./discord-login/broker";
import { loadDiscordLoginConfig } from "./discord-login/config";
import { createDiscordLoginProvider } from "./discord-login/discord";
import { openSessionStore } from "./discord-login/session-store";
import { createShutdownDeadline, lifecycleExitCode, runBot } from "./lifecycle";
import { BotRuntime } from "./runtime";
import { createServer, forgetDiscordSession, identifyConnection, sendToPerson } from "./server";
import { config } from "./utils/config";
import { isPausedAt } from "./utils/guild-pause";
import { rearmAllGuildPauses } from "./utils/guild-pause-timers";
import { logger } from "./utils/logger";
import { guildRegistry, resolveDataDir } from "./utils/registry";
import { store } from "./utils/store";

const log = logger.child({ module: "index" });

function startDiscordLogin() {
	const oauth = loadDiscordLoginConfig(config);
	if (!oauth) return undefined;
	const sessions = openSessionStore(
		join(resolveDataDir(process.env, process.cwd()), "discord-sessions.db"),
	);
	const broker = createDiscordLoginBroker({
		provider: createDiscordLoginProvider(oauth),
		sessions,
		publicWsUrl: config.publicWsUrl,
		isReady: discordLoginGuilds.isReady,
		guildName: discordLoginGuilds.name,
		connectionToken: (guildId) => guildRegistry.getConfig(guildId)?.token,
		people: {
			identify: identifyConnection,
			forget: forgetDiscordSession,
			send: sendToPerson,
			isPaused: (guildId) => isPausedAt(guildRegistry.getConfig(guildId), Date.now()),
		},
		reportFailure: (event, refusal) =>
			log.warn({ event, ...refusal }, "Discord login request failed"),
	});
	try {
		broker.purge();
	} catch (error) {
		broker.close();
		throw error;
	}
	const cleanup = Effect.runFork(
		Effect.sleep(60_000).pipe(
			Effect.andThen(
				Effect.sync(() => {
					try {
						broker.purge();
					} catch {
						log.warn({ event: "discord_login_cleanup_failed" }, "Discord login cleanup failed");
					}
				}),
			),
			Effect.forever,
		),
	);
	return {
		broker,
		close() {
			cleanup.interruptUnsafe();
			broker.close();
		},
	};
}

const deadline = createShutdownDeadline(() => {
	log.error({ event: "shutdown_timeout" }, "Graceful shutdown timed out");
	process.exit(1);
});

// The lifecycle owns BotRuntime, so it must run outside that runtime.
const lifecycle = Effect.runFork(
	runBot({
		listen: () => {
			const discordLogin = startDiscordLogin();
			try {
				const app = createServer(BotRuntime, discordLogin?.broker);
				app.listen(config.wsPort, () => {
					log.info(
						{ event: "listening", port: config.wsPort },
						`WebSocket server running at ws://localhost:${config.wsPort}/ws`,
					);
				});
				return async () => {
					try {
						await app.stop();
					} finally {
						discordLogin?.close();
					}
				};
			} catch (error) {
				discordLogin?.close();
				throw error;
			}
		},
		rearmPauses: rearmAllGuildPauses,
		loginDiscord: startBot,
		registerCommands,
		destroyDiscord: destroyDiscordClient,
		flushRegistry: () => guildRegistry.flush(),
		notifyClientsOfShutdown: () => {
			const shutdownPayload = JSON.stringify({
				type: "ERROR",
				code: "SERVER_SHUTDOWN",
				message: "Server is shutting down",
			} satisfies ServerMessage);
			for (const client of store.getAllClients()) {
				try {
					client.ws_ref.send(shutdownPayload);
					client.ws_ref.close();
				} catch {
					// Keep notifying other clients if one transport fails.
				}
			}
		},
		disposeRuntime: () => BotRuntime.dispose(),
		beginShutdown: () => deadline.start(),
		logFailure: (event, err, message) => log.error({ event, err }, message),
	}),
);

lifecycle.addObserver((exit) => {
	deadline.clear();
	process.exit(lifecycleExitCode(exit));
});

// ─── Graceful shutdown ────────────────────────────────────────────────────────

let shuttingDown = false;
function shutdown(signal: string): void {
	if (shuttingDown) return;
	shuttingDown = true;
	deadline.start();
	log.info({ event: "shutdown", signal }, `Received ${signal}, shutting down gracefully...`);
	lifecycle.interruptUnsafe();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// ─── Unhandled errors ─────────────────────────────────────────────────────────

// Prefer a restart under restart: unless-stopped after an unhandled failure.
// Continuing with unknown state risks corrupting subsequent work.
process.on("unhandledRejection", (reason) => {
	log.error({ event: "unhandled_rejection", err: reason }, "Unhandled promise rejection");
	process.exit(1);
});

process.on("uncaughtException", (err) => {
	log.error({ event: "uncaught_exception", err }, "Uncaught exception");
	process.exit(1);
});
