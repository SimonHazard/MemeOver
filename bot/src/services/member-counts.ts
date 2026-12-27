import type { ServerMessage } from "@memeover/shared";
import { Context, Effect, FiberMap, Layer } from "effect";
import { store } from "../utils/store";

/** A count goes to every overlay in the guild: one per join would cost N² messages in a burst. */
const WINDOW_MS = 250;

interface Window {
	/** Installs behind the last count sent. */
	installs: ReadonlySet<string>;
	changed: boolean;
}

/**
 * Overlays announce arrivals from increases alone, so a departure in the same window would hide
 * one. Everyone seen in the window is then counted first. Starting from the lowest count instead
 * would make an overlay that has just joined announce itself.
 */
export function countsToSend(before: ReadonlySet<string>, now: ReadonlySet<string>): number[] {
	const arrivals = [...now].filter((install) => !before.has(install)).length;
	const seen = before.size + arrivals;
	return arrivals > 0 && seen > now.size ? [seen, now.size] : [now.size];
}

function sendCount(guildId: string, count: number): void {
	const payload = JSON.stringify({
		type: "MEMBER_COUNT_UPDATE",
		guild_id: guildId,
		count,
	} satisfies ServerMessage);

	for (const wsId of [...store.getGuildMembers(guildId)]) {
		try {
			store.getClient(wsId)?.ws_ref.send(payload);
		} catch {
			// Ignore — the close handler will clean up stale sockets
		}
	}
}

/** Sends a lone join or leave at once, then at most one update per window while changes go on. */
export class MemberCounts extends Context.Service<
	MemberCounts,
	{
		/** Call after every membership change, including the one that empties the guild. */
		changed: (guildId: string) => Effect.Effect<void>;
	}
>()("memeover/MemberCounts") {
	static readonly layer = Layer.effect(
		MemberCounts,
		Effect.gen(function* () {
			const timers = yield* FiberMap.make<string, void, never>();
			const windows = new Map<string, Window>();
			const hold = (guildId: string, window: Window) =>
				Effect.gen(function* () {
					while (true) {
						yield* Effect.sleep(WINDOW_MS);
						if (!window.changed) return;
						const before = window.installs;
						window.installs = store.getGuildInstalls(guildId);
						window.changed = false;
						for (const count of countsToSend(before, window.installs)) sendCount(guildId, count);
					}
				}).pipe(Effect.ensuring(Effect.sync(() => windows.delete(guildId))));
			return {
				changed: (guildId) =>
					Effect.suspend(() => {
						if (store.getGuildMembers(guildId).size === 0) return FiberMap.remove(timers, guildId);
						const open = windows.get(guildId);
						if (open) {
							open.changed = true;
							return Effect.void;
						}
						const window = { installs: store.getGuildInstalls(guildId), changed: false };
						windows.set(guildId, window);
						sendCount(guildId, window.installs.size);
						return Effect.asVoid(FiberMap.run(timers, guildId, hold(guildId, window)));
					}),
			};
		}),
	);
}
