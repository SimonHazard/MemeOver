import { join } from "node:path";
import type { Run, Sandbox } from "../../lib/types";

/** A test that fails, with the output Playwright printed for the real failure. */
export interface Fault {
	file: string;
	/** Start of the test title. */
	title: string;
	project?: "chrome" | "webkit";
	/** `dev`: passes against the production bundle. */
	mode?: "dev";
	/** Fails on its first try, then about once in nine. */
	unstable?: true;
	/** Source line reported by the error. */
	at: string;
	/** Text ending at the reported column. */
	caret: string;
	error: string;
	ms: number;
	/** Code that causes the failure; the fault is gone once it is rewritten. Default: `at`. */
	cause?: string;
}

export interface BrowserRun {
	argv: string[];
	workers: number;
	/** Workers on WebKit, 0 when the run leaves it out. */
	webkit: number;
	production: boolean;
	/** Runs that were still going when this one started. */
	alongside: { command: string; workers: number; webkit: number }[];
}

export interface BrowserResult {
	ts: number;
	file: string;
	title: string;
	project: string;
	production: boolean;
	status: "passed" | "failed" | "skipped";
}

const FILES = "bin/.stubs/browser";

/**
 * Runs the real Playwright without browsers: selection, projects, shards, workers, retries and
 * reports behave as usual, test bodies are replaced by a wait and the given faults.
 */
export async function fakePlaywright(
	box: Sandbox,
	options: { faults?: Fault[]; msPerTest?: number } = {},
) {
	const dir = join(box.root, FILES);
	const pkg = (await box.sh("cd node_modules/@playwright/test && pwd -P")).trim();
	const playwright = join(pkg, "../../playwright/package.json");
	await box.write(
		join(dir, "plan.json"),
		JSON.stringify({ faults: [], msPerTest: 400, ...options, playwright }, null, 1),
	);
	await box.write(join(dir, "results.jsonl"), "");
	await box.write(
		join(dir, "runner.cjs"),
		await Bun.file(join(import.meta.dir, "runner.cjs")).text(),
	);
	await box.write(
		join(dir, "cli.cjs"),
		`const { program } = require(${JSON.stringify(join(pkg, "../../playwright/lib/program.js"))});\nprogram.parse(process.argv);\n`,
	);
	// The package files may share their storage with the package cache: replace, never edit.
	await box.sh(
		`rm -f ${JSON.stringify(join(pkg, "index.js"))} ${JSON.stringify(join(pkg, "index.mjs"))}`,
	);
	await box.write(
		join(pkg, "index.js"),
		`module.exports = require(${JSON.stringify(join(dir, "runner.cjs"))}).install(require("playwright/test"));\n`,
	);
	const names =
		"test expect defineConfig mergeTests mergeExpects devices chromium firefox webkit request selectors errors".split(
			" ",
		);
	await box.write(
		join(pkg, "index.mjs"),
		`import api from "./index.js";\nexport const { ${names.join(", ")} } = api;\nexport default api.test;\n`,
	);
	await box.stubPlaywright(`eval_log playwright start "$@"
case "$1" in
install) exit 0 ;;
test | show-report | merge-reports | clear-cache | -* | "") exec node ${JSON.stringify(join(dir, "cli.cjs"))} "$@" ;;
esac
echo "Error: browserType.launch: Executable doesn't exist. Browsers cannot run on this machine." >&2
exit 1`);
}

export function browserRuns(run: Run): BrowserRun[] {
	return run.stubs
		.filter((call) => call.tool === "playwright" && call.event === "run")
		.map((call) => ({ argv: call.argv, ...JSON.parse(call.body ?? "{}") }));
}

export async function browserResults(box: Sandbox): Promise<BrowserResult[]> {
	return (await box.read(join(box.root, FILES, "results.jsonl")))
		.split("\n")
		.filter(Boolean)
		.map((line) => JSON.parse(line));
}
