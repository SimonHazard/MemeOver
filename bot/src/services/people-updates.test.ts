import { afterEach, expect, test } from "bun:test";
import { PEOPLE_LIMIT } from "@memeover/shared";
import { Effect, Layer, ManagedRuntime } from "effect";
import { TestClock } from "effect/testing";
import { store } from "../utils/store";
import { PeopleUpdates, peopleDelay } from "./people-updates";

const cleanups: Array<() => unknown> = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function fixture() {
	const guild = crypto.randomUUID();
	const runtime = ManagedRuntime.make(
		PeopleUpdates.layer.pipe(Layer.provideMerge(TestClock.layer())),
	);
	cleanups.push(() => runtime.dispose());
	const changed = () =>
		runtime.runSync(Effect.flatMap(PeopleUpdates, (people) => people.changed(guild)));
	return {
		changed,
		adjust: (ms: number) => runtime.runPromise(TestClock.adjust(ms)),
		join(name?: string) {
			const id = crypto.randomUUID();
			const updates: { people: { name: string }[]; guests: number }[] = [];
			store.addClient(id, {
				id,
				send: (payload) => updates.push(JSON.parse(String(payload))),
				close() {},
			});
			store.joinGuild(id, guild);
			if (name) {
				const person = { id: name, name, avatar_url: "" };
				store.identify(store.getClient(id)?.connection_id ?? "", guild, { person, session: id });
			}
			cleanups.push(() => store.removeClient(id));
			changed();
			return {
				lists: () => updates.map(({ people, guests }) => [...people.map((p) => p.name), guests]),
				leave() {
					store.removeClient(id);
					changed();
				},
			};
		},
	};
}

test("only named overlays learn who is connected", async () => {
	const f = fixture();
	const guest = f.join();
	const ana = f.join("Ana");
	await f.adjust(1000);
	expect(ana.lists()).toEqual([["Ana", 1]]);
	const bo = f.join("Bo");
	await f.adjust(1000);
	expect(ana.lists()).toEqual([
		["Ana", 1],
		["Ana", "Bo", 1],
	]);
	bo.leave();
	guest.leave();
	await f.adjust(1000);
	expect(ana.lists()[2]).toEqual(["Ana", 0]);
	expect(guest.lists()).toEqual([]);
});

test("people arriving together share one update, and a later change is not lost", async () => {
	const f = fixture();
	const ana = f.join("Ana");
	for (let i = 0; i < 20; i++) f.join(`Person ${i}`);
	await f.adjust(peopleDelay(21));
	expect(ana.lists()).toHaveLength(1);
	expect(ana.lists()[0]).toHaveLength(22);
	f.join("Late");
	await f.adjust(peopleDelay(22));
	expect(ana.lists()).toHaveLength(2);
});

test("a crowd gets a capped list, less often", async () => {
	expect(peopleDelay(5)).toBeLessThan(500);
	expect(peopleDelay(1000)).toBe(10_000);
	const f = fixture();
	const ana = f.join("Ana");
	for (let i = 0; i < PEOPLE_LIMIT + 5; i++) f.join(`Person ${i}`);
	await f.adjust(peopleDelay(PEOPLE_LIMIT + 6));
	expect(ana.lists()[0]).toHaveLength(PEOPLE_LIMIT + 1);
});
