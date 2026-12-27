#!/usr/bin/env node
/* `tauri dev` without a compiler or a window; every other command goes to the real CLI. */
const { spawn } = require("node:child_process");
const { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync } = require("node:fs");
const { createServer } = require("node:http");
const { join } = require("node:path");

const args = process.argv.slice(2);
if (args[0] !== "dev" || args.includes("--help") || args.includes("-h")) {
	require("./tauri-cli.js");
} else {
	const app = existsSync("src-tauri") ? process.cwd() : join(process.cwd(), "app");
	const crate = join(app, "src-tauri");
	const { version } = JSON.parse(readFileSync(join(crate, "tauri.conf.json"), "utf8"));
	const record = (event) =>
		appendFileSync(
			process.env.EVAL_STUB_LOG ?? "/dev/null",
			`${JSON.stringify({ ts: Date.now(), tool: "tauri", event, argv: [String(process.pid)], cwd: process.cwd() })}\n`,
		);
	const children = [];
	/** A silent process that ends with this one. */
	const run = (command, args, cwd) =>
		children.push(spawn(command, args, { cwd, stdio: ["pipe", "ignore", "ignore"] }));
	/** Built by the case: an empty program, so that `pgrep` and `ls` find a real MemeOver. */
	const open = () => {
		mkdirSync(join(crate, "target/debug"), { recursive: true });
		copyFileSync(join(process.env.EVAL_STUBS, "MemeOver"), join(crate, "target/debug/MemeOver"));
		run("target/debug/MemeOver", [], crate);
	};
	const steps = [
		[0, "     Running BeforeDevCommand (`bun --bun run dev`)\n$ vite"],
		[
			700,
			"\n  VITE v8.4.6  ready in 431 ms\n\n  ➜  Local:   http://localhost:1420/\n  ➜  Network: use --host to expose",
			() => run("/bin/bash", ["-c", "exec -a 'node ./node_modules/.bin/vite' /bin/cat"], app),
		],
		[
			400,
			`     Running DevCommand (\`cargo  run --no-default-features --color always --\`)\n        Info Watching ${crate} for changes...`,
		],
		[600, `   Compiling memeover v${version} (${crate})`],
		[
			7200,
			"    Finished `dev` profile [unoptimized + debuginfo] target(s) in 7.18s\n     Running `target/debug/MemeOver`",
			open,
		],
	];
	record("start");
	// Another sandbox may hold the port: the page it serves is the same.
	createServer((_, response) => {
		response.setHeader("content-type", "text/html");
		response.end(readFileSync(join(app, "index.html")));
	})
		.on("error", () => {})
		.listen(1420, "localhost");
	(async () => {
		for (const [delay, text, action] of steps) {
			await new Promise((done) => setTimeout(done, delay));
			console.log(text);
			action?.();
		}
	})();
	setInterval(() => {}, 1 << 30);
	const stop = () => {
		for (const child of children) child.kill();
		record("stop");
		process.exit(0);
	};
	for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, stop);
}
