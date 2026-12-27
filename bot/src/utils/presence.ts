import { ActivityType, type Client, type ClientPresenceStatus } from "discord.js";
import pkg from "../../package.json";
import { logger } from "./logger";
import { guildRegistry } from "./registry";
import { store } from "./store";

const log = logger.child({ module: "presence" });

const PRESENCE_REFRESH_DEBOUNCE_MS = 15_000;
/** The total starts at zero with the release that counts it: a tiny number would undersell the bot. */
const MIN_MEMES_SHOWN = 1_000;

let client: Client | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let lastSignature: string | null = null;
let turn = 0;

interface PresenceCounts {
	overlays: number;
	activeGuilds: number;
	registeredGuilds: number;
	memes: number;
}

function plural(count: number, singular: string): string {
	return `${count.toLocaleString("en-US")} ${count === 1 ? singular : `${singular}s`}`;
}

/** Everyone sees the same presence whatever their language, so these lines stay in English. */
export function presenceLines({
	overlays,
	activeGuilds,
	registeredGuilds,
	memes,
}: PresenceCounts): string[] {
	const lines: string[] = [];
	if (overlays > 0) {
		lines.push(`${plural(overlays, "overlay")} live on ${plural(activeGuilds, "server")}`);
	} else if (registeredGuilds > 0) {
		lines.push(`Ready on ${plural(registeredGuilds, "server")}`);
	} else {
		lines.push("Start with /memeover setup");
	}
	if (memes >= MIN_MEMES_SHOWN) lines.push(`${plural(memes, "meme")} sent`);
	return lines;
}

/** Runs from timers and Discord listeners, where an error would stop the bot. */
function refreshPresence(): void {
	if (!client?.user) return;

	try {
		const overlays = store.getJoinedClientCount();
		const status: ClientPresenceStatus = overlays > 0 ? "online" : "idle";
		const lines = presenceLines({
			overlays,
			activeGuilds: store.getGuildCount(),
			registeredGuilds: guildRegistry.getRegisteredCount(),
			memes: guildRegistry.getMemeCount(),
		});
		const state = lines[turn % lines.length];
		const signature = `${status}:${state}`;
		if (signature === lastSignature) return;

		// A custom status shows `state` alone; the other types put a verb such as "Watching" before it.
		client.user.setPresence({
			status,
			activities: [{ name: "MemeOver", type: ActivityType.Custom, state }],
		});
		lastSignature = signature;
		log.debug({ event: "presence_updated", status, activity: state }, "Discord presence updated");
	} catch (err) {
		log.warn({ event: "presence_update_failed", err }, "Failed to update Discord presence");
	}
}

/** Discord forgets the status when it opens a new session, even if the text has not changed. */
export function resendPresence(): void {
	lastSignature = null;
	refreshPresence();
}

export function attachPresenceClient(discordClient: Client): void {
	client = discordClient;
	refreshPresence();
	log.info({ event: "presence_attached", version: pkg.version }, "Discord presence attached");
}

export function showNextPresence(): void {
	turn++;
	refreshPresence();
}

/** Updates the numbers of the line on display, without moving to the next one. */
export function schedulePresenceRefresh(): void {
	if (!client?.user) return;
	if (refreshTimer) return;

	refreshTimer = setTimeout(() => {
		refreshTimer = null;
		refreshPresence();
	}, PRESENCE_REFRESH_DEBOUNCE_MS);
}
