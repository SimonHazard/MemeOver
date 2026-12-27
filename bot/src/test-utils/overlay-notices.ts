import { join } from "node:path";

type Tracker = { count: number | null };

// The overlay's module uses the app's "@/" alias, which the bot's type check cannot resolve.
// A computed path runs the real code without pulling the app into that check.
const overlay: {
	INITIAL_CONNECTION_TRACKER: Tracker;
	newlyConnectedCount: (
		tracker: Tracker,
		count: number,
		enabled: boolean,
		health: "alive",
	) => { tracker: Tracker; announce: number };
} = await import(
	join(import.meta.dir, "../../../app/src/windows/overlay/hooks/connection-notification.ts")
);

/** "N users connected" notices that the shipped overlay shows for the counts it receives. */
export function notices(counts: readonly number[]): number[] {
	let tracker = overlay.INITIAL_CONNECTION_TRACKER;
	const shown: number[] = [];
	for (const count of counts) {
		const next = overlay.newlyConnectedCount(tracker, count, true, "alive");
		tracker = next.tracker;
		if (next.announce > 0) shown.push(next.announce);
	}
	return shown;
}
