import { join } from "node:path";
import { savedRun } from "./lib/agent";
import { EVAL_HOME, openSandbox } from "./lib/sandbox";
import { type EvalCase, outcomeOf } from "./lib/types";
import type { Result } from "./run";

// `bun evals/regrade.ts <run> [case…]`: grade the saved sandboxes of a run again after a change to
// a grader. No agent runs, so it costs nothing but the judge's questions.
const [name, ...ids] = process.argv.slice(2);
if (!name) throw new Error("Usage: bun evals/regrade.ts <run> [case…]");
const file = join(EVAL_HOME, "runs", name, "results.jsonl");
const results = (await Bun.file(file).text())
	.trim()
	.split("\n")
	.map((line) => JSON.parse(line) as Result);

for (const result of results) {
	if (result.outcome === "error" || (ids.length && !ids.includes(result.case))) continue;
	const { default: current }: { default: EvalCase } = await import(`./cases/${result.case}.ts`);
	const scenario = current.scenarios[result.split];
	if (!scenario) continue;
	const before = result.outcome;
	result.checks = await scenario.grade(await savedRun(openSandbox(result.dir), result));
	result.outcome = outcomeOf(result.checks, result.timedOut);
	console.log(
		`${result.case} ${result.split} #${result.trial}: ${before === result.outcome ? before : `${before} → ${result.outcome}`}`,
	);
	for (const check of result.checks.filter((check) => !check.pass))
		console.log(`    ${check.kind} ${check.id}: ${check.detail.slice(0, 240)}`);
}
await Bun.write(file, `${results.map((result) => JSON.stringify(result)).join("\n")}\n`);
