import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { words } from "./cases/plain-answer/reader";
import { savedRun } from "./lib/agent";
import { EVAL_HOME, openSandbox } from "./lib/sandbox";
import { shellTraps } from "./lib/shell-traps";
import type { Result } from "./run";

/** Usage: bun evals/report.ts <run> [<run>…] [--json] */
const names = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
if (!names.length) {
	console.log(`Runs: ${(await readdir(join(EVAL_HOME, "runs"))).join(", ")}`);
	process.exit(0);
}
const load = async (name: string): Promise<Result[]> =>
	(await Bun.file(join(EVAL_HOME, "runs", name, "results.jsonl")).text())
		.split("\n")
		.filter(Boolean)
		.map((line) => JSON.parse(line) as Result)
		.filter((result) => result.outcome !== "error");

const runs = await Promise.all(names.map(async (name) => ({ name, results: await load(name) })));
const rate = (results: Result[]) => {
	const passed = results.filter((result) => result.outcome === "pass").length;
	return {
		passed,
		total: results.length,
		text: results.length ? `${passed}/${results.length}` : "-",
	};
};
if (process.argv.includes("--json")) {
	const summary = runs.map(({ name, results }) => {
		const rows: Record<string, { outcomes: string[]; failed: string[] }> = {};
		for (const result of results) {
			const key = `${result.case} ${result.split}`;
			rows[key] ??= { outcomes: [], failed: [] };
			const row = rows[key];
			row.outcomes.push(result.outcome);
			for (const check of result.checks)
				if (!check.pass && !row.failed.includes(check.id)) row.failed.push(check.id);
		}
		return { name, rows };
	});
	console.log(JSON.stringify(summary, null, 1));
	process.exit(0);
}
const width = Math.max(10, ...names.map((name) => name.length)) + 3;
const row = (label: string, cells: string[]) =>
	label.padEnd(30) + cells.map((cell) => cell.padStart(width)).join("");
const of = (results: Result[], split: string, id: string) =>
	results.filter((result) => result.split === split && result.case === id);
for (const split of ["dev", "holdout"] as const) {
	const ids = [
		...new Set(
			runs.flatMap((run) => run.results.filter((r) => r.split === split).map((r) => r.case)),
		),
	].sort();
	if (!ids.length) continue;
	console.log(`\n${row(split, names)}`);
	for (const id of ids) {
		const cells = runs.map((run) => rate(of(run.results, split, id)).text);
		console.log(row(id, cells));
	}
	// Only the cases every run has, or a run that skipped the hard ones would look better. Mean of
	// case rates, so a case with more trials does not weigh more.
	const shared = ids.filter((id) => runs.every((run) => of(run.results, split, id).length));
	const means = runs.map((run) => {
		const total = shared.reduce((sum, id) => {
			const { passed, total } = rate(of(run.results, split, id));
			return sum + passed / total;
		}, 0);
		return shared.length ? `${Math.round((100 * total) / shared.length)}%` : "-";
	});
	console.log(row(`score (${shared.length} shared cases)`, means));
	// A reply too long to read is the most frequent complaint, so every shared case counts here.
	const lengths = runs.map((run) => {
		const counts = run.results
			.filter((r) => r.split === split && shared.includes(r.case))
			.map((r) => words(r.final))
			.sort((a, b) => a - b);
		return String(counts[Math.floor(counts.length / 2)] ?? "-");
	});
	console.log(row("words in a reply (median)", lengths));
	const traps = await Promise.all(
		runs.map(async (run) => {
			const sessions = await Promise.all(
				run.results
					.filter((r) => r.split === split)
					.map((r) => savedRun(openSandbox(r.dir), r).catch(() => undefined)),
			);
			const bash = sessions.flatMap((session) => session?.bash ?? []);
			return bash.length ? ((100 * shellTraps(bash).length) / bash.length).toFixed(1) : "-";
		}),
	);
	console.log(row("zsh errors per 100 commands", traps));
}
