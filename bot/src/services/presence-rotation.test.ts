import { expect, test } from "bun:test";
import { Effect, Layer, ManagedRuntime } from "effect";
import { TestClock } from "effect/testing";
import { PresenceRotation } from "./presence-rotation";

test("moves on once a minute, even when Discord reports ready twice, and stops with the bot", async () => {
	const runtime = ManagedRuntime.make(
		PresenceRotation.layer.pipe(Layer.provideMerge(TestClock.layer())),
	);
	let shown = 0;
	const start = Effect.flatMap(PresenceRotation, (rotation) =>
		rotation.start(() => {
			shown++;
		}),
	);
	const adjust = (ms: number) => runtime.runPromise(TestClock.adjust(ms));
	await runtime.runPromise(start);
	await runtime.runPromise(start);
	await adjust(59_999);
	expect(shown).toBe(0);
	await adjust(1);
	expect(shown).toBe(1);
	await adjust(120_000);
	expect(shown).toBe(3);
	await runtime.dispose();
	expect(shown).toBe(3);
});
