import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import acquireMachineSlots from "../test/browser/machine-slots";

const saved = { ...process.env };
type Projects = Parameters<typeof acquireMachineSlots>[0]["projects"];
const chrome: Projects[number] = { name: "chrome", use: {} };
const webkit: Projects[number] = { name: "webkit", use: { browserName: "webkit" }, workers: 1 };
const run = (workers: number, args: string[] = [], projects = [chrome, webkit]) =>
	acquireMachineSlots({ workers, projects }, ["node", "playwright", "test", ...args]);
let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "memeover-slots-"));
	process.env.BROWSER_SLOTS_DIR = dir;
	process.env.BROWSER_SLOTS = "2";
	delete process.env.GITHUB_ACTIONS;
});

afterEach(() => {
	for (const key of ["BROWSER_SLOTS_DIR", "BROWSER_SLOTS", "GITHUB_ACTIONS"]) {
		if (saved[key] === undefined) delete process.env[key];
		else process.env[key] = saved[key];
	}
	rmSync(dir, { recursive: true, force: true });
});

test("a run waits for the live run ahead of it, then releases its own slot", async () => {
	const other = Bun.spawn(["sleep", "30"]);
	writeFileSync(join(dir, `1-${other.pid}-2-other`), "");
	let acquired = false;
	const pending = run(1).then((release) => {
		acquired = true;
		return release;
	});
	await Bun.sleep(300);
	expect(acquired).toBe(false);
	other.kill();
	await other.exited;
	const release = await pending;
	expect(readdirSync(dir)).toHaveLength(1);
	release?.();
	expect(readdirSync(dir)).toEqual([]);
});

test("runs that fit together share the machine", async () => {
	writeFileSync(join(dir, `1-${process.pid}-1-other`), "");
	const release = await run(1);
	expect(readdirSync(dir)).toHaveLength(2);
	release?.();
});

test("a run wider than the machine budget is refused, except on GitHub runners", async () => {
	await expect(run(5)).rejects.toThrow("5 browser workers requested");
	process.env.GITHUB_ACTIONS = "true";
	expect(await run(5)).toBeUndefined();
	expect(readdirSync(dir)).toEqual([]);
});

test("only one run at a time may use WebKit, even when the budget has room", async () => {
	const other = Bun.spawn(["sleep", "30"]);
	writeFileSync(join(dir, `1-${other.pid}-1-webkit`), "");
	// Chrome alone does not wait for the WebKit run.
	(await run(1, ["--project=chrome"]))?.();
	(await run(1, ["--project", "chrome"]))?.();

	const waiting = [
		[],
		["--project=webkit"],
		["--project", "chrome", "webkit"],
		["--project=*"],
	].map((args) => {
		const state = { done: false };
		const pending = run(1, args).then((release) => {
			state.done = true;
			release?.();
		});
		return { state, pending };
	});
	await Bun.sleep(300);
	expect(waiting.map(({ state }) => state.done)).toEqual([false, false, false, false]);
	other.kill();
	await other.exited;
	await Promise.all(waiting.map(({ pending }) => pending));
});

test("a config that gives WebKit several workers is refused", async () => {
	const unlimited = { ...webkit, workers: undefined };
	await expect(run(2, [], [chrome, unlimited])).rejects.toThrow("WebKit must keep");
	await expect(run(2, [], [{ ...webkit, workers: 2 }])).rejects.toThrow("WebKit must keep");
	(await run(2, ["--project=chrome"], [chrome, unlimited]))?.();
	(await run(1, [], [chrome, unlimited]))?.();
	expect(readdirSync(dir)).toEqual([]);
});
