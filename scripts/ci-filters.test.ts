import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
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
