import { afterEach, expect, test } from "bun:test";
import { Effect, Layer, ManagedRuntime } from "effect";
import { TestClock } from "effect/testing";
import { notices } from "../test-utils/overlay-notices";
import { store } from "../utils/store";
import { countsToSend, MemberCounts } from "./member-counts";

const cleanups: Array<() => unknown> = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function fixture() {
	const guild = crypto.randomUUID();
	const runtime = ManagedRuntime.make(
		MemberCounts.layer.pipe(Layer.provideMerge(TestClock.layer())),
	);
	cleanups.push(() => runtime.dispose());
	const changed = () =>
		runtime.runSync(Effect.flatMap(MemberCounts, (counts) => counts.changed(guild)));
	return {
		guild,
		runtime,
		changed,
		adjust: (ms: number) => runtime.runPromise(TestClock.adjust(ms)),
		join(install?: string) {
			const id = crypto.randomUUID();
			const counts: number[] = [];
			store.addClient(id, {
				id,
				send: (payload) => counts.push(JSON.parse(String(payload)).count),
				close() {},
			});
			store.joinGuild(id, guild);
			store.setClientId(id, install);
			cleanups.push(() => store.removeClient(id));
			changed();
			return {
				id,
				counts,
				leave() {
					store.removeClient(id);
					changed();
				},
			};
		},
	};
}

test("for any change, overlays announce exactly the arrivals and never themselves", () => {
	const installs = ["a", "b", "c", "d"];
	const subsets = Array.from(
		{ length: 2 ** installs.length },
		(_, bits) => new Set(installs.filter((_, i) => bits & (1 << i))),
	);
	for (const before of subsets) {
		for (const now of subsets) {
			const counts = countsToSend(before, now);
			const arrivals = [...now].filter((install) => !before.has(install)).length;
			expect(counts.length).toBeLessThanOrEqual(2);
			expect(counts[counts.length - 1]).toBe(now.size);
			expect(notices([before.size, ...counts])).toEqual(arrivals ? [arrivals] : []);
			// First counts received by an overlay that joined during the window.
			expect(notices(counts)).toEqual([]);
		}
	}
});

test("a lone join or leave is sent at once and nothing follows", async () => {
	const f = fixture();
	const first = f.join();
	expect(first.counts).toEqual([1]);
	await f.adjust(1000);
	const second = f.join();
	expect(first.counts).toEqual([1, 2]);
	expect(second.counts).toEqual([2]);
	await f.adjust(1000);
	second.leave();
	expect(first.counts).toEqual([1, 2, 1]);
	await f.adjust(1000);
	expect(first.counts).toEqual([1, 2, 1]);
});

test("a burst sends its first count at once, then one per 250 ms until changes stop", async () => {
	const f = fixture();
	const overlays = Array.from({ length: 100 }, () => f.join());
	expect(overlays.flatMap((o) => o.counts)).toEqual([1]);
	await f.adjust(249);
	expect(overlays.flatMap((o) => o.counts)).toEqual([1]);
	await f.adjust(1);
	expect(overlays[0].counts).toEqual([1, 100]);
	expect(overlays.flatMap((o) => o.counts)).toHaveLength(101);
	overlays[99].leave();
	expect(overlays[0].counts).toEqual([1, 100]);
	await f.adjust(250);
	expect(overlays[0].counts).toEqual([1, 100, 99]);
	await f.adjust(250);
	overlays[98].leave();
	expect(overlays[0].counts).toEqual([1, 100, 99, 98]);
});

test("an arrival right after a departure sent at once is still announced", async () => {
	const f = fixture();
	const staying = f.join();
	const leaving = f.join();
	await f.adjust(500);
	leaving.leave();
	const newcomer = f.join();
	await f.adjust(250);
	expect(staying.counts).toEqual([1, 2, 1, 2]);
	expect(notices(staying.counts)).toEqual([1, 1]);
	expect(notices(newcomer.counts)).toEqual([]);
});

for (const order of ["departure first", "arrival first"] as const) {
	test(`an arrival and a departure inside one window do not cancel out: ${order}`, async () => {
		const f = fixture();
		const staying = f.join();
		const leaving = f.join();
		await f.adjust(500);
		f.join();
		expect(staying.counts).toEqual([1, 2, 3]);

		if (order === "departure first") leaving.leave();
		const newcomer = f.join();
		if (order === "arrival first") leaving.leave();
		expect(staying.counts).toEqual([1, 2, 3]);
		await f.adjust(250);

		expect(staying.counts).toEqual([1, 2, 3, 4, 3]);
		expect(notices(staying.counts)).toEqual([1, 1, 1]);
		expect(notices(newcomer.counts)).toEqual([]);
	});
}

test("a replacement socket of the same install gets its count without announcing anyone", async () => {
	const f = fixture();
	const other = f.join("install-other");
	const stale = f.join("install-same");
	const replacement = f.join("install-same");
	stale.leave();
	await f.adjust(250);
	expect(other.counts).toEqual([1, 2]);
	expect(replacement.counts).toEqual([2]);
});

test("a guild that empties loses its pending count and starts afresh", async () => {
	const f = fixture();
	const first = f.join();
	const second = f.join();
	first.leave();
	second.leave();
	await f.adjust(100);
	const returning = f.join();
	expect(returning.counts).toEqual([1]);
	const later = f.join();
	// The window belongs to the new room: the old one would have ended at 250 ms.
	await f.adjust(249);
	expect(later.counts).toEqual([]);
	await f.adjust(1);
	expect(later.counts).toEqual([2]);
	expect(second.counts).toEqual([]);
});

test("one failing socket does not keep the count from the others or stop later counts", async () => {
	const f = fixture();
	const broken = f.join();
	const ref = store.getClient(broken.id)?.ws_ref;
	if (!ref) throw new Error("Missing socket");
	ref.send = () => {
		throw new Error("Socket send failed");
	};
	const healthy = f.join();
	await f.adjust(250);
	expect(healthy.counts).toEqual([2]);
	f.join();
	await f.adjust(250);
	expect(healthy.counts).toEqual([2, 3]);
});

test("disposing the runtime cancels a pending count", async () => {
	const f = fixture();
	const first = f.join();
	f.join();
	await f.runtime.dispose();
	expect(first.counts).toEqual([1]);
});
