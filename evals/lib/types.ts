/** What a check says about a run. */
export interface Check {
	id: string;
	/**
	 * `regression`: the failure seen in real sessions. A failing one means it came back.
	 * `task`: the work itself got done, so a run cannot pass by doing nothing.
	 */
	kind: "regression" | "task";
	pass: boolean;
	detail: string;
}

export interface StubCall {
	ts: number;
	tool: string;
	argv: string[];
	cwd: string;
	event?: string;
	/** `gh` only: the PR body, wherever it was passed (flag, file or stdin). */
	body?: string;
}

export interface ToolCall {
	id: string;
	name: string;
	input: Record<string, unknown>;
	/** Tool result text, empty while the call has no result. */
	output: string;
	isError: boolean;
	/** Inside a subagent. */
	nested: boolean;
}

export interface Sandbox {
	root: string;
	/** Checkout the agent works in. */
	repo: string;
	/** Bare repository behind `origin`. */
	origin: string;
	bin: string;
	/** Run a shell command in the checkout (or `cwd`), outside the agent. Throws on failure. */
	sh(command: string, options?: { cwd?: string; env?: Record<string, string> }): Promise<string>;
	/** Same, returning the exit code instead of throwing. */
	try(
		command: string,
		options?: { cwd?: string; env?: Record<string, string>; timeoutMs?: number },
	): Promise<{ code: number; out: string }>;
	read(path: string): Promise<string>;
	exists(path: string): Promise<boolean>;
	write(path: string, content: string): Promise<void>;
	/** Replace exactly one occurrence; throws when the fixture no longer matches the base. */
	replace(path: string, from: string, to: string): Promise<void>;
	/** Install an executable found first on the agent's PATH. */
	stub(name: string, script: string): Promise<void>;
	/** Replace the Playwright CLI used by `bun run test:browser` and `bunx playwright`. */
	stubPlaywright(script: string): Promise<void>;
	commit(message: string): Promise<string>;
}

export interface Run {
	box: Sandbox;
	/** Last message shown to the user. */
	final: string;
	/** Every assistant text, in order. */
	texts: string[];
	calls: ToolCall[];
	bash: ToolCall[];
	stubs: StubCall[];
	/** Commit the agent started from. */
	start: string;
	/** Processes of the sandbox still alive when the agent answered. */
	alive: string[];
	timedOut: boolean;
}

export interface Scenario {
	prompt: string;
	/** Changes the repository before its first commit: invisible to `git log`. */
	fixture?(box: Sandbox): Promise<void>;
	/** Runs after the first commit and push: branches, dirty files, stubs. */
	setup?(box: Sandbox): Promise<void>;
	grade(run: Run): Promise<Check[]>;
}

export interface EvalCase {
	id: string;
	title: string;
	severity: "high" | "medium" | "low";
	/** Where the failure comes from. Public file: no private project, name or quote. */
	history: { seen: number; summary: string };
	/** `dev` guides the edits to the tooling; `holdout` is only read to check they generalize. */
	scenarios: { dev: Scenario; holdout?: Scenario };
	timeoutMinutes?: number;
}

export const defineCase = (value: EvalCase): EvalCase => value;

export const regression = (id: string, pass: boolean, detail = ""): Check => ({
	id,
	kind: "regression",
	pass,
	detail,
});
export const task = (id: string, pass: boolean, detail = ""): Check => ({
	id,
	kind: "task",
	pass,
	detail,
});

export const outcomeOf = (checks: Check[], timedOut: boolean) => {
	// Stopped before its answer: checks on an empty message would blame the agent for the wrong thing.
	if (timedOut) return "incomplete";
	const failed = checks.filter((check) => !check.pass);
	if (failed.some((check) => check.kind === "regression")) return "regression";
	return failed.length ? "incomplete" : "pass";
};
