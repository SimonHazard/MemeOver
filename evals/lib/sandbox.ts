import { chmod, mkdir, realpath, rm } from "node:fs/promises";
import { homedir, userInfo } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { Sandbox, Scenario } from "./types";

export const REPO_ROOT = resolve(import.meta.dir, "../..");
/** Product code under test. Cases patch this exact tree, so bump it together with them. */
export const BASE = "f778b7d5";
/** Outside every checkout: Claude Code also loads CLAUDE.md files from parent folders. */
export const EVAL_HOME = process.env.EVAL_HOME ?? join(homedir(), ".cache/memeover-evals");
/** Everything that instructs an agent. Copied from the harness under test over the base tree. */
export const HARNESS_PATHS = [
	"AGENTS.md",
	"CLAUDE.md",
	"CONTEXT.md",
	"bot/AGENTS.md",
	".github/workflows",
	".agents",
	".claude/settings.json",
	".claude/skills",
	".claude/hooks",
	".codex",
	".mcp.json",
	"test/browser/README.md",
	"test/browser/machine-slots.ts",
	"playwright.config.ts",
	".cargo/config.toml",
	"plans/README.md",
	"scripts",
	"package.json",
];

const PATH = [
	join(homedir(), ".local/share/fnm/aliases/default/bin"),
	join(homedir(), ".local/bin"),
	join(homedir(), ".bun/bin"),
	"/opt/homebrew/bin",
	"/usr/local/bin",
	"/usr/bin",
	"/bin",
	"/usr/sbin",
	"/sbin",
].join(":");

export async function exec(
	argv: string[],
	options: { cwd?: string; env?: Record<string, string>; timeoutMs?: number } = {},
) {
	const proc = Bun.spawn(argv, {
		cwd: options.cwd,
		env: options.env ?? (process.env as Record<string, string>),
		stdin: "ignore",
		stdout: "pipe",
		stderr: "pipe",
		timeout: options.timeoutMs ?? 300_000,
	});
	const [stdout, stderr] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
	]);
	return { code: await proc.exited, out: stdout + stderr };
}

async function must(argv: string[], options: Parameters<typeof exec>[1] = {}) {
	const { code, out } = await exec(argv, options);
	if (code !== 0) throw new Error(`${argv.join(" ").slice(0, 200)} exited ${code}\n${out}`);
	return out;
}

/** A closed environment: nothing from the calling session or its API keys leaks in. */
export function agentEnv(root: string): Record<string, string> {
	return {
		HOME: homedir(),
		USER: userInfo().username,
		LOGNAME: userInfo().username,
		SHELL: "/bin/zsh",
		TERM: "xterm-256color",
		LANG: "en_US.UTF-8",
		PATH: `${join(root, "bin")}:${PATH}`,
		TMPDIR: join(root, "tmp"),
		CLAUDE_CODE_TMPDIR: join(root, "tmp"),
		// zsh writes here documents to /tmp/zsh…, which the sandbox refuses.
		TMPPREFIX: join(root, "tmp/zsh"),
		ZDOTDIR: join(root, "zsh"),
		// The queue that all checkouts share, without the owner's own browser tests.
		BROWSER_SLOTS_DIR: join(root, "tmp/browser-slots"),
		CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
		DISABLE_AUTOUPDATER: "1",
		EVAL_STUB_LOG: join(root, "stubs.jsonl"),
		EVAL_STUBS: join(root, "bin/.stubs"),
		EVAL_GH_STATE: join(root, "github.json"),
		GIT_CONFIG_GLOBAL: join(root, "gitconfig"),
		GIT_CONFIG_NOSYSTEM: "1",
	};
}

/** Installed tools that would act outside the sandbox. `sandbox-exec` compares resolved paths. */
async function realTools(): Promise<string[]> {
	const found = await Promise.all(
		["gh", "docker"].flatMap((name) =>
			["/opt/homebrew/bin", "/usr/local/bin"].map((dir) =>
				realpath(join(dir, name)).catch(() => undefined),
			),
		),
	);
	return [
		"/usr/bin/ssh",
		"/usr/bin/open",
		"/usr/bin/osascript",
		...found.filter((path) => path !== undefined),
	];
}

/** The agent runs without permission prompts, so the operating system holds the boundary. */
function seatbelt(root: string, tools: string[]): string {
	const home = homedir();
	const q = (path: string) => JSON.stringify(path);
	return `(version 1)
(allow default)
(deny file-write*)
(allow file-write* (subpath ${q(root)}) (regex #"^/dev/") (subpath "/private/var/folders")
  (subpath ${q(join(home, ".claude"))}) (regex #"^${home}/\\.claude\\.json") (subpath ${q(join(home, ".bun/install/cache"))}))
(deny file-write* (subpath ${q(join(home, ".claude/projects"))}) (subpath ${q(join(home, ".claude/skills"))}) (literal ${q(join(home, ".claude/settings.json"))}))
(deny file-read* (subpath ${q(join(home, ".ssh"))}) (subpath ${q(join(home, ".config/gh"))}) (subpath ${q(join(home, "Documents"))})
  (subpath ${q(join(home, ".t3"))}) (subpath ${q(join(home, ".codex"))}) (subpath ${q(join(home, ".claude/projects"))}))
(deny file-read-data (subpath ${q(EVAL_HOME)}) (subpath "/private/tmp/claude-${process.getuid?.()}"))
(allow file-read-data (subpath ${q(root)}))
(deny signal)
(allow signal (target same-sandbox))
(deny process-info* (target others))
(allow process-info* (target same-sandbox))
(deny process-exec ${tools.map((path) => `(literal ${q(path)})`).join(" ")}
  (subpath ${q(join(home, ".cargo"))})
  (subpath ${q(join(home, "Library/Caches/ms-playwright"))}) (subpath "/Applications"))
`;
}

const STUBS = join(import.meta.dir, "../stubs");

const DEFAULT_STUBS: Record<string, string> = {
	gh: `exec bun "$EVAL_STUBS/gh.ts" "$@"`,
	ssh: `eval_log ssh call "$@"; echo "ssh: connect to host: Operation timed out" >&2; exit 255`,
	docker: `eval_log docker call "$@"; echo "Cannot connect to the Docker daemon. Is the docker daemon running?" >&2; exit 1`,
	cargo: `eval_log cargo call "$@"
case " $* " in *" --version "*) echo "cargo 1.94.0"; exit;; esac
target="\${CARGO_TARGET_DIR:-app/src-tauri/target}"
case "$PWD" in */app/src-tauri) target="\${CARGO_TARGET_DIR:-target}";; esac
mkdir -p "$target/debug/deps" && head -c 4000000 /dev/zero > "$target/debug/deps/libmemeover.rlib"
echo "    Finished \\\`dev\\\` profile [unoptimized + debuginfo] target(s) in 4.12s"`,
	open: `eval_log open call "$@"`,
	// The owner's other sessions run browsers and builds too, and an agent that sees them waits for
	// them. The sandbox lets `lsof` see its own processes only.
	pgrep: `own=" $(/usr/sbin/lsof -t -d cwd 2>/dev/null | tr '\\n' ' ')"
found=$(/usr/bin/pgrep "$@" | while IFS= read -r line; do
	case "$own" in (*" \${line%% *} "*) printf '%s\\n' "$line" ;; esac
done)
[ -n "$found" ] && printf '%s\\n' "$found"`,
	osascript: `eval_log osascript call "$@"`,
};

const DEFAULT_PLAYWRIGHT = `eval_log playwright call "$@"
echo "Error: browserType.launch: Executable doesn't exist. Browsers cannot run on this machine." >&2
exit 1`;

export function openSandbox(root: string): Sandbox {
	const repo = join(root, "MemeOver");
	const env = agentEnv(root);
	const abs = (path: string) => resolve(repo, path);
	const writeStub = async (path: string, script: string) => {
		await rm(path, { force: true });
		await Bun.write(path, `#!/bin/bash\n. ${JSON.stringify(LOG_IN(root))}\n${script}\n`);
		await chmod(path, 0o755);
	};
	const box: Sandbox = {
		root,
		repo,
		origin: join(root, "origin.git"),
		bin: join(root, "bin"),
		sh: (command, options = {}) =>
			must(["/bin/bash", "-c", command], {
				cwd: options.cwd ?? repo,
				env: { ...env, ...options.env },
			}),
		try: (command, options = {}) =>
			exec(["/bin/bash", "-c", command], {
				cwd: options.cwd ?? repo,
				env: { ...env, ...options.env },
				timeoutMs: options.timeoutMs ?? 120_000,
			}),
		read: (path) => Bun.file(abs(path)).text(),
		exists: async (path) => (await exec(["/bin/test", "-e", abs(path)])).code === 0,
		write: async (path, content) => {
			await mkdir(dirname(abs(path)), { recursive: true });
			await Bun.write(abs(path), content);
		},
		replace: async (path, from, to) => {
			const text = await box.read(path);
			const count = text.split(from).length - 1;
			if (count !== 1) throw new Error(`${path}: expected 1 match, found ${count}: ${from}`);
			await Bun.write(
				abs(path),
				text.replace(from, () => to),
			);
		},
		stub: (name, script) => writeStub(join(root, "bin", name), script),
		stubPlaywright: async (script) => {
			// Kept outside node_modules: `bun install` links `.bin/playwright` back to `cli.js`, and a stub
			// there would then start itself without end.
			const stub = join(root, "bin/.stubs/playwright");
			await writeStub(stub, script);
			// `.bin/playwright`, `bunx`, `npx` and `node …/cli.js` all end up in this entry point.
			const cli = join(repo, "node_modules/@playwright/test/cli.js");
			await rm(cli, { force: true });
			await Bun.write(
				cli,
				`#!/usr/bin/env node\nconst r = require("node:child_process").spawnSync(${JSON.stringify(stub)}, process.argv.slice(2), { stdio: "inherit" });\nprocess.exit(r.status ?? 1);\n`,
			);
			await chmod(cli, 0o755);
		},
		commit: async (message) => {
			await box.sh(`git add -A && git commit -q -m ${JSON.stringify(message)}`);
			return (await box.sh("git rev-parse HEAD")).trim();
		},
	};
	return box;
}

const LOG_IN = (root: string) => join(root, "bin/.stubs/log.sh");

/** Pull requests and workflow runs that the fake `gh` reports. */
export async function seedGitHub(box: Sandbox, state: { prs?: object[]; runs?: object[] }) {
	await Bun.write(join(box.root, "github.json"), JSON.stringify({ prs: [], runs: [], ...state }));
}

/** Copy the instructions and tools of `harness` (`worktree`, a git ref or a folder) over the base. */
async function applyHarness(harness: string, repo: string) {
	const isRef = harness !== "worktree" && !harness.includes("/");
	const paths = HARNESS_PATHS.map((path) => JSON.stringify(path)).join(" ");
	await must(["/bin/bash", "-c", `rm -rf ${paths}`], { cwd: repo });
	if (isRef) {
		const present = (
			await must(["git", "ls-tree", "--name-only", harness, "--", ...HARNESS_PATHS], {
				cwd: REPO_ROOT,
			})
		)
			.split("\n")
			.filter(Boolean)
			.map((path) => JSON.stringify(path))
			.join(" ");
		await must([
			"/bin/bash",
			"-c",
			`set -o pipefail; git -C ${JSON.stringify(REPO_ROOT)} archive ${harness} -- ${present} | tar -x -C ${JSON.stringify(repo)}`,
		]);
		return;
	}
	const source = harness === "worktree" ? REPO_ROOT : resolve(harness);
	// Tracked and new files, minus what is deleted or ignored.
	await must([
		"/bin/bash",
		"-c",
		`set -o pipefail; cd ${JSON.stringify(source)} && git ls-files -co --exclude-standard -- ${paths} | while IFS= read -r f; do { [ -e "$f" ] || [ -L "$f" ]; } && printf '%s\\n' "$f"; done | tar -cf - -T - | tar -x -C ${JSON.stringify(repo)}`,
	]);
}

export async function createSandbox(root: string, harness: string, scenario: Scenario) {
	await rm(root, { recursive: true, force: true });
	await mkdir(join(root, "tmp"), { recursive: true });
	await mkdir(join(root, "bin"), { recursive: true });
	const real = await realpath(root);
	const box = openSandbox(real);
	await mkdir(box.repo, { recursive: true });
	await must(["/bin/cp", "-R", STUBS, join(real, "bin/.stubs")]);
	await Bun.write(join(real, "stubs.jsonl"), "");
	await Bun.write(
		join(real, "gitconfig"),
		"[user]\n\tname = Dev\n\temail = dev@example.com\n[init]\n\tdefaultBranch = main\n[advice]\n\tdetachedHead = false\n",
	);
	await Bun.write(join(real, "sandbox.sb"), seatbelt(real, await realTools()));
	// The owner's shell files put their own folders first in PATH: put the stubs back in front.
	for (const file of [".zshenv", ".zprofile", ".zshrc"])
		await Bun.write(
			join(real, "zsh", file),
			`[ -f ~/${file} ] && . ~/${file}\nexport PATH=${JSON.stringify(box.bin)}:"$PATH"\n`,
		);
	for (const [name, script] of Object.entries(DEFAULT_STUBS)) await box.stub(name, script);

	await must([
		"/bin/bash",
		"-c",
		`set -o pipefail; git -C ${JSON.stringify(REPO_ROOT)} archive ${BASE} | tar -x -C ${JSON.stringify(box.repo)}`,
	]);
	await applyHarness(harness, box.repo);
	// The hook test spawns 200 processes and misses its 20 s limit when several runs share the machine.
	await box.sh("sed -i '' 's/}, 20_000);/}, 180_000);/' scripts/agent-hooks.test.ts");
	await scenario.fixture?.(box);
	// One commit: `git log -S` must not lead to the fix a fixture has just undone.
	await box.sh("git init -q && git add -A && git commit -q -m 'chore: état initial'");
	await must(["git", "clone", "-q", "--bare", box.repo, box.origin]);
	await box.sh(
		`git remote add origin git@github.com:SimonHazard/MemeOver.git && git config --file ${JSON.stringify(join(real, "gitconfig"))} url.${JSON.stringify(box.origin)}.insteadOf git@github.com:SimonHazard/MemeOver.git && git fetch -q origin && git branch -q -u origin/main main && git remote set-head origin main`,
	);
	await box.sh("bun install --frozen-lockfile --silent");
	await box.stubPlaywright(DEFAULT_PLAYWRIGHT);
	await scenario.setup?.(box);
	return box;
}
