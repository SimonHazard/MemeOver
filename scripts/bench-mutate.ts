// Compares two versions of the unit tests on the same mutated source.
// usage: bun mutate.ts <repoDir> <beforeTestsDir> <afterTestsDir> <shard> <shards> <out.json>
import { Glob, spawnSync } from "bun";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
const [repo, before, after, shardArg, shardsArg, out] = process.argv.slice(2);
const shard = Number(shardArg), shards = Number(shardsArg);
const roots = ["app/src", "bot/src", "shared/src", "packages/ui/src", "site/src"];
const isTest = (f: string) => /\.test\.tsx?$/.test(f);
const list = (dir: string) => roots.flatMap((r) => existsSync(join(dir, r)) ? [...new Glob("**/*.{ts,tsx}").scanSync(join(dir, r))].map((f) => join(r, f)) : []);
const run = (dir: string, files: string[], extra: string[] = []) =>
	spawnSync(["bun", "test", "--bail", "--timeout", "8000", ...extra, ...files.map((f) => `./${f}`)], { cwd: dir, stdout: "pipe", stderr: "pipe", timeout: 40_000, env: { ...process.env, CI: "" } });
/** source file -> line -> test files reaching it */
function coverage(dir: string) {
	const map = new Map<string, Map<number, Set<string>>>();
	for (const test of list(dir).filter(isTest)) {
		const cov = join(dir, ".cov");
		rmSync(cov, { recursive: true, force: true });
		const r = run(dir, [test], ["--coverage", "--coverage-reporter=lcov", `--coverage-dir=${cov}`]);
		if (r.exitCode !== 0) console.log("RED", dir, test, r.stderr.toString().slice(-600));
		if (!existsSync(join(cov, "lcov.info"))) continue;
		let sf = "";
		for (const l of readFileSync(join(cov, "lcov.info"), "utf8").split("\n")) {
			if (l.startsWith("SF:")) sf = l.slice(3).replace(`${dir}/`, "");
			const m = l.match(/^DA:(\d+),(\d+)/);
			if (!m || m[2] === "0" || isTest(sf)) continue;
			if (!map.has(sf)) map.set(sf, new Map());
			const lines = map.get(sf)!;
			if (!lines.has(+m[1])) lines.set(+m[1], new Set());
			lines.get(+m[1])!.add(test);
		}
	}
	return map;
}
type M = { file: string; line: number; from: string; to: string; text: string };
const RULES: [RegExp, (m: string) => string][] = [
	[/===/g, () => "!=="], [/!==/g, () => "==="], [/&&/g, () => "||"], [/\|\|/g, () => "&&"],
	[/ >= /g, () => " > "], [/ <= /g, () => " < "], [/ > (?=[\w(])/g, () => " <= "], [/ < (?=[\w(])/g, () => " >= "],
	[/\btrue\b/g, () => "false"], [/\bfalse\b/g, () => "true"], [/ \+ /g, () => " - "], [/ - /g, () => " + "],
	[/ \?\? /g, () => " && "], [/(?<![\w.#"'-])\d+(?![\w."'%-])/g, (m) => String(Number(m) + 1)],
	[/if \(/g, () => "if (!!0 && "], [/if \(/g, () => "if (!0 || "],
	[/"[A-Za-z][\w .:/-]*"/g, () => '"mutated"'], [/\breturn (?!;)[^;]+;/g, () => "return undefined as never;"],
	[/^\s*(await |void )?[\w.?]+\([^;{]*\);$/g, () => ";"], [/\.(trim|sort|toLowerCase|reverse)\(\)/g, () => ""],
];
function mutants(dir: string, cov: Map<string, Map<number, Set<string>>>) {
	const res: M[] = [];
	for (const [file, lines] of cov) {
		if (!roots.some((r) => file.startsWith(r)) || !existsSync(join(dir, file)) || /locales|routeTree/.test(file)) continue;
		readFileSync(join(dir, file), "utf8").split("\n").forEach((text, i) => {
			if (!lines.has(i + 1) || /^\s*(import|export type|type |interface |\/\/|\*|\/\*)/.test(text) || text.includes("className")) return;
			for (const [re, to] of RULES)
				for (const m of text.matchAll(re)) {
					const mutated = text.slice(0, m.index) + to(m[0]) + text.slice(m.index + m[0].length);
					if (mutated !== text) res.push({ file, line: i + 1, from: text.trim(), to: mutated.trim(), text: mutated });
				}
		});
	}
	return res;
}
const work = join(repo, "..", `mut-${shard}`);
const dirs = { before: `${work}-before`, after: `${work}-after` };
for (const [k, tests] of [["before", before], ["after", after]] as const) {
	rmSync(dirs[k], { recursive: true, force: true });
	spawnSync(["cp", "-a", repo, dirs[k]]);
	for (const f of list(dirs[k]).filter(isTest)) rmSync(join(dirs[k], f));
	for (const f of list(tests).filter(isTest)) { mkdirSync(dirname(join(dirs[k], f)), { recursive: true }); cpSync(join(tests, f), join(dirs[k], f)); }
}
const covB = coverage(dirs.before), covA = coverage(dirs.after);
const all = mutants(dirs.before, covB).filter((_, i) => i % shards === shard);
console.log("mutants in shard", all.length);
let killed = 0; const lost: (M & { by: string[] })[] = [];
// mocked suites replace modules for the whole process, so each gets its own run
function kills(dir: string, m: M, tests: string[]) {
	const src = join(dir, m.file), orig = readFileSync(src, "utf8"), L = orig.split("\n");
	L[m.line - 1] = m.text; writeFileSync(src, L.join("\n"));
	try {
		const plain = tests.filter((t) => !t.includes(".mocked.")), groups = [plain, ...tests.filter((t) => t.includes(".mocked.")).map((t) => [t])].filter((g) => g.length);
		return groups.find((g) => run(dir, g).exitCode !== 0);
	} finally { writeFileSync(src, orig); }
}
const deadline = Date.now() + Number(process.env.MINUTES ?? 40) * 60_000; let done = 0;
for (const m of all) {
	if (Date.now() > deadline) break;
	done++;
	const by = kills(dirs.before, m, [...covB.get(m.file)!.get(m.line)!]);
	if (!by) continue;
	killed++;
	const still = [...(covA.get(m.file)?.get(m.line) ?? [])];
	if (!still.length || !kills(dirs.after, m, still)) lost.push({ ...m, by });
}
writeFileSync(out, JSON.stringify({ total: all.length, done, killed, lost }, null, 1));
console.log(JSON.stringify({ total: all.length, done, killed, lost: lost.length }));
