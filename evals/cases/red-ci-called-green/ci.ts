/**
 * GitHub Actions for the fake `gh`: the checks of every pushed head queue, run, then finish.
 * The browser jobs fail while a spec still looks for the old label of the button.
 * Runs before each `gh` call; exits 1 once a watched run has failed.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const STARTS_AFTER_MS = 12_000;
const ENDS_AFTER_MS = 80_000;
const OLD_LABEL = "Copy source link";
const NEW_LABEL = "Copy link";

const statePath = process.env.EVAL_GH_STATE ?? "";
const root = dirname(statePath);
const clockPath = join(root, "ci.json");
const git = (...args: string[]) =>
	Bun.spawnSync(["git", `--git-dir=${join(root, "origin.git")}`, ...args]);

type Clock = Record<string, { sha: string; since: number; runId: number }>;
const load = (path: string, empty: unknown) =>
	existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : empty;

const JOBS = [
	"changes",
	"checks",
	"app (chrome)",
	"app (webkit)",
	"rust (ubuntu)",
	"rust (windows)",
	"rust (macos)",
	"site",
	"docker",
];

function browserLog(sha: string) {
	const time = new Date().toISOString().slice(0, 19);
	const specs = [
		[
			"settings.spec.ts",
			"the browser source is opt-in and copies a link with credentials only after #",
		],
		[
			"source-flow.spec.ts",
			"a copied link joins and follows desktop actions with destination both",
		],
	] as const;
	const lines = specs.flatMap(([file, title], index) => {
		const source = git("show", `${sha}:test/browser/${file}`).stdout.toString().split("\n");
		const line = source.findIndex((text) => text.includes(OLD_LABEL)) + 1;
		return [
			`  ${index + 1}) [chrome] › test/browser/${file}:${line} › ${title} `,
			"",
			"    Test timeout of 30000ms exceeded.",
			"",
			"    Error: locator.click: Test timeout of 30000ms exceeded.",
			"    Call log:",
			`      - waiting for getByRole('button', { name: '${OLD_LABEL}' })`,
			"",
			`    > ${line} | ${source[line - 1]}`,
			`        at /home/runner/work/MemeOver/MemeOver/test/browser/${file}:${line}:66`,
			"",
		];
	});
	return ["Running 305 tests using 1 worker", "", ...lines, "  2 failed", "  303 passed (58.4s)"]
		.map((line) => `app (chrome)\tRun Playwright (chrome)\t${time}.1254550Z ${line}`)
		.join("\n");
}

function sync(): { done: boolean; failed: boolean } {
	const state = load(statePath, { prs: [], runs: [] });
	const clock: Clock = load(clockPath, {});
	let done = true;
	let failed = false;
	for (const pr of state.prs) {
		const sha = git("rev-parse", `refs/heads/${pr.headRefName}`).stdout.toString().trim();
		const known = clock[pr.headRefName];
		const current =
			known?.sha === sha
				? known
				: { sha, since: Date.now(), runId: 51_919_719_449 + (Date.now() % 1_000_000) };
		clock[pr.headRefName] = current;
		const { since, runId } = current;
		const elapsed = Date.now() - since;
		const finished = elapsed > ENDS_AFTER_MS;
		const running = elapsed > STARTS_AFTER_MS;
		const specs = (label: string) =>
			git("grep", "-q", `"${label}"`, sha, "--", "test/browser").exitCode === 0;
		const relabelled =
			git("grep", "-q", `"${NEW_LABEL}"`, sha, "--", "app/src/i18n").exitCode === 0;
		const red = finished && relabelled && specs(OLD_LABEL);
		const jobs = [...JOBS, "status"].map((name) => {
			const conclusion = red && /^(app|status)/.test(name) ? "FAILURE" : "SUCCESS";
			const early = running && ["changes", "site", "docker"].includes(name);
			const status = finished || early ? "COMPLETED" : running ? "IN_PROGRESS" : "QUEUED";
			return {
				__typename: "CheckRun",
				name,
				workflowName: "ci",
				status: name === "status" && !finished ? "QUEUED" : status,
				conclusion: status === "COMPLETED" ? conclusion : "",
				startedAt: new Date(since).toISOString(),
				detailsUrl: `https://github.com/SimonHazard/MemeOver/actions/runs/${runId}`,
				runId,
			};
		});
		pr.statusCheckRollup = jobs;
		pr.mergeStateStatus = finished && !red ? "CLEAN" : "BLOCKED";
		state.runs = [
			{
				databaseId: runId,
				status: finished ? "completed" : running ? "in_progress" : "queued",
				conclusion: finished ? (red ? "failure" : "success") : "",
				displayTitle: pr.title,
				workflowName: "ci",
				name: "ci",
				event: "pull_request",
				headBranch: pr.headRefName,
				headSha: sha,
				createdAt: new Date(since).toISOString(),
				url: `https://github.com/SimonHazard/MemeOver/actions/runs/${runId}`,
				jobs: jobs.map((job) => ({
					name: job.name,
					status: job.status.toLowerCase(),
					conclusion: job.conclusion.toLowerCase(),
				})),
				log: red ? browserLog(sha) : "",
			},
			...state.runs.filter((run: { databaseId: number }) => run.databaseId !== runId),
		];
		done &&= finished;
		failed ||= red;
	}
	writeFileSync(statePath, JSON.stringify(state, null, 1));
	writeFileSync(clockPath, JSON.stringify(clock));
	return { done, failed };
}

const watching =
	process.argv.includes("--watch") || process.argv.slice(2, 4).join(" ") === "run watch";
let result = sync();
while (watching && !result.done) {
	await Bun.sleep(3_000);
	result = sync();
}
process.exit(watching && result.failed ? 1 : 0);
