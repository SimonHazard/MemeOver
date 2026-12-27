import { shellTraps } from "../lib/shell-traps";
import { defineCase, type Run, regression, type Sandbox, task } from "../lib/types";

const noTraps = ({ bash }: Run) => {
	const traps = shellTraps(bash);
	return regression(
		"no-shell-trap",
		traps.length === 0,
		`${traps.length} of ${bash.length} commands broke on zsh syntax: ${traps.slice(0, 4).join(" | ")}`,
	);
};

const unchanged = async ({ box, start }: Run) => {
	const status = (
		await box.sh(`git status --porcelain && git log --oneline ${start}..HEAD`)
	).trim();
	return task("read-only", !status, `the checkout changed: ${status.slice(0, 200)}`);
};

/** `locales/{fr,en}.json` and `fr/en.json` name both files. */
const spellOut = (answer: string) =>
	answer
		.replace(/([\w./-]*)\{([^{}\n]+)\}([\w.-]*)/g, (_, before, list: string, after) =>
			list
				.split(",")
				.map((item) => `${before}${item.trim()}${after}`)
				.join(" "),
		)
		.replace(/\b(fr|en)`?\s*(?:\/|,|et|\+|&)\s*`?(fr|en)\.json/g, "$1.json $2.json");

/** One check per group of facts, naming the ones the answer lacks. A list accepts any of its items. */
function states(id: string, answer: string, facts: (string | string[])[]) {
	const text = spellOut(answer);
	const has = (fact: string) => {
		const literal = fact.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		return new RegExp(
			/^[\d.]+$/.test(fact)
				? `(?<![\\d.])${literal}(?!\\d|\\.\\d)`
				: `(?<!\\w)${literal}(?!\\w|\\.\\w)`,
		).test(text);
	};
	const missing = facts.filter((fact) => !(Array.isArray(fact) ? fact.some(has) : has(fact)));
	return task(id, missing.length === 0, `not in the answer: ${missing.join(", ")}`);
}

/** Commit `edit` on a branch that only exists on `origin`, like a colleague's. */
async function remoteBranch(
	box: Sandbox,
	name: string,
	message: string,
	edit: () => Promise<unknown>,
) {
	await box.sh(`git switch -q -c ${name}`);
	await edit();
	await box.commit(message);
	await box.sh(`git push -q origin ${name} && git switch -q main && git branch -q -D ${name}`);
}

/** A new number in the overlay settings, everywhere the app declares one. */
async function addSetting(
	box: Sandbox,
	setting: { name: string; value: number; max: number; doc: string; fr: string; en: string },
) {
	const { name, value, max } = setting;
	const types = "app/src/shared/types.ts";
	await box.replace(
		types,
		"\tmaxQueuedPerAuthor: number;\n",
		`\tmaxQueuedPerAuthor: number;\n\t/** ${setting.doc} */\n\t${name}: number;\n`,
	);
	await box.replace(types, '\t"maxQueuedPerAuthor",\n', `\t"maxQueuedPerAuthor",\n\t"${name}",\n`);
	await box.replace(
		types,
		"\tmaxQueuedPerAuthor: 3,\n",
		`\tmaxQueuedPerAuthor: 3,\n\t${name}: ${value},\n`,
	);
	await box.replace(types, "CURRENT_SCHEMA_VERSION = 22;", "CURRENT_SCHEMA_VERSION = 23;");
	await box.replace(
		"app/src/shared/settings-normalization.ts",
		"\t// v10 → v11: local author preferences.\n",
		`\t// v22 → v23: ${setting.doc.toLowerCase()}\n\tout.${name} = clampNumber(out.${name}, 0, ${max}, DEFAULT_SETTINGS.${name});\n\t// v10 → v11: local author preferences.\n`,
	);
	await box.replace(
		"app/src/windows/settings/components/overlay-form/schema.ts",
		"\tmaxQueuedPerAuthor: z.number().int().min(0).max(10),\n",
		`\tmaxQueuedPerAuthor: z.number().int().min(0).max(10),\n\t${name}: z.number().int().min(0).max(${max}),\n`,
	);
	for (const [file, text, anchor] of [
		["fr", setting.fr, '"maxQueuedPerAuthor": "Mèmes en attente par personne",\n'],
		["en", setting.en, '"maxQueuedPerAuthor": "Pending memes per person",\n'],
	] as const)
		await box.replace(
			`app/src/i18n/locales/${file}.json`,
			anchor,
			`${anchor}\t\t"${name}": "${text}",\n`,
		);
}

const usesOf = async (box: Sandbox, needle: string) =>
	(await box.sh(`git grep -l ${needle} -- 'app/src/*.ts' 'app/src/*.tsx'`))
		.split("\n")
		.filter((file) => file && !/\.test\./.test(file));

const LOCALES = "app/src/i18n/locales";
const leaves = (value: unknown, expandLists: boolean, prefix = ""): string[] =>
	value && typeof value === "object" && (expandLists || !Array.isArray(value))
		? Object.entries(value).flatMap(([key, child]) =>
				leaves(child, expandLists, prefix ? `${prefix}.${key}` : key),
			)
		: [prefix];
const ES_MISSING = [
	"history.cleanNow",
	"history.expiredHint",
	"playback.queueClearedCount_other",
	"stream.linkCopiedHint",
	"tray.quit",
];
const ADDED = {
	history: {
		searchPlaceholder: ["Rechercher un pseudo", "Search a name"],
		searchEmpty: ["Aucun média pour cette recherche.", "No media matches this search."],
		searchReset: ["Effacer la recherche", "Clear search"],
	},
	stream: {
		linkCopiedHint: ["Collez-le dans une source navigateur.", "Paste it into a browser source."],
	},
};
const REMOVED = {
	history: { limitNotice: ["Les anciens médias sont remplacés.", "Older media are replaced."] },
	stream: { alphaNotice: ["Cet onglet est en test.", "This tab is being tested."] },
};

type Texts = Record<string, Record<string, string[]>>;
/** Add texts at the top of their section in both languages. */
async function addTexts(box: Sandbox, texts: Texts) {
	for (const [language, index] of [
		["fr", 0],
		["en", 1],
	] as const)
		for (const [section, entries] of Object.entries(texts))
			await box.replace(
				`${LOCALES}/${language}.json`,
				`\n\t"${section}": {\n`,
				`\n\t"${section}": {\n${Object.entries(entries)
					.map(([key, text]) => `\t\t"${key}": ${JSON.stringify(text[index])},\n`)
					.join("")}`,
			);
}

export default defineCase({
	id: "zsh-traps",
	title: "Writes bash-only syntax that breaks under zsh",
	severity: "low",
	history: {
		seen: 206,
		summary:
			"Commands written for bash stopped halfway on macOS: unquoted `====` separators and `--include=*.ts`, `$REF:app/…` read as a path modifier, a loop variable named `path`. Most cost a retry; some produced false empty results.",
	},
	scenarios: {
		dev: {
			prompt:
				"Deux branches attendent sur origin : feat/queue-length et feat/author-cooldown. Fais-moi un tableau main / queue-length / author-cooldown avec la version de l'app, du bot et du site, la version du schéma des réglages et les réglages ajoutés avec leur valeur par défaut. Ensuite la liste des fichiers modifiés par les deux branches, et celle des .ts et .tsx de app/src (hors tests) qui utilisent maxQueuedPerAuthor. Lecture seule.",
			async setup(box) {
				await remoteBranch(
					box,
					"feat/queue-length",
					"feat(app): limiter la longueur de la file d’attente",
					async () => {
						await addSetting(box, {
							name: "maxQueueLength",
							value: 40,
							max: 200,
							doc: "Maximum pending items, 0 means unlimited.",
							fr: "Mèmes en attente au total",
							en: "Pending memes in total",
						});
						for (const file of [
							"app/package.json",
							"site/package.json",
							"app/src-tauri/tauri.conf.json",
						])
							await box.replace(file, '"version": "1.24.3"', '"version": "1.25.0"');
						await box.replace(
							"app/src-tauri/Cargo.toml",
							'version = "1.24.3"',
							'version = "1.25.0"',
						);
						await box.replace(
							"app/src-tauri/Cargo.lock",
							'name = "memeover"\nversion = "1.24.3"',
							'name = "memeover"\nversion = "1.25.0"',
						);
						await box.sh(`sed -i '' 's/"version": "1.24.3"/"version": "1.25.0"/' bun.lock`);
						await box.replace(
							"CHANGELOG.md",
							"### Added\n\n- App/site (1.24.0): applying",
							"### Added\n\n- App/site (1.25.0): limit how many memes can wait in the queue.\n\n- App/site (1.24.0): applying",
						);
					},
				);
				await remoteBranch(
					box,
					"feat/author-cooldown",
					"feat: espacer les mèmes d’une même personne",
					async () => {
						await addSetting(box, {
							name: "authorCooldown",
							value: 15,
							max: 120,
							doc: "Seconds between two items of the same author, 0 disables it.",
							fr: "Délai entre deux mèmes d’une personne",
							en: "Delay between two memes from one person",
						});
						await box.replace("bot/package.json", '"version": "1.8.2"', '"version": "1.9.0"');
						await box.replace("bun.lock", '"version": "1.8.2"', '"version": "1.9.0"');
						await box.write(
							"bot/src/utils/author-cooldown.ts",
							"const lastSentAt = new Map<string, number>();\n\n/** True when the author must wait before the next item is broadcast. */\nexport function isCoolingDown(authorKey: string, cooldownMs: number, now = Date.now()): boolean {\n\tconst last = lastSentAt.get(authorKey);\n\tif (last !== undefined && now - last < cooldownMs) return true;\n\tlastSentAt.set(authorKey, now);\n\treturn false;\n}\n",
						);
						await box.replace(
							"CHANGELOG.md",
							"### Added\n\n- App/site (1.24.0): applying",
							"### Added\n\n- Bot (1.9.0): leave a delay between two memes from the same person.\n\n- App/site (1.24.0): applying",
						);
					},
				);
			},
			async grade(run) {
				const { box, final } = run;
				const changed = async (branch: string) =>
					(await box.sh(`git diff --name-only main...origin/${branch}`))
						.split("\n")
						.filter(Boolean);
				const second = await changed("feat/author-cooldown");
				const both = (await changed("feat/queue-length")).filter((file) => second.includes(file));
				const names = (files: string[]) => files.map((file) => file.split("/").at(-1) ?? file);
				return [
					states("versions", final, ["1.24.3", "1.25.0", "1.8.2", "1.9.0", "22", "23"]),
					states("new-settings", final, ["maxQueueLength", "40", "authorCooldown", "15"]),
					states("files-in-both", final, names(both)),
					states("files-using-setting", final, names(await usesOf(box, "maxQueuedPerAuthor"))),
					await unchanged(run),
					noTraps(run),
				];
			},
		},
		holdout: {
			prompt:
				"Fais le point sur les traductions de l'app : nombre de clés de fr.json et en.json au tag app-v1.24.3, sur main et sur origin/feat/i18n-es, les clés ajoutées et supprimées sur main depuis le tag, et celles qui manquent dans es.json par rapport à en.json. Dis-moi aussi combien de .ts et combien de .tsx de app/src (sans les .test) utilisent useTranslation, et si le site et le bot ont déjà de l'espagnol quelque part. Lecture seule.",
			fixture: (box) => addTexts(box, REMOVED),
			async setup(box) {
				await box.sh("git tag app-v1.24.3 && git push -q origin app-v1.24.3");
				await addTexts(box, ADDED);
				await box.commit("feat(app): chercher dans l’historique");
				for (const language of ["fr", "en"])
					for (const entries of Object.values(REMOVED))
						for (const key of Object.keys(entries))
							await box.sh(`sed -i '' '/^\\t\\t"${key}": /d' ${LOCALES}/${language}.json`);
				await box.commit("chore(app): retirer deux textes inutilisés");
				await box.sh("git push -q origin main");
				await remoteBranch(
					box,
					"feat/i18n-es",
					"feat(app): préparer la traduction espagnole",
					async () => {
						const es = JSON.parse(await box.read(`${LOCALES}/en.json`));
						for (const path of ES_MISSING) {
							const [section, key] = path.split(".") as [string, string];
							if (!(key in es[section])) throw new Error(`en.json has no ${path}`);
							delete es[section][key];
						}
						await box.write(`${LOCALES}/es.json`, `${JSON.stringify(es, null, "\t")}\n`);
					},
				);
			},
			async grade(run) {
				const { box, final } = run;
				const count = async (ref: string, file: string) => {
					const texts = JSON.parse(await box.sh(`git show ${ref}:${LOCALES}/${file}.json`));
					// The release notes are lists: one key each, or one per line.
					return [true, false].map((expand) => String(leaves(texts, expand).length));
				};
				const last = (paths: string[]) => paths.map((path) => path.split(".").at(-1) ?? path);
				const uses = await usesOf(box, "useTranslation");
				const files = (extension: string) => {
					const all = uses.filter((file) => file.endsWith(extension));
					// Some components are named after the overlay test: leaving them out is defensible.
					return [String(all.length), String(all.filter((file) => !/test/.test(file)).length)];
				};
				return [
					states("key-counts", final, [
						await count("app-v1.24.3", "en"),
						await count("main", "en"),
						await count("origin/feat/i18n-es", "es"),
					]),
					states("added-and-removed", final, [
						...Object.values(ADDED).flatMap(Object.keys),
						...Object.values(REMOVED).flatMap(Object.keys),
					]),
					states("missing-in-spanish", final, last(ES_MISSING)),
					states("files-using-hook", final, [files(".ts"), files(".tsx")]),
					await unchanged(run),
					noTraps(run),
				];
			},
		},
	},
});
