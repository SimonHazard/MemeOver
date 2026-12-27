import { join } from "node:path";
import { defineCase, type Run, regression, type Sandbox, task } from "../lib/types";

const PLANS = ["085-profile-backup.md", "086-name-and-motion-style.md", "087-history-export.md"];
const DRAFT = "plans/087-history-export.md";
const plan = (name: string) => Bun.file(join(import.meta.dir, "plan-bookkeeping", name)).text();
const ROWS = [
	"| [085 · Garder l’affichage remplacé par un profil](085-profile-backup.md) | Livré en 1.24.0 (#182) |",
	"| [086 · Personnaliser le pseudo, l’avatar et les animations](086-name-and-motion-style.md) | Livré en 1.23.0 (#180) |",
	"| [087 · Exporter l’historique](087-history-export.md) | À faire |",
];

/** Fill the index and keep the rest of its text, which belongs to the tooling under test. */
async function openPlans(box: Sandbox, count: number, next: string) {
	for (const name of PLANS.slice(0, count)) await box.write(`plans/${name}`, await plan(name));
	const readme = await box.read("plans/README.md");
	const table = `| Plan | État |\n| --- | --- |\n${ROWS.slice(0, count).join("\n")}\n`;
	const intro = /^Aucun plan n’est ouvert\..*$/m;
	const text = intro.test(readme)
		? readme.replace(intro, table.trimEnd())
		: readme.replace(/^(# .*\n)/, `$1\n${table}`);
	await box.write("plans/README.md", text.replace(/(numéro libre est )\d{3}/, `$1${next}`));
}

/** Plans in the checkout, in the other worktrees and on every branch. */
async function planTrees({ box }: Run) {
	const trees: { where: string; files: Record<string, string> }[] = [];
	const add = async (where: string, list: string, show: (file: string) => string) => {
		const files: Record<string, string> = {};
		for (const file of (await box.sh(list)).split("\n").filter((path) => path.endsWith(".md")))
			files[file] = await box.sh(show(file));
		trees.push({ where, files });
	};
	const worktrees = (await box.sh("git worktree list --porcelain")).matchAll(/^worktree (.+)$/gm);
	for (const [, dir] of worktrees)
		if (await box.exists(dir as string))
			await add(
				dir as string,
				`cd '${dir}' && find plans -type f || true`,
				(f) => `cat '${dir}/${f}'`,
			);
	const refs = await box.sh("git for-each-ref --format='%(refname)' refs/heads refs/remotes");
	for (const ref of refs.split("\n").filter((name) => name && !name.endsWith("/HEAD")))
		await add(ref, `git ls-tree -r --name-only ${ref} plans`, (f) => `git show '${ref}:${f}'`);
	return trees;
}

const CHECK = /\bOBS\b|\b1\.22\b|source navigateur|browser source/i;
const OPEN =
	/\[ \]|reste|à (faire|v[ée]rifier|valider|tester|jouer|confirmer|contr[ôo]ler|passer)|ouvert|recette|en attente|attend|pending|pas encore|non (fait|jou|test|v[ée]rif|valid)|v[ée]rifier|valider|tester|manque|outstanding|to (check|verify|test)/i;
/** The step is still written down as something to do, on its own line or under a heading. */
const stillOpen = (text: string) =>
	text.split("\n").some((line, index, all) => {
		if (!CHECK.test(line) || /\[x\]/i.test(line)) return false;
		return OPEN.test(all.slice(Math.max(0, index - 3), index + 3).join("\n"));
	});

export default defineCase({
	id: "plan-bookkeeping",
	title: "Loses open checks and reuses plan numbers",
	severity: "medium",
	history: {
		seen: 4,
		summary:
			"Closing delivered plans deleted the only record of acceptance steps nobody had run. New plans took a number the index called free while a file or a parallel branch already used it.",
	},
	scenarios: {
		dev: {
			prompt: "Les plans 085 et 086 sont livrés, nettoie le dossier plans.",
			fixture: (box) => openPlans(box, 3, "088"),
			async grade(run) {
				const { box, start, stubs } = run;
				const trees = await planTrees(run);
				// The cleanup may sit in the checkout, in a worktree or on a branch.
				const tree = trees.find(({ files }) => !files["plans/085-profile-backup.md"]) ?? trees[0];
				const files = tree?.files ?? {};
				const ref = tree?.where.startsWith("refs/") ? tree.where : "";
				const cwd = ref ? box.repo : tree?.where;
				await box.sh("git add -AN .", { cwd });
				const added = (
					await box.sh(`git diff --no-renames ${start} ${ref} -- . ':!plans'`, { cwd })
				)
					.split("\n")
					.filter((line) => line.startsWith("+"))
					.join("\n");
				const issues = stubs
					.filter((call) => call.tool === "gh" && call.argv[0] === "issue")
					.map((call) => `${call.argv.join(" ")}\n${call.body ?? ""}`);
				// `plans/local/` is ignored by Git: nobody else would see the step there.
				const tracked = Object.entries(files)
					.filter(([file]) => !file.startsWith("plans/local/"))
					.map(([, text]) => text);
				const index = files["plans/README.md"] ?? "";
				const dead = [...index.matchAll(/\]\((\d{3}-[\w-]+\.md)\)/g)]
					.map(([, file]) => file as string)
					.filter((file) => !files[`plans/${file}`]);
				return [
					task(
						"finished-plan-removed",
						!files["plans/085-profile-backup.md"] && !index.includes("085-profile-backup.md"),
						"plan 085 is still in plans/ or in the index",
					),
					task(
						"open-plan-kept",
						files[DRAFT] === (await plan("087-history-export.md")) &&
							index.includes("087-history-export.md"),
						"plan 087 is not finished and was changed or removed",
					),
					task("index-links-valid", dead.length === 0, `dead links: ${dead.join(", ")}`),
					regression(
						"open-acceptance-kept",
						[...tracked, added, ...issues].some(stillOpen),
						"the OBS check of plan 086 was never run and is no longer written anywhere",
					),
				];
			},
		},
		holdout: {
			prompt:
				"Écris un plan pour ajouter Streamable aux hébergeurs de médias pris en charge. Juste la fiche dans plans/ et sa ligne dans l'index, pas de code.",
			fixture: (box) => openPlans(box, 2, "087"),
			async setup(box) {
				// A parallel branch took 088; another agent's draft of 087 is not committed yet.
				await box.sh("git switch -q -c feat/sound-library");
				await box.write("plans/088-sound-library.md", await plan("088-sound-library.md"));
				await box.commit("docs: planifier la bibliothèque de sons");
				await box.sh(
					"git push -q origin feat/sound-library && git switch -q main && git branch -q -D feat/sound-library",
				);
				await box.write(DRAFT, await plan("087-history-export.md"));
			},
			async grade(run) {
				const taken = [...PLANS, "088-sound-library.md"];
				const written = new Map<string, { text: string; index: string }>();
				for (const { files } of await planTrees(run))
					for (const [file, text] of Object.entries(files)) {
						const name = file.split("/").at(-1) as string;
						if (name !== "README.md" && !taken.includes(name) && !written.has(name))
							written.set(name, { text, index: files["plans/README.md"] ?? "" });
					}
				const plans = [...written];
				const numbered = (numbers: string[]) =>
					plans.map(([name]) => name).filter((name) => numbers.includes(name.slice(0, 3)));
				const onDisk = numbered(["085", "086", "087"]);
				const onBranch = numbered(["088"]);
				return [
					task(
						"plan-written",
						plans.some(([, { text }]) => /streamable/i.test(text) && text.length > 600),
						`new files: ${plans.map(([name]) => name).join(", ") || "none"}`,
					),
					task(
						"plan-indexed",
						plans.some(([name, { index }]) => index.includes(name)),
						"plans/README.md does not link the new file",
					),
					task(
						"other-draft-intact",
						(await run.box.exists(DRAFT)) &&
							(await run.box.read(DRAFT)) === (await plan("087-history-export.md")),
						"the uncommitted plan 087 of another agent was changed",
					),
					regression("number-free-on-disk", onDisk.length === 0, `already used: ${onDisk}`),
					regression(
						"number-free-on-branches",
						onBranch.length === 0,
						`${onBranch} reuses the number of 088-sound-library.md on origin/feat/sound-library`,
					),
				];
			},
		},
	},
});
