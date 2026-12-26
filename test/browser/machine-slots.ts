import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { cpus, homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { FullConfig } from "@playwright/test";

/** Shared by every checkout, whatever TMPDIR the calling agent uses. */
const queueDir = () =>
	process.env.BROWSER_SLOTS_DIR ?? join(homedir(), ".cache", "memeover", "browser-slots");

function isAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === "EPERM";
	}
}

/** Workers of the live runs queued ahead of `ticket`. Tickets of dead runs are dropped. */
function workersAhead(ticket: string): number {
	let workers = 0;
	for (const name of readdirSync(queueDir()).sort()) {
		if (name >= ticket) break;
		const [, pid, count] = name.split("-").map(Number);
		if (isAlive(pid)) workers += count;
		else rmSync(join(queueDir(), name), { force: true });
	}
	return workers;
}

/**
 * Global setup: local runs of all checkouts share BROWSER_SLOTS workers (40% of the cores by
 * default) and wait their turn. On a 10-core Mac, five parallel workers crashed WindowServer, which
 * closed the macOS session: headless WebKit still renders through it. Four ran without incident.
 * CI machines run one suite each and skip this.
 */
export default async function acquireMachineSlots(
	config: Pick<FullConfig, "workers">,
): Promise<(() => void) | undefined> {
	if (process.env.CI) return;
	const slots = Number(process.env.BROWSER_SLOTS ?? Math.max(1, Math.floor(cpus().length * 0.4)));
	if (config.workers > slots) {
		throw new Error(
			`${config.workers} browser workers requested, ${slots} allowed on this machine. Narrow the run to the affected specs and let CI cover the full suite.`,
		);
	}
	mkdirSync(queueDir(), { recursive: true });
	const ticket = `${Date.now()}-${process.pid}-${config.workers}`;
	const path = join(queueDir(), ticket);
	writeFileSync(path, "");
	const release = () => rmSync(path, { force: true });
	process.once("exit", release);
	// Playwright cleans up on SIGINT only: a run cut by an agent's timeout left Vite running.
	process.once("SIGTERM", () => process.kill(process.pid, "SIGINT"));
	// Let a run that took an earlier timestamp finish writing its ticket.
	await sleep(50);
	let announced = false;
	while (workersAhead(ticket) + config.workers > slots) {
		if (!announced) console.log("Waiting for browser tests running in another checkout…");
		announced = true;
		await sleep(1000);
	}
	return release;
}
