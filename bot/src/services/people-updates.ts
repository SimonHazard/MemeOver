import type { ServerMessage } from "@memeover/shared";
import { Context, Effect, FiberMap, Layer } from "effect";
import { store } from "../utils/store";

const MIN_DELAY_MS = 250;
const DELAY_PER_SOCKET_MS = 10;
const MAX_DELAY_MS = 10_000;

/**
 * Every named overlay receives every name, so an update costs N². The wait grows with the guild:
 * a few friends see an arrival at once, and a crowd reconnecting together shares a few updates.
 */
export function peopleDelay(sockets: number): number {
	return Math.min(MIN_DELAY_MS + sockets * DELAY_PER_SOCKET_MS, MAX_DELAY_MS);
}

function sendPeople(guildId: string): void {
	const recipients = store.getIdentifiedSockets(guildId);
	if (recipients.length === 0) return;
	const payload = JSON.stringify({
		type: "PEOPLE_UPDATE",
		guild_id: guildId,
		...store.getGuildPeople(guildId),
	} satisfies ServerMessage);
	for (const wsId of recipients) {
		try {
			store.getClient(wsId)?.ws_ref.send(payload);
		} catch {
			// Ignore: the close handler will clean up stale sockets.
		}
	}
}

/** Tells named overlays who is connected, at most once per delay while people come and go. */
export class PeopleUpdates extends Context.Service<
	PeopleUpdates,
	{
		/** Call after every change of membership or identity. */
		changed: (guildId: string) => Effect.Effect<void>;
	}
>()("memeover/PeopleUpdates") {
	static readonly layer = Layer.effect(
		PeopleUpdates,
		Effect.gen(function* () {
			const timers = yield* FiberMap.make<string, void, never>();
			const waiting = new Set<string>();
			return {
				changed: (guildId) =>
					Effect.suspend(() => {
						// Without anyone to tell, a guild where nobody signs in costs nothing.
						if (waiting.has(guildId) || store.getIdentifiedSockets(guildId).length === 0) {
							return Effect.void;
						}
						waiting.add(guildId);
						return Effect.sleep(peopleDelay(store.getGuildMembers(guildId).size)).pipe(
							Effect.andThen(Effect.sync(() => sendPeople(guildId))),
							Effect.ensuring(Effect.sync(() => waiting.delete(guildId))),
							(update) => FiberMap.run(timers, guildId, update),
							Effect.asVoid,
						);
					}),
			};
		}),
	);
}
