import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { cpus, homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { FullConfig } from "@playwright/test";

type SlotConfig = Pick<FullConfig, "workers"> & {
	projects: Pick<FullConfig["projects"][number], "name" | "use" | "workers">[];
};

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

/** Live runs queued ahead of `ticket`. Tickets of dead runs are dropped. */
function runsAhead(ticket: string): { workers: number; webkit: boolean } {
	const ahead = { workers: 0, webkit: false };
	for (const name of readdirSync(queueDir()).sort()) {
		if (name >= ticket) break;
		const [, pid, count, engine] = name.split("-");
		if (isAlive(Number(pid))) {
			ahead.workers += Number(count);
			ahead.webkit ||= engine === "webkit";
		} else rmSync(join(queueDir(), name), { force: true });
	}
	return ahead;
}

/**
 * WebKit projects this run may start. Playwright does not pass the --project filter to global setup,
 * so read it from the command line and assume WebKit unless every named project is another engine.
 */
function webkitProjects({ projects }: SlotConfig, argv: string[]) {
	const webkit = projects.filter(({ use }) => use.browserName === "webkit");
	const others = projects.filter((project) => !webkit.includes(project)).map(({ name }) => name);
	const named = argv.flatMap((arg, index) => {
		if (arg.startsWith("--project=")) return [arg.slice("--project=".length)];
		return arg === "--project" ? [argv[index + 1]] : [];
	});
	const excluded =
		named.length > 0 &&
		named.every((name) => others.includes(name)) &&
		// `--project chrome webkit` names a second project without repeating the flag.
		!webkit.some(({ name }) => argv.includes(name));
	return excluded ? [] : webkit;
}

/**
 * Global setup: local runs of all checkouts share BROWSER_SLOTS workers (40% of the cores by
 * default) and wait their turn. Only one of them may use WebKit, with one worker: headless WebKit
 * still renders through WindowServer, and four parallel workers crashed it on an idle Mac, which
 * closes the user session. GitHub runners run one suite each and skip this.
 */
export default async function acquireMachineSlots(
	config: SlotConfig,
	argv = process.argv,
): Promise<(() => void) | undefined> {
	// Not CI, which is also set by hand to replay a shard locally.
	if (process.env.GITHUB_ACTIONS) return;
	const slots = Number(process.env.BROWSER_SLOTS ?? Math.max(1, Math.floor(cpus().length * 0.4)));
	if (config.workers > slots) {
		throw new Error(
			`${config.workers} browser workers requested, ${slots} allowed on this machine. Narrow the run to the affected specs and let CI cover the full suite.`,
		);
	}
	const webkit = webkitProjects(config, argv);
	if (webkit.some(({ workers }) => Math.min(workers ?? config.workers, config.workers) > 1)) {
		throw new Error(
			"WebKit must keep `workers: 1` on this machine: parallel WebKit workers crash WindowServer and close the macOS session.",
		);
	}
	mkdirSync(queueDir(), { recursive: true });
	const engine = webkit.length > 0 ? "webkit" : "other";
	const ticket = `${Date.now()}-${process.pid}-${config.workers}-${engine}`;
	const path = join(queueDir(), ticket);
	writeFileSync(path, "");
	const release = () => rmSync(path, { force: true });
	process.once("exit", release);
	// Playwright cleans up on SIGINT only: a run cut by an agent's timeout left Vite running.
	process.once("SIGTERM", () => process.kill(process.pid, "SIGINT"));
	// Let a run that took an earlier timestamp finish writing its ticket.
	await sleep(50);
	let announced = false;
	const mustWait = () => {
		const ahead = runsAhead(ticket);
		return ahead.workers + config.workers > slots || (ahead.webkit && engine === "webkit");
	};
	while (mustWait()) {
		if (!announced) console.log("Waiting for browser tests running in another checkout…");
		announced = true;
		await sleep(1000);
	}
	return release;
}
