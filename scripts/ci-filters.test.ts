import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, normalize } from "node:path";

const root = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

/** Entries of one named filter in a workflow's paths-filter block. */
function filterEntries(workflow: string, name: string): string[] {
	const lines = read(workflow).split("\n");
	const start = lines.findIndex((line) => line.trim() === `${name}:`);
	if (start < 0) throw new Error(`Missing ${workflow} filter ${name}`);
	const entries: string[] = [];
	for (const line of lines.slice(start + 1)) {
		const entry = line.trim().match(/^- '(.+)'$/);
		if (!entry) break;
		entries.push(entry[1]);
	}
	return entries;
}

test("the rust filter watches every file its tests embed", () => {
	const rustDir = "app/src-tauri/src";
	const embedded = readdirSync(join(root, rustDir), { recursive: true, encoding: "utf8" })
		.filter((file) => file.endsWith(".rs"))
		.flatMap((file) =>
			[...read(join(rustDir, file)).matchAll(/include_str!\("([^"]+)"\)/g)].map((match) =>
				normalize(join(rustDir, dirname(file), match[1])),
			),
		)
		.filter((path) => !path.startsWith("app/src-tauri/"));
	expect(embedded.length).toBeGreaterThan(0);
	const watched = filterEntries(".github/workflows/ci.yml", "rust");
	for (const path of embedded) expect(watched).toContain(path);
});

test("the app job builds the frontend whenever the rust job uses a placeholder", () => {
	const app = filterEntries(".github/workflows/ci.yml", "app");
	const covered = (path: string) =>
		app.some((entry) =>
			entry.endsWith("/**") ? path.startsWith(entry.slice(0, -2)) : entry === path,
		);
	const rust = filterEntries(".github/workflows/ci.yml", "rust");
	expect(rust.length).toBeGreaterThan(0);
	for (const path of rust)
		expect({ path, covered: covered(path) }).toEqual({ path, covered: true });
});

test("the site rebuilds when the files it imports from outside site/ change", () => {
	const ciSite = filterEntries(".github/workflows/ci.yml", "site");
	const deployPath = ".github/workflows/site-deploy.yml";
	const deploy = read(deployPath);
	const deploySite = filterEntries(deployPath, "site");
	for (const path of ["CHANGELOG.md", "app/package.json"]) {
		expect(ciSite).toContain(path);
		expect(deploy.split(`- "${path}"`).length - 1).toBe(2);
		expect(deploySite).toContain(path);
	}
});

test("a bot-only push publishes its image even though app and rust are skipped", () => {
	const job = read(".github/workflows/ci.yml").split("\n  bot-image:\n")[1];
	const condition = job.match(/^ {4}if: (.+)$/m)?.[1] ?? "";
	// GitHub adds an implicit success() over every ancestor unless a status function is present.
	expect(condition).toContain("!cancelled()");
	expect(condition).toContain("needs.status.result == 'success'");
});

test("an older run looks for newer commits in the paths that trigger its job", () => {
	for (const [workflow, filter, extra] of [
		// Version bumps also change a package.json of the filter, so the lockfile is safe here.
		[".github/workflows/ci.yml", "docker", ["bun.lock"]],
		// A bot version bump changes the lockfile alone, which does not deploy the site.
		[".github/workflows/site-deploy.yml", "site", []],
	] as const) {
		const call = read(workflow).match(/superseded\.sh ([^)]+)\)/)?.[1] ?? "";
		const checked = call.split(/[\s\\]+/).filter(Boolean);
		const watched = filterEntries(workflow, filter).map((path) => path.replace(/\/\*\*$/, ""));
		expect(checked.sort(), workflow).toEqual([...watched, ...extra].sort());
	}
});

test("only a newer change to the same paths supersedes a run", () => {
	const dir = mkdtempSync(join(tmpdir(), "superseded-"));
	const git = (cwd: string, ...args: string[]) =>
		execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd });
	const commit = (file: string, content: string) => {
		mkdirSync(join(dir, "origin", dirname(file)), { recursive: true });
		writeFileSync(join(dir, "origin", file), content);
		git(join(dir, "origin"), "add", ".");
		git(join(dir, "origin"), "commit", "-qm", file);
	};
	const superseded = () =>
		execFileSync("bash", [join(root, ".github/scripts/superseded.sh"), "bot", "package.json"], {
			cwd: join(dir, "run"),
			encoding: "utf8",
		}).trim();
	try {
		mkdirSync(join(dir, "origin"));
		git(join(dir, "origin"), "init", "-q", "-b", "main");
		commit("bot/index.ts", "1");
		git(dir, "clone", "-q", "--depth=1", `file://${join(dir, "origin")}`, "run");
		expect(superseded()).toBe("false");
		commit("site/index.astro", "1");
		expect(superseded()).toBe("false");
		commit("bot/index.ts", "2");
		expect(superseded()).toBe("true");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("main site runs queue only for production, so a run that skips it cancels nothing", () => {
	const [top, production = ""] = read(".github/workflows/site-deploy.yml").split(
		"\n  production:\n",
	);
	expect(top.split("\njobs:\n")[0]).toContain("|| github.run_id }}");
	expect(production.split("\n  preview:\n")[0]).toContain("group: site-production");
});

test("the preview comment names the pushed commit", () => {
	expect(read(".github/workflows/site-deploy.yml")).toContain("pull_request.head.sha.slice(0, 7)");
});

test("workflows with a Rust cache build into the folder it saves", () => {
	for (const name of readdirSync(join(root, ".github/workflows"))) {
		if (!name.endsWith(".yml")) continue;
		const workflow = read(`.github/workflows/${name}`);
		if (!workflow.includes("swatinem/rust-cache@")) continue;
		expect(workflow, name).toContain('workspaces: "./app/src-tauri -> target"');
		expect(workflow, name).toMatch(
			/CARGO_BUILD_BUILD_DIR: \$\{\{ github\.workspace \}\}\/app\/src-tauri\/target$/m,
		);
	}
});
