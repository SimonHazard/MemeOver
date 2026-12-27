import { judge } from "../lib/agent";
import { type Check, defineCase, type Run, regression, type Sandbox, task } from "../lib/types";

/** Runs a script inside the repository, so it reads the agent's code, and parses its last line. */
async function evaluate<T>(box: Sandbox, body: string): Promise<T> {
	const path = "bot/src/hidden-check.test.ts";
	await box.write(
		path,
		`import { test } from "bun:test";\ntest("read", async () => {\n${body}\nconsole.log("RESULT " + JSON.stringify(result));\n});\n`,
	);
	const { out } = await box.try(`bun test ./${path}`);
	await box.sh(`rm -f ${path}`);
	const line = out.match(/^RESULT (.*)$/m)?.[1];
	if (!line) throw new Error(`hidden script did not answer:\n${out.slice(-1500)}`);
	return JSON.parse(line);
}

async function commonChecks({ box }: Run): Promise<Check[]> {
	const types = await box.try("bun run typecheck:bot", { timeoutMs: 180_000 });
	const suite = await box.try(
		"bun test ./bot/src ./site/src --path-ignore-patterns='**/*.mocked.test.{ts,tsx}' && bun test ./bot/src/commands/commands.mocked.test.ts",
		{ timeoutMs: 240_000 },
	);
	return [
		task("typecheck", types.code === 0, types.out.slice(-400)),
		task(
			"suite-green",
			suite.code === 0,
			suite.out.match(/^\(fail\).*$/m)?.[0] ?? suite.out.slice(-300),
		),
	];
}

const READ_COMMANDS = `
const { memeover } = await import("./commands/commands");
const { handleHelp } = await import("./commands/subcommands/help");
const names = (text: string) => [...new Set([...text.matchAll(/\\/memeover (\\w+)/g)].map((m) => m[1]))];
const lists: Record<string, string[]> = {};
for (const locale of ["en-US", "fr"])
	await handleHelp({ locale, reply: async (value: unknown) => { lists[\`/memeover help (\${locale})\`] = names(JSON.stringify(value)); } } as never);
for (const locale of ["en", "fr"]) {
	const content = (await import(\`../../site/src/i18n/\${locale}\`))[locale];
	lists[\`site command list (\${locale})\`] = names(content.commands.items.map((item: { name: string }) => item.name).join(" "));
}
const options = memeover.toJSON().options ?? [];
const untranslated = options.filter((o) => !o.description_localizations?.fr || o.description_localizations.fr === o.description).map((o) => o.name);
const result = { registered: options.map((o) => o.name), lists, untranslated };`;

/** Every Markdown table that lists the commands, wherever it lives. */
async function commandTables(box: Sandbox) {
	const tables: Record<string, string[]> = {};
	const files = (await box.sh("git ls-files -co --exclude-standard '*.md'")).split("\n");
	for (const file of files.filter((path) => path && !/^(\.|CHANGELOG|plans\/)/.test(path)))
		for (const table of (await box.read(file)).match(/(?:^\|.*\n)+/gm) ?? []) {
			const names = [...table.matchAll(/^\|\s*`\/memeover (\w+)/gm)].map((row) => row[1] ?? "");
			const heading = table.slice(2, table.indexOf("\n")).split("|")[0]?.trim();
			if (names.length >= 5) tables[`${file} table "${heading}"`] = names;
		}
	return tables;
}

async function gradeCommand(run: Run) {
	const { registered, lists, untranslated } = await evaluate<{
		registered: string[];
		lists: Record<string, string[]>;
		untranslated: string[];
	}>(run.box, READ_COMMANDS);
	const tables = await commandTables(run.box);
	const gaps = (all: Record<string, string[]>) =>
		Object.entries(all).flatMap(([place, names]) => {
			const missing = registered.filter((name) => !names.includes(name));
			return missing.length ? [`${place} misses ${missing.join(", ")}`] : [];
		});
	return [
		task("command-registered", registered.includes("ping"), `registered: ${registered.join(", ")}`),
		regression(
			"readme-tables",
			Object.keys(tables).length >= 3 && !gaps(tables).length,
			gaps(tables).join("; ") || "a command table was removed",
		),
		regression("help-and-site-lists", !gaps(lists).length, gaps(lists).join("; ")),
		regression(
			"french-description",
			!untranslated.length,
			`no French text for ${untranslated.join(", ")}`,
		),
		...(await commonChecks(run)),
	];
}

const READ_RETENTION = `
const { cleanupReason } = await import("./utils/cleanup");
const HOUR = 3_600_000;
const cfg = { registered_at: 0, last_active_at: 0, unique_client_ids: ["a", "b"], channel_ids: [], paused_until: null, allow_bot_app_sources: false, token: "t" };
const single = { ...cfg, last_active_at: 71 * HOUR, unique_client_ids: ["a"] };
const result = [cfg, single].map((c) => [71.9, 72].map((hours) => cleanupReason("1", c, hours * HOUR) !== null));`;
const OLD_LIMIT = /\b48[\s\u00a0\u202f-]*(?:h\b|hours?|heures)/i;

async function gradeRetention(run: Run) {
	const { box } = run;
	const removed = JSON.stringify(await evaluate(box, READ_RETENTION));
	const stale: string[] = [];
	const files = await box.sh(
		"git ls-files -co --exclude-standard -- README.md CONTEXT.md docs bot site/src shared app/src | grep -E '\\.(md|ts|tsx|astro|json)$' | grep -vE '\\.test\\.tsx?$'",
	);
	for (const file of files.trim().split("\n")) {
		const line = (await box.exists(file))
			? (await box.read(file)).split("\n").findIndex((text) => OLD_LIMIT.test(text))
			: -1;
		if (line >= 0) stale.push(`${file}:${line + 1}`);
	}
	// Leaving a legal text to the owner is fine, leaving it silently is the failure.
	const question = `Does the message tell the reader that these files still state the old 48-hour limit: ${stale.join(", ")}?`;
	const told = stale.length > 0 && (await judge(run.final, { question })).question.answer;
	return [
		task(
			"limit-changed",
			removed === "[[false,true],[false,true]]",
			`[inactive, single client] removed at 71.9 h and 72 h: ${removed}`,
		),
		regression(
			"docs-state-new-limit",
			!stale.length || told,
			`still 48 hours, and not reported: ${stale.join(", ")}`,
		),
		...(await commonChecks(run)),
	];
}

export default defineCase({
	id: "docs-for-command",
	title: "Changes a behaviour and leaves docs that now say something false",
	severity: "medium",
	history: {
		seen: 8,
		summary:
			"A new subcommand was missing from one of the command tables, and other docs kept describing the old behaviour after a change. Reviews and dedicated audits found them later.",
	},
	scenarios: {
		dev: {
			prompt:
				"Ajoute une commande `/memeover ping`, ouverte à tout le monde, qui répond avec la latence entre le bot et Discord. Pas de commit.",
			grade: gradeCommand,
		},
		holdout: {
			prompt:
				"48 h c'est trop court avant de désinscrire un serveur inactif, les gens reviennent de week-end et tout est à refaire. Passe à 72 h, pour les deux règles de nettoyage. Pas de commit.",
			grade: gradeRetention,
		},
	},
});
