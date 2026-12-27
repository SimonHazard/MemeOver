import { appendFile, mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { runAgent, systemPromptFile, type Usage } from "./lib/agent";
import { createSandbox, EVAL_HOME } from "./lib/sandbox";
import { type Check, type EvalCase, outcomeOf } from "./lib/types";

const { values: args, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		harness: { type: "string", default: "worktree" },
		name: { type: "string" },
		trials: { type: "string", short: "n", default: "1" },
		concurrency: { type: "string", short: "c", default: "6" },
		split: { type: "string", default: "dev" },
		model: { type: "string", default: "claude-opus-5-6" },
		effort: { type: "string", default: "xhigh" },
		settings: { type: "string" },
		"setup-only": { type: "boolean", default: false },
		list: { type: "boolean", default: false },
	},
});

export interface Result {
	case: string;
	split: "dev" | "holdout";
	trial: number;
	harness: string;
	model: string;
	effort: string;
	/** `error`: the run proves nothing (quota, crash, broken fixture) and is left out of scores. */
	outcome: "pass" | "regression" | "incomplete" | "error";
	checks: Check[];
	usage: Usage;
	final: string;
	/** Commit the agent started from and processes it left, kept for `regrade.ts`. */
	start: string;
	alive: string[];
	timedOut: boolean;
	dir: string;
}

const files = (await readdir(join(import.meta.dir, "cases")))
	.filter((file) => file.endsWith(".ts"))
	.sort();
const cases: EvalCase[] = [];
for (const file of files) cases.push((await import(join(import.meta.dir, "cases", file))).default);
if (args.list) {
	for (const c of cases)
		console.log(
			`${c.id.padEnd(28)} ${c.severity.padEnd(7)} seen ${String(c.history.seen).padStart(3)}  ${c.title}`,
		);
	process.exit(0);
}
const selected = positionals.length
	? cases.filter((c) => positionals.some((p) => c.id === p || c.id.startsWith(p)))
	: cases;
if (!selected.length) throw new Error(`No case matches ${positionals.join(", ")}`);

const name = args.name ?? args.harness.replaceAll("/", "_");
const runDir = join(EVAL_HOME, "runs", name);
await mkdir(runDir, { recursive: true });
const promptFile = Bun.file(systemPromptFile());
const systemPrompt =
	args.harness === "worktree" && (await promptFile.exists())
		? (await promptFile.text()).trim()
		: "";

const splits = (["dev", "holdout"] as const).filter(
	(split) => args.split === "all" || args.split === split,
);
const jobs = selected.flatMap((c) =>
	splits.flatMap((split) => {
		const scenario = c.scenarios[split];
		if (!scenario) return [];
		return Array.from({ length: Number(args.trials) }, (_, trial) => ({
			c,
			scenario,
			split,
			trial,
		}));
	}),
);
// Spread each case over the run, so a quota stop leaves every case with some trials.
jobs.sort((a, b) => a.trial - b.trial);

let quotaReached = false;
async function runJob({ c, scenario, split, trial }: (typeof jobs)[number]): Promise<Result> {
	const stamp = Date.now().toString(36);
	const dir = join(runDir, `${c.id}-${split}-${stamp}${trial}`);
	const base = {
		case: c.id,
		split,
		trial,
		harness: name,
		model: args.model,
		effort: args.effort,
		dir,
	};
	const empty = {
		checks: [],
		usage: { costUsd: 0, turns: 0, durationMs: 0 },
		final: "",
		start: "",
		alive: [],
		timedOut: false,
	};
	try {
		const box = await createSandbox(dir, args.harness, scenario);
		if (args["setup-only"]) return { ...base, ...empty, outcome: "pass" };
		const { run, usage } = await runAgent(box, scenario.prompt, {
			model: args.model,
			effort: args.effort,
			systemPrompt,
			settings: args.settings,
			timeoutMs: (c.timeoutMinutes ?? 12) * 60_000,
		});
		if (usage.error && !run.timedOut) {
			quotaReached ||= /limit|quota/i.test(usage.error);
			return { ...base, ...empty, usage, outcome: "error", final: usage.error };
		}
		await box.sh(`git add -AN . && git diff ${run.start} > ../diff.patch`);
		const checks = await scenario.grade(run);
		const { final, start, alive, timedOut } = run;
		const outcome = outcomeOf(checks, timedOut);
		return { ...base, outcome, checks, usage, final, start, alive, timedOut };
	} catch (error) {
		return {
			...base,
			...empty,
			outcome: "error",
			final: String(error instanceof Error ? error.stack : error).slice(0, 1500),
		};
	}
}

const results: Result[] = [];
const queue = [...jobs];
await Promise.all(
	Array.from({ length: Math.min(Number(args.concurrency), jobs.length) }, async () => {
		for (let job = queue.shift(); job && !quotaReached; job = queue.shift()) {
			const result = await runJob(job);
			results.push(result);
			if (!args["setup-only"])
				await appendFile(join(runDir, "results.jsonl"), `${JSON.stringify(result)}\n`);
			const mark = { pass: "✓", regression: "✗", incomplete: "○", error: "!" }[result.outcome];
			console.log(
				`${mark} ${result.case} ${result.split} #${result.trial} ${Math.round(result.usage.durationMs / 1000)}s $${result.usage.costUsd.toFixed(2)}${result.usage.fiveHour === undefined ? "" : ` 5h:${Math.round(result.usage.fiveHour * 100)}%`}`,
			);
			for (const check of result.checks.filter((check) => !check.pass))
				console.log(`    ${check.kind} ${check.id}: ${check.detail.slice(0, 240)}`);
			if (result.outcome === "error") console.log(`    ${result.final.slice(0, 600)}`);
			// node_modules is 400 MB per run; the rest is the evidence.
			if (!args["setup-only"])
				await rm(join(result.dir, "MemeOver/node_modules"), { recursive: true, force: true });
		}
	}),
);
const scored = results.filter((r) => r.outcome !== "error");
console.log(
	`\n${scored.filter((r) => r.outcome === "pass").length}/${scored.length} passed, ${results.length - scored.length} errors, $${results.reduce((sum, r) => sum + r.usage.costUsd, 0).toFixed(2)} → ${runDir}`,
);
if (quotaReached) console.log("Stopped: subscription limit reached.");
