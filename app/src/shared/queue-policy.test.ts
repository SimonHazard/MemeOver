import { expect, test } from "bun:test";
import { canEnqueue } from "./queue-policy";

const opts = { maxQueue: 50, maxPerAuthor: 3 };
for (const count of [2, 3, 4])
	test(`author count ${count}`, () =>
		expect(
			canEnqueue(
				Array.from({ length: count }, () => ({ author_id: "a" })),
				{ author_id: "a" },
				opts,
			),
		).toBe(count >= 3 ? "author_limit" : null));
test("replay cannot bypass global limit", () =>
	expect(
		canEnqueue(
			Array.from({ length: 50 }, () => ({ author_id: "a" })),
			{ author_id: "b" },
			{ ...opts, isReplay: true },
		),
	).toBe("queue_full"));
test("anonymous still respects global limit", () =>
	expect(
		canEnqueue(
			Array.from({ length: 50 }, () => ({ author_id: "secret" })),
			{ author_id: "secret", anonymous: true },
			opts,
		),
	).toBe("queue_full"));
