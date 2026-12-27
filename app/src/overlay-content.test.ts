import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { createBlankReporter } from "./overlay-content";

beforeEach(() => {
	jest.useFakeTimers();
});
afterEach(() => {
	jest.useRealTimers();
});

const settle = async () => {
	for (let i = 0; i < 5; i++) await Promise.resolve();
};

function overlay({ content = false, setBlank = async () => {} } = {}) {
	const page = { content };
	const calls: boolean[] = [];
	const update = createBlankReporter(
		() => page.content,
		(blank) => {
			calls.push(blank);
			return setBlank();
		},
	);
	return {
		calls,
		/** What the page has to draw, without telling the reporter. */
		page,
		set(value: boolean) {
			page.content = value;
			update();
		},
	};
}

test("a page starts shown, whatever the one before a reload left", () => {
	expect(overlay().calls).toEqual([false]);
	expect(overlay({ content: true }).calls).toEqual([false]);
});

test("the overlay goes blank after a second without anything to draw", () => {
	const { calls } = overlay();
	jest.advanceTimersByTime(999);
	expect(calls).toEqual([false]);
	jest.advanceTimersByTime(1);
	expect(calls).toEqual([false, true]);
});

test("content is reported at once, without any timer", () => {
	const { calls, set } = overlay();
	jest.advanceTimersByTime(1_000);
	set(true);
	expect(calls).toEqual([false, true, false]);
	jest.advanceTimersByTime(600_000);
	expect(calls).toEqual([false, true, false]);
});

test("memes that follow each other within a second never blank the overlay", () => {
	const { calls, set } = overlay({ content: true });
	for (let i = 0; i < 5; i++) {
		set(false);
		jest.advanceTimersByTime(900);
		set(true);
		jest.advanceTimersByTime(5_000);
	}
	expect(calls).toEqual([false]);
});

test("an empty page repeats it, for the native side to know that it is still there", () => {
	const { calls } = overlay();
	jest.advanceTimersByTime(1_000 + 3 * 30_000);
	expect(calls).toEqual([false, true, true, true, true]);
});

test("a change that went unnoticed is found at the next repeat", () => {
	const { calls, page } = overlay();
	jest.advanceTimersByTime(1_000);
	page.content = true;
	jest.advanceTimersByTime(30_000);
	expect(calls).toEqual([false, true, false]);
	jest.advanceTimersByTime(600_000);
	expect(calls).toEqual([false, true, false]);
});

test("content that comes while the overlay goes blank has the last word", async () => {
	const pending: (() => void)[] = [];
	const { calls, set } = overlay({
		setBlank: () => new Promise<void>((resolve) => pending.push(resolve)),
	});
	jest.advanceTimersByTime(1_000);
	set(true);
	expect(calls).toEqual([false, true, false]);
	// The native side may have handled the two last calls in the other order.
	for (const answer of pending.splice(0)) answer();
	await settle();
	expect(calls).toEqual([false, true, false, false]);
});

test("a refused call neither throws nor stops the next ones", async () => {
	const { calls, set } = overlay({ setBlank: () => Promise.reject(new Error("no window")) });
	jest.advanceTimersByTime(1_000);
	await settle();
	set(true);
	set(false);
	jest.advanceTimersByTime(1_000);
	await settle();
	expect(calls).toEqual([false, true, false, true]);
});
