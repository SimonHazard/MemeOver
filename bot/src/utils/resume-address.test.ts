import { expect, test } from "bun:test";
import { isCheckDue } from "./resume-address";

const never = Number.NEGATIVE_INFINITY;

test("the addresses are compared only after 10 s of failures, then every 10 s", () => {
	const shard = { downSince: 1_000, checkedAt: never, switchedAt: never };
	expect(isCheckDue({ ...shard, downSince: undefined }, 60_000)).toBe(false);
	expect(isCheckDue(shard, 10_999)).toBe(false);
	expect(isCheckDue(shard, 11_000)).toBe(true);
	expect(isCheckDue({ ...shard, checkedAt: 11_000 }, 20_999)).toBe(false);
	expect(isCheckDue({ ...shard, checkedAt: 11_000 }, 21_000)).toBe(true);
});

test("the main address is used at most once every 3 minutes", () => {
	const shard = { downSince: 100_000, checkedAt: 50_000, switchedAt: 50_000 };
	expect(isCheckDue(shard, 229_999)).toBe(false);
	expect(isCheckDue(shard, 230_000)).toBe(true);
});
