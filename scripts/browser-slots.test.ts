import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import acquireMachineSlots from "../test/browser/machine-slots";

const saved = { ...process.env };
let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "memeover-slots-"));
	process.env.BROWSER_SLOTS_DIR = dir;
	process.env.BROWSER_SLOTS = "2";
	delete process.env.CI;
});

afterEach(() => {
	for (const key of ["BROWSER_SLOTS_DIR", "BROWSER_SLOTS", "CI"]) {
		if (saved[key] === undefined) delete process.env[key];
		else process.env[key] = saved[key];
	}
	rmSync(dir, { recursive: true, force: true });
});

test("a run waits for the live run ahead of it, then releases its own slot", async () => {
	const other = Bun.spawn(["sleep", "30"]);
	writeFileSync(join(dir, `1-${other.pid}-2`), "");
	let acquired = false;
	const pending = acquireMachineSlots({ workers: 1 }).then((release) => {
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
	writeFileSync(join(dir, `1-${process.pid}-1`), "");
	const release = await acquireMachineSlots({ workers: 1 });
	expect(readdirSync(dir)).toHaveLength(2);
	release?.();
});

test("a run wider than the machine budget is refused, except on CI", async () => {
	await expect(acquireMachineSlots({ workers: 5 })).rejects.toThrow("5 browser workers requested");
	process.env.CI = "true";
	expect(await acquireMachineSlots({ workers: 5 })).toBeUndefined();
	expect(readdirSync(dir)).toEqual([]);
});
