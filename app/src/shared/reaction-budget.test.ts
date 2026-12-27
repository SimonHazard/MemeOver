import { describe, expect, test } from "bun:test";
import { appendReactionWithinBudget } from "./reaction-budget";
import type { FloatingReaction, FloatingReactionAnimation } from "./types";

function createReaction(id: string, animation: FloatingReactionAnimation): FloatingReaction {
	return {
		id,
		emoji: "🎉",
		leftPct: 50,
		durationMs: 5000,
		animation,
		opacityPct: 100,
		sizeVmin: 6,
		fadeInPct: 10,
		fadeOutPct: 80,
		amplitudeVw: 8,
		direction: 1,
		rotationDeg: 12,
	};
}

function appendBurst(reactions: FloatingReaction[]): FloatingReaction[] {
	return reactions.reduce<FloatingReaction[]>(appendReactionWithinBudget, []);
}

describe("reaction complexity budget", () => {
	test("evicts the oldest mixed reactions and always admits the latest", () => {
		const existing = [
			...Array.from({ length: 20 }, (_, index) =>
				createReaction(`straight-${index + 1}`, "straight"),
			),
			...Array.from({ length: 4 }, (_, index) =>
				createReaction(`firework-${index + 1}`, "firework"),
			),
		];
		const incoming = createReaction("latest", "pop");

		const retained = appendReactionWithinBudget(existing, incoming);

		expect(retained.map((reaction) => reaction.id)).toEqual([
			...existing.slice(1).map((reaction) => reaction.id),
			incoming.id,
		]);
	});

	for (const [animation, capacity] of [["firework", 12]] as const) {
		test(`a ${animation} burst keeps the newest ${capacity} reactions`, () => {
			const burst = Array.from({ length: 40 }, (_, index) =>
				createReaction(String(index), animation),
			);
			expect(appendBurst(burst)).toEqual(burst.slice(-capacity));
		});
	}
});
