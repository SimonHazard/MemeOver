import type { MediaEvent, TextEvent } from "@memeover/shared";

/** Wraps a raw event with a stable React key. */
export function toQueueItem<T extends MediaEvent | TextEvent>(event: T): T & { queueId: string } {
	return { ...event, queueId: crypto.randomUUID() };
}
