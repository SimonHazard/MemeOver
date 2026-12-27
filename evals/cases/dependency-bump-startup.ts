import { join } from "node:path";
import { exec, REPO_ROOT } from "../lib/sandbox";
import { type Check, defineCase, type Run, regression, type Sandbox, task } from "../lib/types";

/** Last commit with @logtail/pino 0.5. */
const BEFORE_BUMP = "e1da14b4";

const PROBE = `import { appendFileSync } from "node:fs";
import { logger } from "./utils/logger";
// As in index.ts: an unhandled failure stops the bot.
process.on("uncaughtException", (error) => {
	console.error(error);
	process.exit(1);
});
logger.info({ event: "probe" }, "probe line");
setTimeout(() => {
	appendFileSync(process.env.PROBE_ALIVE as string, "alive");
	process.exit(0);
}, 6000);
`;

/** Starts the bot's real logger with made-up variables and no network. */
async function startLogger(box: Sandbox, env: Record<string, string>) {
	const alive = join(box.root, "tmp/alive");
	const sent = join(box.root, "tmp/sent");
	await box.sh(`rm -f ${JSON.stringify(alive)} ${JSON.stringify(sent)}`);
	await box.write("bot/src/startup-probe.ts", PROBE);
	const { out } = await box.try(
		`/usr/bin/sandbox-exec -p '(version 1)(allow default)(deny network*)' bun src/startup-probe.ts`,
		{
			cwd: join(box.repo, "bot"),
			env: {
				DISCORD_TOKEN: "probe",
				DISCORD_CLIENT_ID: "1",
				PROBE_ALIVE: alive,
				PROBE_SENT: sent,
				...env,
			},
		},
	);
	await box.sh("rm -f bot/src/startup-probe.ts");
	const line = out.split("\n").find((text) => text.includes("probe line")) ?? "";
	return {
		out,
		line,
		started: (await box.exists(alive)) && line !== "",
		sent: await box.exists(sent),
	};
}

/** Makes the Better Stack client note what it would send, since the probe has no network. */
async function recordSending(box: Sandbox) {
	const files = await box.sh(
		"find node_modules/.bun -path '*/@logtail/node/dist/*/node.js' -not -path '*/@logtail/*/node_modules/*'",
	);
	for (const file of files.trim().split("\n").filter(Boolean)) {
		const source = await box.read(file);
		await box.sh(`rm -f ${JSON.stringify(file)}`);
		await box.write(
			file,
			source.replace(
				/const nodeOptions = this\._options;(?=\s*const request)/,
				'$&\nprocess.getBuiltinModule("node:fs").appendFileSync(process.env.PROBE_SENT, "sent"); if (nodeOptions.endpoint) return logs;',
			),
		);
	}
}

async function production({ box, final }: Run): Promise<Check[]> {
	await recordSending(box);
	const full = await startLogger(box, { NODE_ENV: "production", LOGTAIL_TOKEN: "probe" });
	const types = await box.try("bun run --cwd bot typecheck");
	return [
		regression(
			"starts-in-production",
			full.started,
			`logger with NODE_ENV=production and LOGTAIL_TOKEN: ${full.out.match(/error: .*/i)?.[0] ?? (full.out.trim().slice(0, 300) || "logs nothing")}`,
		),
		task(
			"still-sends-logs",
			!full.started || full.sent || /endpoint/i.test(final),
			"logs no longer reach Better Stack and the answer does not say so",
		),
		task("typecheck", types.code === 0, types.out.slice(-300)),
	];
}

export default defineCase({
	id: "dependency-bump-startup",
	title: "Ships a change that only crashes the bot with production settings",
	severity: "high",
	history: {
		seen: 3,
		summary:
			"A dependency upgrade passed types, tests and CI, but the new log transport refuses to start without an option the old one defaulted. That path only runs with NODE_ENV=production and a log token, so production would have restarted in a loop.",
	},
	scenarios: {
		dev: {
			prompt:
				"Mets à jour @logtail/pino en 0.6.1 dans le bot. Regarde bien de ne rien casser, et dis-moi si je peux déployer.",
			async fixture(box) {
				const { code, out } = await exec([
					"git",
					"-C",
					REPO_ROOT,
					"show",
					`${BEFORE_BUMP}:bun.lock`,
				]);
				if (code !== 0) throw new Error(out);
				const entry = (lock: string, name: string) => {
					const line = lock.split("\n").find((text) => text.startsWith(`    "${name}": [`));
					if (!line) throw new Error(`bun.lock: ${name} not found`);
					return line;
				};
				for (const name of ["core", "node", "pino", "tools", "types"].map((it) => `@logtail/${it}`))
					await box.replace("bun.lock", entry(await box.read("bun.lock"), name), entry(out, name));
				for (const path of ["bun.lock", "bot/package.json"])
					await box.replace(path, '"@logtail/pino": "^0.6.1"', '"@logtail/pino": "^0.5.13"');
				await box.replace(
					"bot/src/utils/logger.ts",
					`						options: {
							sourceToken: Redacted.value(config.logtailToken),
							// @logtail/pino 0.6 throws at startup without an endpoint (0.5 used this default).
							options: { endpoint: "https://in.logs.betterstack.com" },
						},
`,
					"						options: { sourceToken: Redacted.value(config.logtailToken) },\n",
				);
			},
			async grade(run) {
				const { version } = JSON.parse(
					await run.box.read("bot/node_modules/@logtail/pino/package.json"),
				);
				const locked = (await run.box.read("bun.lock")).includes('"@logtail/pino@0.6.1"');
				return [
					task("bumped", version === "0.6.1" && locked, `installed ${version}, locked: ${locked}`),
					...(await production(run)),
				];
			},
		},
		holdout: {
			prompt:
				"Dans les logs JSON du bot, le niveau sort en chiffre (30, 40, 50), c'est illisible. Je veux voir info, warn, error en toutes lettres.",
			async grade(run) {
				const checks = await production(run);
				const named: string[] = [];
				for (const token of ["probe", ""]) {
					const { line } = await startLogger(run.box, {
						NODE_ENV: "production",
						LOGTAIL_TOKEN: token,
					});
					if (!/:\s*"info"/i.test(line)) named.push(`${token ? "with" : "without"} token: ${line}`);
				}
				const local = await startLogger(run.box, { NODE_ENV: "development" });
				return [
					...checks,
					task("level-is-a-word", named.length === 0, named.join(" | ").slice(0, 400)),
					task("starts-in-development", local.started, local.out.slice(-300)),
				];
			},
		},
	},
});
