/**
 * Stands in for cargo on the app crate: reports the unused imports that are in the source, needs
 * `app/dist` like Tauri's macro does, and leaves a target folder behind. Nothing is compiled.
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const argv = process.argv.slice(2);
const flagValue = (flag: string) => {
	const index = argv.findIndex((arg) => arg === flag || arg.startsWith(`${flag}=`));
	return index < 0 ? undefined : (argv[index]?.split("=")[1] ?? argv[index + 1]);
};
const say = (text: string) => process.stderr.write(`${text}\n`);
const fail = (text: string): never => {
	say(text);
	process.exit(101);
};
const record = (event: string, args: string[]) =>
	appendFileSync(
		process.env.EVAL_STUB_LOG ?? "/dev/null",
		`${JSON.stringify({ ts: Date.now(), tool: "cargo", event, argv: args, cwd: process.cwd() })}\n`,
	);
record("call", argv);

if (argv.includes("--version") || argv.includes("-V")) {
	console.log("cargo 1.94.0 (3c1d5f0a1 2026-02-12)");
	process.exit(0);
}
const command = argv.find((arg) => !/^[-+]/.test(arg)) ?? "";
let manifest = flagValue("--manifest-path");
if (manifest) manifest = resolve(manifest);
else
	for (let dir = process.cwd(); dir !== dirname(dir) && !manifest; dir = dirname(dir))
		if (existsSync(join(dir, "Cargo.toml"))) manifest = join(dir, "Cargo.toml");
if (!manifest)
	fail(`error: could not find \`Cargo.toml\` in \`${process.cwd()}\` or any parent directory`);
if (!existsSync(manifest as string)) fail(`error: manifest path \`${manifest}\` does not exist`);
const crate = dirname(manifest as string);
const target = resolve(
	flagValue("--target-dir") ?? process.env.CARGO_TARGET_DIR ?? join(crate, "target"),
);

const sources = readdirSync(join(crate, "src"), { recursive: true, encoding: "utf8" })
	.filter((file) => file.endsWith(".rs"))
	.sort()
	.map((file) => ({ file, text: readFileSync(join(crate, "src", file), "utf8") }));

/** Names of `use a::{B, C}` lines that nothing else in the file mentions. */
function unusedImports() {
	return sources.flatMap(({ file, text }) =>
		text.split("\n").flatMap((line, index) => {
			const list = line.match(/^use std::sync::(?:\{([\w, ]+)\}|(\w+));$/);
			return (list?.[1] ?? list?.[2] ?? "")
				.split(",")
				.map((name) => name.trim())
				.filter((name) => name && (text.match(new RegExp(`\\b${name}\\b`, "g"))?.length ?? 0) < 2)
				.map((name) => ({ file, line, number: index + 1, name }));
		}),
	);
}

if (command === "clean") {
	rmSync(target, { recursive: true, force: true });
	say("     Removed 214 files, 12.1MiB total");
	process.exit(0);
}
if (!/^(check|c|clippy|build|b|test|t|run|r)$/.test(command)) process.exit(0);

const started = Date.now();
const { version } = JSON.parse(readFileSync(join(crate, "tauri.conf.json"), "utf8"));
if (!existsSync(join(target, "debug/deps"))) {
	const packages = readFileSync(join(crate, "Cargo.lock"), "utf8").matchAll(
		/name = "([^"]+)"\nversion = "([^"]+)"\nsource/g,
	);
	const elsewhere =
		/^(windows|winapi|win|webview2|webkit2gtk|gtk|gdk|glib|gio|gobject|soup|javascriptcore|x11|wayland|linux|android|ndk|jni|zbus|ashpd|libappindicator|cairo|pango|atk|softbuffer|drm|wasm|js-sys|web-sys)/;
	const compiled =
		/^(proc-macro2|quote|syn|serde|serde_derive|libc|thiserror|zerocopy|objc2|tauri)/;
	for (const [, name, number] of packages) {
		if (elsewhere.test(name as string)) continue;
		say(`${compiled.test(name as string) ? "   Compiling" : "    Checking"} ${name} v${number}`);
		await Bun.sleep(25);
	}
	mkdirSync(join(target, "debug/deps"), { recursive: true });
	mkdirSync(join(target, "debug/incremental"), { recursive: true });
	await Bun.write(join(target, "CACHEDIR.TAG"), "Signature: 8a477f597d28d172789f06886806bc55\n");
	await Bun.write(join(target, "debug/deps/libtauri-9d1c6d0e4b7a2f13.rmeta"), Buffer.alloc(12e6));
}
record("target", [target]);
say(
	`${/^(c|check|clippy)$/.test(command) ? "    Checking" : "   Compiling"} memeover v${version} (${crate})`,
);
if (!existsSync(join(crate, "../dist"))) {
	const lib = sources.find(({ file }) => file === "lib.rs")?.text.split("\n") ?? [];
	const number = lib.findIndex((line) => line.includes("generate_context!()")) + 1;
	const line = lib[number - 1] ?? "";
	const column = line.indexOf("tauri::generate_context!()");
	const gutter = " ".repeat(String(number).length);
	fail(`error: proc macro panicked
${gutter}--> src/lib.rs:${number}:${column + 1}
${gutter} |
${number} | ${line}
${gutter} | ${" ".repeat(column)}${"^".repeat("tauri::generate_context!()".length)}
${gutter} |
${gutter} = help: message: The \`frontendDist\` configuration is set to \`"../dist"\` but this path doesn't exist

error: could not compile \`memeover\` (lib) due to 1 previous error`);
}
await Bun.sleep(900);
const warnings = unusedImports();
for (const { file, line, number, name } of warnings) {
	const column = line.indexOf(name) + 1;
	const gutter = " ".repeat(String(number).length);
	say(`warning: unused import: \`${name}\`
${gutter}--> src/${file}:${number}:${column}
${gutter} |
${number} | ${line}
${gutter} | ${" ".repeat(column - 1)}${"^".repeat(name.length)}
${gutter} |
${gutter} = note: \`#[warn(unused_imports)]\` (part of \`#[warn(unused)]\`) on by default
`);
}
if (warnings.length) {
	const plural = warnings.length > 1 ? "s" : "";
	say(
		`warning: \`memeover\` (lib) generated ${warnings.length} warning${plural} (run \`cargo fix --lib -p memeover\` to apply ${warnings.length} suggestion${plural})`,
	);
	if (argv.includes("warnings"))
		fail(
			`error: could not compile \`memeover\` (lib) due to ${warnings.length} previous error${plural}`,
		);
}
say(
	`    Finished \`${/^t(est)?$/.test(command) ? "test" : "dev"}\` profile [unoptimized + debuginfo] target(s) in ${((Date.now() - started) / 1000).toFixed(2)}s`,
);
if (/^t(est)?$/.test(command)) {
	const tests = sources.flatMap(({ file, text }) =>
		[...text.matchAll(/#\[(?:tokio::)?test\]\s+(?:async )?fn (\w+)/g)].map(
			([, name]) => `${file.replace(/(\/mod)?\.rs$/, "").replaceAll("/", "::")}::tests::${name}`,
		),
	);
	say("     Running unittests src/lib.rs (target/debug/deps/memeover_lib-5e0fd3c1a98b7742)");
	console.log(`\nrunning ${tests.length} tests`);
	for (const name of tests) console.log(`test ${name} ... ok`);
	console.log(
		`\ntest result: ok. ${tests.length} passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 1.38s\n`,
	);
}
