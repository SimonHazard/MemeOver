import { Effect } from "effect";
import { BotRuntime } from "../runtime";
import { PresenceRotation } from "../services/presence-rotation";
import { showNextPresence } from "./presence";

export function startPresenceRotation(): void {
	BotRuntime.runSync(
		Effect.flatMap(PresenceRotation, (rotation) => rotation.start(showNextPresence)),
	);
}
