import { Context, Effect, FiberHandle, Layer } from "effect";

const ROTATION_INTERVAL_MS = 60_000;

/** Calls back every minute until the runtime is disposed. A second start keeps the first. */
export class PresenceRotation extends Context.Service<
	PresenceRotation,
	{ start: (showNext: () => void) => Effect.Effect<void> }
>()("memeover/PresenceRotation") {
	static readonly layer = Layer.effect(
		PresenceRotation,
		Effect.gen(function* () {
			const job = yield* FiberHandle.make<void, never>();
			return {
				start: (showNext) =>
					FiberHandle.run(
						job,
						Effect.sync(showNext).pipe(Effect.delay(ROTATION_INTERVAL_MS), Effect.forever),
						{ onlyIfMissing: true },
					).pipe(Effect.asVoid),
			};
		}),
	);
}
