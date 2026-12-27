import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const hook = fileURLToPath(new URL("../.agents/hooks/session-start.sh", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "memeover-session-start-"));
const checkout = join(root, "checkout");
const envFile = join(root, "env.sh");

function run(command: string[], cwd = checkout, env: Record<string, string> = {}) {
	const result = Bun.spawnSync(command, {
		cwd,
		stdin: "ignore",
		stderr: "pipe",
		env: {
			PATH: process.env.PATH,
			HOME: root,
			GIT_CONFIG_NOSYSTEM: "1",
			GIT_AUTHOR_NAME: "Test",
			GIT_AUTHOR_EMAIL: "test@example.com",
			GIT_COMMITTER_NAME: "Test",
			GIT_COMMITTER_EMAIL: "test@example.com",
			...env,
		},
	});
	expect(result.exitCode, result.stderr.toString()).toBe(0);
	return result.stdout.toString();
}
const sh = (script: string, cwd = checkout) => run(["bash", "-ec", script], cwd);
const start = (cwd = checkout) =>
	run(["bash", hook], cwd, { CLAUDE_PROJECT_DIR: cwd, CLAUDE_ENV_FILE: envFile });
/** Give the app this version and commit it with one more line in `file`. */
const change = (version: string, file: string) =>
	`echo '{\n\t"version": "${version}"\n}' > app/package.json && echo "${version}" >> ${file} && git add -A && git commit -qm "${file} ${version}"`;

beforeAll(() => {
	sh(
		`git init -q --bare -b main origin.git && git clone -q origin.git checkout 2>/dev/null && git clone -q origin.git other 2>/dev/null`,
		root,
	);
	sh(
		`git switch -qc main 2>/dev/null || true; mkdir app bot && echo '{"version": "2.0.0"}' > bot/package.json && ${change("1.0.0", "a.txt")} && git push -qu origin main`,
	);
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

test("a current checkout gets its state and no warning", () => {
	writeFileSync(join(checkout, "draft.txt"), "draft");
	const report = start();
	expect(report).toContain("branch: main, app 1.0.0, bot 2.0.0, 1 uncommitted files.");
	expect(report).not.toContain("behind");
	expect(report).not.toContain("unmerged");
	rmSync(join(checkout, "draft.txt"));
});

test("a stale checkout is sent to origin/main, and open branches show their version", () => {
	const other = join(root, "other");
	sh(
		`git pull -q origin main && ${change("1.1.0", "b.txt")} && git push -q origin HEAD:main && git switch -qc feat/sounds && ${change("1.2.0", "c.txt")} && git push -q origin feat/sounds`,
		other,
	);
	const report = start();
	expect(report).toContain("behind origin/main (missing commits: 1)");
	expect(report).toMatch(/feat\/sounds \(.*, app 1\.2\.0/);
});

test("the next plan number counts drafts, other branches and removed plans", () => {
	expect(start()).not.toContain("plan number");
	sh(
		`mkdir plans && echo x > plans/007-old.md && git add -A && git commit -qm old && git rm -q plans/007-old.md && git commit -qm shipped`,
		join(root, "other"),
	);
	sh(`git push -q origin HEAD:feat/plans`, join(root, "other"));
	expect(start()).toContain("Next plan number unused on any branch: 008.");
	sh(`mkdir plans && echo "Le prochain numéro libre est 012." > plans/README.md`);
	expect(start()).toContain("any branch: 012.");
	sh(`echo x > plans/012-draft.md`);
	expect(start()).toContain("any branch: 013.");
	sh(`rm -r plans`);
});

test("a squash-merged branch is not a base for new work", () => {
	sh(`git switch -qc feat/done && ${change("1.3.0", "d.txt")}`);
	expect(start()).not.toContain("already merged");
	sh(
		`git fetch -q && git switch -q --detach origin/main && git merge -q --squash -X theirs feat/done && git commit -qm squashed && git push -q origin HEAD:main && git switch -q feat/done`,
	);
	expect(start()).toContain("Branch feat/done is already merged");
});

test("zsh accepts the bash that agents write and still reports failures", () => {
	start();
	expect(readFileSync(envFile, "utf8")).toContain("setopt no_nomatch no_equals");
	const zsh = Bun.which("zsh");
	if (!zsh) return;
	const script = `. ${envFile}; echo ===; echo --include=*.none; echo {a,b}; false | cat; echo "exit \${pipestatus[1]}"`;
	expect(run([zsh, "-fc", script])).toBe("===\n--include=*.none\na b\nexit 1\n");
});

test("a folder without git or origin never breaks the session", () => {
	expect(start(root)).toBe("");
});
