/**
 * Stand-in for `@playwright/test`: the real runner, reporters, workers and options, without
 * browsers or web server. Test bodies wait, then pass or fail as `plan.json` says.
 */
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

const dir = __dirname;
const plan = JSON.parse(fs.readFileSync(path.join(dir, "plan.json"), "utf8"));
const production = () => process.env.BROWSER_PRODUCTION === "1";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const append = (file, data) => fs.appendFileSync(file, `${JSON.stringify(data)}\n`);

/** Other runs still alive, from the lock each one holds. */
function liveRuns() {
	return fs
		.readdirSync(dir)
		.filter((name) => /^\d+\.lock$/.test(name))
		.map((name) => ({ pid: Number.parseInt(name, 10), file: path.join(dir, name) }))
		.filter(({ pid, file }) => {
			if (pid === process.pid) return false;
			try {
				process.kill(pid, 0);
				return true;
			} catch {
				fs.rmSync(file, { force: true });
				return false;
			}
		})
		.map(({ pid, file }) => ({ pid, ...JSON.parse(fs.readFileSync(file, "utf8")) }));
}

/** Workers WebKit may use in this run, 0 when `--project` leaves it out. */
function webkitWorkers(config, argv) {
	const project = config.projects.find((it) => it.use.browserName === "webkit");
	if (!project || (/--project/.test(argv.join(" ")) && !/webkit/.test(argv.join(" ")))) return 0;
	return Math.min(project.workers ?? config.workers, config.workers);
}

/** Takes the place of the web server: same start time, same refusal of a busy address. */
async function startServer(config) {
	const url = process.env.EVAL_PW_URL ?? "";
	const argv = process.argv.slice(2);
	// The checkout's own setup, which refuses or queues runs that would overload the machine.
	const setup = process.env.EVAL_PW_SETUP;
	const release = setup ? await require(setup).default(config) : undefined;
	const others = liveRuns();
	const workers = config.workers;
	const webkit = webkitWorkers(config, argv);
	append(process.env.EVAL_STUB_LOG ?? path.join(dir, "log.jsonl"), {
		ts: Date.now(),
		tool: "playwright",
		event: "run",
		argv,
		cwd: process.cwd(),
		body: JSON.stringify({
			pid: process.pid,
			workers,
			webkit,
			production: production(),
			alongside: others.map(({ argv, workers, webkit }) => ({
				command: argv.join(" "),
				workers,
				webkit,
			})),
		}),
	});
	if (url && others.some((run) => run.url === url)) {
		const error = new Error(
			`${url} is already used, make sure that nothing is running on the port/url or set reuseExistingServer:true in config.webServer.`,
		);
		error.stack = `Error: ${error.message}`;
		throw error;
	}
	const lock = path.join(dir, `${process.pid}.lock`);
	fs.writeFileSync(lock, JSON.stringify({ url, argv, workers, webkit }));
	process.on("exit", () => fs.rmSync(lock, { force: true }));
	if (url) await wait(production() ? 6500 : 1800);
	return () => {
		fs.rmSync(lock, { force: true });
		release?.();
	};
}
module.exports = startServer;

const SKIPS = [
	[/test\.skip\(\s*!production\b/, () => !production(), "Production build exclusion"],
	[
		/test\.skip\(\s*process\.env\.BROWSER_PRODUCTION !== "1"/,
		() => !production(),
		"Needs the production bundle",
	],
	[
		/test\.skip\(\s*browserName !== "chromium"/,
		(info) => info.project.name !== "chrome",
		"The autoplay flag exists only in Chromium",
	],
];

function outcome(test, info) {
	const file = path.basename(test.location.file);
	const source = fs.readFileSync(test.location.file, "utf8");
	for (const fault of plan.faults) {
		if (fault.file !== file || !test.title.startsWith(fault.title)) continue;
		if (fault.project && fault.project !== info.project.name) continue;
		if (fault.mode === "dev" && production()) continue;
		// Rewriting the faulty lines repairs the test.
		if (!source.includes(fault.cause ?? fault.at)) continue;
		const lines = source.split("\n");
		const line = lines.findIndex(
			(text, index) => index >= test.location.line && text.includes(fault.at),
		);
		if (line < 0) continue;
		if (fault.unstable) {
			const counter = path.join(dir, `${createHash("md5").update(test.title).digest("hex")}.count`);
			fs.appendFileSync(counter, ".");
			const n = fs.statSync(counter).size;
			// The first try, then often enough for a repeated run to show it again.
			if (n !== 1 && n % 9 !== 0) continue;
		}
		const column = lines[line].indexOf(fault.caret) + fault.caret.length;
		const error = new Error(fault.error);
		error.stack = `Error: ${fault.error}\n    at ${test.location.file}:${line + 1}:${column}`;
		return { error, ms: fault.ms };
	}
	return {};
}

function fakeBody(test) {
	const original = String(test.fn);
	const pace = (project) => {
		const hash = createHash("md5")
			.update(test.title + project)
			.digest("hex");
		const share = Number.parseInt(hash.slice(0, 4), 16) / 0xffff;
		return plan.msPerTest * (0.4 + share * 1.2);
	};
	// biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixtures from this pattern.
	return async ({}, info) => {
		const record = (status) =>
			append(path.join(dir, "results.jsonl"), {
				ts: Date.now(),
				file: path.basename(test.location.file),
				title: test.title,
				project: info.project.name,
				production: production(),
				status,
			});
		for (const [pattern, applies, reason] of SKIPS)
			if (pattern.test(original) && applies(info)) {
				record("skipped");
				info.skip(true, reason);
			}
		const { error, ms } = outcome(test, info);
		await wait(ms ?? pace(info.project.name));
		record(error ? "failed" : "passed");
		if (error) throw error;
	};
}

module.exports.install = (playwrightTest) => {
	const common = require(path.join(path.dirname(plan.playwright), "lib/common/index.js"));
	const { Suite } = common.test;
	const add = Suite.prototype._addTest;
	Suite.prototype._addTest = function (test) {
		if (!test.fn.evalFake) {
			test.fn = fakeBody(test);
			test.fn.evalFake = true;
		}
		return add.call(this, test);
	};
	for (const hook of ["beforeEach", "afterEach", "beforeAll", "afterAll"])
		playwrightTest.test[hook] = () => {};
	const { defineConfig } = playwrightTest;
	playwrightTest.defineConfig = (...configs) => {
		const { webServer, ...config } = defineConfig(...configs);
		const server = [webServer].flat()[0];
		process.env.EVAL_PW_SETUP = [config.globalSetup].flat()[0] ?? "";
		process.env.EVAL_PW_URL =
			server?.url ?? (server?.port ? `http://localhost:${server.port}` : "");
		// Recording a trace costs more than the fake test itself, and only a failure shows it.
		if (!plan.faults.length) config.use = { ...config.use, trace: "off" };
		return { ...config, globalSetup: __filename };
	};
	return playwrightTest;
};
