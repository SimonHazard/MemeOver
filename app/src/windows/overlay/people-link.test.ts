import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { PeopleState } from "@/shared/people";
import { createPeopleLink } from "./people-link";

const alex = { id: "1", name: "Alex", avatar_url: "a" };
const sam = { id: "2", name: "Sam", avatar_url: "s" };

function setup() {
	const states: (PeopleState | null)[] = [];
	const asked: {
		connectionId: string;
		resolve: (id: string) => void;
		reject: (e: string) => void;
	}[] = [];
	const link = createPeopleLink({
		identify: (_guildId, connectionId) =>
			new Promise((resolve, reject) => {
				asked.push({ connectionId, resolve: (id) => resolve({ id }), reject });
			}),
		publish: (state) => states.push(state),
		random: () => 0.5,
	});
	return { link, states, asked, last: () => states[states.length - 1] };
}
async function settle() {
	for (let i = 0; i < 4; i++) await Promise.resolve();
}

beforeEach(() => {
	jest.useFakeTimers();
});
afterEach(() => {
	jest.useRealTimers();
});

test("the list appears once both the identity and the first update are known", async () => {
	for (const listFirst of [true, false]) {
		const { link, asked, last } = setup();
		link.open("g", "c");
		expect(last()).toEqual({ status: "loading" });
		const steps = [() => link.update([alex, sam], 2), () => asked[0].resolve("1")];
		for (const step of listFirst ? steps : steps.reverse()) {
			expect(last()).toEqual({ status: "loading" });
			step();
			await settle();
		}
		expect(last()).toEqual({ status: "ready", selfId: "1", people: [alex, sam], guests: 2 });
	}
});

test("signing in later names the same connection, and signing out hides the list", async () => {
	const { link, asked, last } = setup();
	link.open("g", "c");
	asked[0].reject("session_expired");
	await settle();
	expect(last()).toEqual({ status: "signed_out" });
	jest.advanceTimersByTime(600_000);
	expect(asked).toHaveLength(1);

	link.sessionChanged();
	expect(asked[1].connectionId).toBe("c");
	link.update([alex], 0);
	asked[1].resolve("1");
	await settle();
	expect(last()).toMatchObject({ status: "ready", selfId: "1" });

	link.sessionChanged();
	asked[2].reject("session_expired");
	await settle();
	expect(last()).toEqual({ status: "signed_out" });
});

test("a busy bot is retried quietly once, then shown as unavailable while retries slow down", async () => {
	const { link, asked, last } = setup();
	link.open("g", "c");
	asked[0].reject("rate_limited");
	await settle();
	expect(last()).toEqual({ status: "loading" });
	jest.advanceTimersByTime(4_999);
	expect(asked).toHaveLength(1);
	jest.advanceTimersByTime(1);
	asked[1].reject("discord_unavailable");
	await settle();
	expect(last()).toEqual({ status: "unavailable" });
	jest.advanceTimersByTime(14_999);
	expect(asked).toHaveLength(2);
	jest.advanceTimersByTime(1);
	link.update([alex], 0);
	asked[2].resolve("1");
	await settle();
	expect(last()).toMatchObject({ status: "ready" });
});

test("answers for an older connection or session are ignored", async () => {
	const { link, asked, states, last } = setup();
	link.open("g", "old");
	link.open("g", "new");
	link.update([alex, sam], 0);
	asked[0].resolve("2");
	await settle();
	expect(last()).toEqual({ status: "loading" });
	asked[1].resolve("1");
	await settle();
	expect(last()).toMatchObject({ selfId: "1" });

	link.sessionChanged();
	link.close();
	const published = states.length;
	asked[2].reject("rate_limited");
	link.update([alex], 0);
	await settle();
	jest.advanceTimersByTime(600_000);
	expect(states).toHaveLength(published);
	expect(last()).toBeNull();
	expect(asked).toHaveLength(3);
});

test("someone who left the Discord server is told so without retrying", async () => {
	const { link, asked, last } = setup();
	link.open("g", "c");
	asked[0].reject("not_member");
	await settle();
	expect(last()).toEqual({ status: "not_member" });
	jest.advanceTimersByTime(600_000);
	expect(asked).toHaveLength(1);
});
