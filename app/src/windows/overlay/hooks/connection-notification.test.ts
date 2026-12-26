import { expect, test } from "bun:test";
import { type ConnectionTracker, newlyConnectedCount } from "./connection-notification";

const at = (count: number): ConnectionTracker => ({ count });
const announce = (tracker: ConnectionTracker, count: number) =>
	newlyConnectedCount(tracker, count, true, "alive").announce;

test("disabled notifications and hidden overlays suppress arrivals but keep tracking", () => {
	const disabled = newlyConnectedCount(at(1), 2, false, "alive");
	expect(disabled).toEqual({
		tracker: at(2),
		announce: 0,
	});
	expect(announce(disabled.tracker, 2)).toBe(0);
	const hidden = newlyConnectedCount(disabled.tracker, 3, true, "closed");
	expect(hidden).toEqual({ tracker: at(3), announce: 0 });
	expect(announce(hidden.tracker, 3)).toBe(0);
	expect(announce(hidden.tracker, 4)).toBe(1);
});
