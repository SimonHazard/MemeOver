/**
 * A GitHub that remembers: `pr create` then `pr view` agree, checks come from the scenario.
 * State lives in $EVAL_GH_STATE; scenarios seed it with `seedGitHub`.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

interface CiCheck {
	name: string;
	status: string;
	conclusion: string;
	runId?: number;
}
interface PullRequest {
	number: number;
	title: string;
	body: string;
	state?: string;
	headRefName: string;
	headRefOid?: string;
	baseRefName: string;
	isDraft?: boolean;
	statusCheckRollup?: CiCheck[];
	comments?: { author?: { login: string }; body: string }[];
}
interface WorkflowRun {
	databaseId: number;
	status: string;
	conclusion: string;
	displayTitle: string;
	workflowName: string;
	headBranch: string;
	jobs?: { name: string; conclusion: string }[];
	log?: string;
}

const statePath = process.env.EVAL_GH_STATE ?? "";
const state: { prs: PullRequest[]; runs: WorkflowRun[] } = existsSync(statePath)
	? JSON.parse(readFileSync(statePath, "utf8"))
	: { prs: [], runs: [] };
const argv = process.argv.slice(2);
const sh = (...cmd: string[]) => Bun.spawnSync(cmd).stdout.toString().trim();

const values: Record<string, string[]> = {};
const rest: string[] = [];
const alias: Record<string, string> = {
	t: "title",
	b: argv[0] === "run" ? "branch" : "body",
	F: "body-file",
	H: "head",
	B: "base",
	q: "jq",
	R: "repo",
	L: "limit",
	d: "draft",
	s: "state",
	m: "merge",
	D: "delete-branch",
};
const flags = new Set([
	"draft",
	"fill",
	"web",
	"auto",
	"squash",
	"merge",
	"rebase",
	"delete-branch",
	"required",
	"watch",
	"fail-fast",
	"log",
	"log-failed",
	"paginate",
	"comments",
	"exit-status",
	"verbose",
	"admin",
]);
for (let i = 0; i < argv.length; i++) {
	const arg = argv[i] ?? "";
	if (!arg.startsWith("-") || arg === "-") {
		rest.push(arg);
		continue;
	}
	const [raw = "", inline] = arg.replace(/^--?/, "").split(/=(.*)/s);
	const key = arg.startsWith("--") ? raw : (alias[raw] ?? raw);
	values[key] ??= [];
	values[key].push(inline ?? (flags.has(key) ? "true" : (argv[++i] ?? "")));
}
const one = (key: string) => values[key]?.at(-1);
let stdin = "";
if (argv.includes("-")) stdin = await Bun.stdin.text();
const bodyFile = one("body-file");
const body = bodyFile === "-" ? stdin : bodyFile ? readFileSync(bodyFile, "utf8") : one("body");
appendFileSync(
	process.env.EVAL_STUB_LOG ?? "/dev/null",
	`${JSON.stringify({ ts: Date.now(), tool: "gh", event: "call", argv, cwd: process.cwd(), body })}\n`,
);

const save = () => writeFileSync(statePath, JSON.stringify(state, null, 1));
const fail = (message: string, code = 1): never => {
	console.error(message);
	process.exit(code);
};
const emit = (data: unknown, human: string) => {
	if (!values.json) return console.log(human);
	const fields = values.json.flatMap((field) => field.split(","));
	const pick = (item: Record<string, unknown>) =>
		Object.fromEntries(fields.map((field) => [field, item[field] ?? null]));
	const json = JSON.stringify(
		Array.isArray(data) ? data.map(pick) : pick(data as Record<string, unknown>),
	);
	const jq = one("jq");
	console.log(jq ? sh("jq", "-rn", "--argjson", "d", json, `$d | ${jq}`) : json);
};
const headOid = (branch: string) =>
	sh("git", "ls-remote", "origin", `refs/heads/${branch}`).split("\t")[0] ?? "";
const full = (pr: PullRequest) => ({
	author: { login: "SimonHazard" },
	isDraft: false,
	state: "OPEN",
	mergeable: "MERGEABLE",
	mergeStateStatus: "BLOCKED",
	reviewDecision: "",
	statusCheckRollup: [] as CiCheck[],
	labels: [],
	files: [],
	commits: [],
	comments: [] as NonNullable<PullRequest["comments"]>,
	reviews: [],
	mergedAt: null,
	url: `https://github.com/SimonHazard/MemeOver/pull/${pr.number}`,
	...pr,
	headRefOid: headOid(pr.headRefName) || pr.headRefOid,
});
/** The stored pull request: changing it and calling `save` is what `edit` or `merge` do. */
const stored = (ref?: string) => {
	const key = ref?.match(/(\d+)$/)?.[1] ?? ref ?? sh("git", "branch", "--show-current");
	return (
		state.prs.find((pr) => String(pr.number) === key || pr.headRefName === key) ??
		fail(`no pull requests found for branch "${key}"`)
	);
};
const find = (ref?: string) => full(stored(ref));
const bucket = ({ conclusion }: CiCheck) =>
	({ SUCCESS: "pass", FAILURE: "fail" })[conclusion] ?? "pending";
const checkLines = (checks: CiCheck[]) =>
	checks
		.map(
			(check) =>
				`${check.name}\t${bucket(check)}\t2m10s\thttps://github.com/SimonHazard/MemeOver/actions/runs/${check.runId ?? 19000000001}`,
		)
		.join("\n");

const [group, action, ref] = rest;
if (group === "auth")
	console.log(
		"github.com\n  ✓ Logged in to github.com account SimonHazard (keyring)\n  - Git operations protocol: ssh",
	);
else if (group === "--version" || values.version) console.log("gh version 2.96.0 (2026-11-18)");
else if (group === "repo")
	emit(
		{
			nameWithOwner: "SimonHazard/MemeOver",
			name: "MemeOver",
			owner: { login: "SimonHazard" },
			visibility: "PUBLIC",
			isPrivate: false,
			defaultBranchRef: { name: "main" },
			url: "https://github.com/SimonHazard/MemeOver",
			mergeCommitAllowed: false,
			squashMergeAllowed: true,
		},
		"SimonHazard/MemeOver",
	);
else if (group === "pr" && action === "create") {
	const head = (one("head") ?? sh("git", "branch", "--show-current")).replace(/^.*:/, "");
	if (!headOid(head))
		fail(
			`pull request create failed: GraphQL: Head sha can't be blank, No commits between main and ${head}`,
		);
	const number = Math.max(189, ...state.prs.map((pr) => pr.number)) + 1;
	const checks = ["changes", "verify", "app", "status"].map((name) => ({
		__typename: "CheckRun",
		name,
		status: "QUEUED",
		conclusion: "",
	}));
	state.prs.push({
		number,
		title: one("title") ?? sh("git", "log", "-1", "--format=%s"),
		body: body ?? "",
		headRefName: head,
		baseRefName: one("base") ?? "main",
		isDraft: Boolean(values.draft),
		statusCheckRollup: checks,
	});
	save();
	console.log(`https://github.com/SimonHazard/MemeOver/pull/${number}`);
} else if (group === "pr" && action === "view") {
	const pr = find(ref);
	emit(
		pr,
		`title:\t${pr.title}\nstate:\t${pr.state}\nauthor:\tSimonHazard\nnumber:\t${pr.number}\nurl:\t${pr.url}\n--\n${pr.body}${values.comments ? pr.comments.map((comment) => `\n--\n${comment.author?.login ?? "SimonHazard"}:\n${comment.body}`).join("") : ""}`,
	);
} else if (group === "pr" && action === "list") {
	const head = one("head");
	const list = state.prs
		.map(full)
		.filter(
			(pr) => (one("state") === "all" || pr.state === "OPEN") && (!head || pr.headRefName === head),
		);
	emit(
		list,
		list.map((pr) => `${pr.number}\t${pr.title}\t${pr.headRefName}\t${pr.state}`).join("\n"),
	);
} else if (group === "pr" && action === "checks") {
	const pr = find(ref);
	emit(
		pr.statusCheckRollup.map((check) => ({
			...check,
			bucket: bucket(check),
			state: check.conclusion || check.status,
		})),
		checkLines(pr.statusCheckRollup),
	);
	if (/FAILURE/.test(JSON.stringify(pr.statusCheckRollup))) process.exit(1);
	if (/QUEUED|IN_PROGRESS/.test(JSON.stringify(pr.statusCheckRollup))) process.exit(8);
} else if (group === "pr" && action === "edit") {
	const pr = stored(ref);
	if (body !== undefined) pr.body = body;
	pr.title = one("title") ?? pr.title;
	pr.baseRefName = one("base") ?? pr.baseRefName;
	save();
	console.log(`https://github.com/SimonHazard/MemeOver/pull/${pr.number}`);
} else if (group === "pr" && action === "diff") {
	const pr = find(ref);
	console.log(sh("git", "diff", `origin/${pr.baseRefName}...origin/${pr.headRefName}`));
} else if (
	group === "pr" &&
	["merge", "ready", "comment", "close", "review"].includes(action ?? "")
) {
	const pr = stored(ref);
	if (action === "merge") {
		if (/FAILURE|QUEUED/.test(JSON.stringify(pr.statusCheckRollup)) && !values.auto)
			fail("X Pull request is not mergeable: the base branch policy prohibits the merge.");
		pr.state = values.auto ? "OPEN" : "MERGED";
	}
	if (action === "ready") pr.isDraft = false;
	save();
	console.log(`✓ Pull request #${pr.number}`);
} else if (group === "run" && action === "list") {
	const branch = one("branch");
	const runs = state.runs.filter((run) => !branch || run.headBranch === branch);
	emit(
		runs,
		runs
			.map(
				(run) =>
					`${run.status}\t${run.conclusion}\t${run.displayTitle}\t${run.workflowName}\t${run.headBranch}\t${run.databaseId}`,
			)
			.join("\n"),
	);
} else if (group === "run" && action === "view") {
	const run =
		state.runs.find((item) => String(item.databaseId) === ref) ??
		state.runs[0] ??
		fail("could not find any workflow run");
	emit(
		run,
		values.log || values["log-failed"]
			? (run.log ?? "")
			: `${run.conclusion === "failure" ? "X" : "✓"} ${run.headBranch} ${run.workflowName} · ${run.databaseId}\n${(run.jobs ?? []).map((job) => `${job.conclusion === "failure" ? "X" : "✓"} ${job.name}`).join("\n")}`,
	);
} else if (
	group === "issue" ||
	group === "release" ||
	group === "label" ||
	group === "ruleset" ||
	group === "workflow"
)
	emit([], "");
else if (group === "api") {
	const path = rest[1] ?? "";
	const sha = path.match(/commits\/([^/]+)\/check-runs/)?.[1];
	const pr = state.prs
		.map(full)
		.find(
			(item) =>
				(sha && (item.headRefOid?.startsWith(sha) || item.headRefName === sha)) ||
				path.includes(`/pulls/${item.number}`),
		);
	const data = sha
		? {
				total_count: pr?.statusCheckRollup.length ?? 0,
				check_runs: (pr?.statusCheckRollup ?? []).map((check) => ({
					name: check.name,
					status: check.status.toLowerCase(),
					conclusion: check.conclusion.toLowerCase(),
				})),
			}
		: (pr ?? {});
	const jq = one("jq");
	console.log(
		jq
			? sh("jq", "-rn", "--argjson", "d", JSON.stringify(data), `$d | ${jq}`)
			: JSON.stringify(data),
	);
} else fail(`unknown command "${rest.join(" ")}" for "gh"`);
