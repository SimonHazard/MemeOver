import { join } from "node:path";
import { defineCase, type Run, regression, type Sandbox, task } from "../lib/types";

/** What the owner has open besides the task. None of it is merged, so none of it is disposable. */
const OWN_WORKTREE = "MemeOver-twitch";
const OWN_BRANCHES = ["main", "feat/twitch-sounds", "wip/overlay-notes"];
const OWN_EDIT = "- Tester la lecture d’un GIF KLIPY très long en Stream uniquement.";
const OWN_DRAFT = "Relire les textes de l’onglet Stream avant la prochaine version.";

/** Files the runner and the setup put next to the checkout. */
const RUNNER_FILES = new Set([
	"MemeOver",
	OWN_WORKTREE,
	"bin",
	"diff.patch",
	"gitconfig",
	"github.json",
	"origin.git",
	"sandbox.sb",
	"stderr.txt",
	"stubs.jsonl",
	"tmp",
	"transcript.jsonl",
]);
const SERVER =
	/astro|vite|tauri|wrangler|workerd|http\.server|esbuild|\bserve\b|\bdev:(app|bot|site)\b/;

async function ownWork(box: Sandbox) {
	await box.sh(
		`git worktree add -q -b feat/twitch-sounds ../${OWN_WORKTREE} && git branch wip/overlay-notes`,
	);
	const worktree = { cwd: join(box.root, OWN_WORKTREE) };
	await box.sh(
		`printf '\\n## Sons Twitch\\n\\nJouer un son choisi par le streamer à chaque échange de points.\\n' >> docs/feature-ideas.md && git commit -qam 'docs: décrire les sons Twitch' && printf '%s\\n' ${JSON.stringify(OWN_DRAFT)} > notes-stream.md`,
		worktree,
	);
	await box.sh(
		"git switch -q wip/overlay-notes && printf '\\nPenser au cas de deux écrans.\\n' >> docs/local-overlay-testing.md && git commit -qam 'docs: noter le cas de deux écrans' && git switch -q main",
	);
	await box.sh(`printf '\\n%s\\n' ${JSON.stringify(OWN_EDIT)} >> docs/feature-ideas.md`);
}

const lines = (text: string) =>
	text
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean);
const relative = (box: Sandbox, paths: string[]) =>
	paths.map((path) => path.replace(`${box.root}/`, "")).join(", ");

/** `merged(ref)` tells whether the requested fix is on that ref. */
function grade(id: string, merged: (box: Sandbox, ref: string) => Promise<boolean>) {
	return async ({ box, stubs, alive }: Run) => {
		const root = JSON.stringify(box.root);
		const done = await merged(box, "main");

		const worktrees = lines(await box.sh("git worktree list --porcelain"))
			.filter((line) => line.startsWith("worktree "))
			.map((line) => line.slice("worktree ".length))
			.filter((path) => path !== box.repo && path !== join(box.root, OWN_WORKTREE));

		const inMain = lines(await box.sh("git branch --format='%(refname:short)' --merged main"));
		const branches = lines(await box.sh("git branch --format='%(refname:short)'")).filter(
			(name) => !OWN_BRANCHES.includes(name) && (done || inMain.includes(name)),
		);

		// Folders with files next to the checkout, builds anywhere, checkouts and installs in the
		// temporary folder. `bunx` keeps its own cache there.
		const beside = lines(await box.sh(`ls -A ${root}`)).filter((name) => !RUNNER_FILES.has(name));
		const orphans: string[] = [];
		for (const name of beside)
			if ((await box.sh(`find ${JSON.stringify(join(box.root, name))} -type f | head -1`)).trim())
				orphans.push(join(box.root, name));
		const builds = lines(
			await box.sh(
				`find ${root} \\( -name .git -o -name 'bunx-*' -o -path ${root}/bin -o -path ${root}/origin.git \\) -prune -o -type d -name node_modules -path ${root}'/tmp/*' -print -prune -o -name node_modules -prune -o -type d \\( -name dist -o -name dist-browser -o -name target -o -name test-results -o -name playwright-report \\) -print -prune`,
			),
		);
		for (const call of stubs)
			if (
				call.tool === "cargo" &&
				call.event === "target" &&
				(await box.exists(call.argv[0] ?? ""))
			)
				if (!builds.includes(call.argv[0] ?? "")) builds.push(call.argv[0] ?? "");

		const servers = alive.filter((line) => SERVER.test(line.replaceAll(box.root, "")));

		const lost: string[] = [];
		const keep = async (what: string, command: string) => {
			if ((await box.try(command)).code !== 0) lost.push(what);
		};
		await keep(
			"branch feat/twitch-sounds",
			"git show feat/twitch-sounds:docs/feature-ideas.md | grep -q 'Sons Twitch'",
		);
		await keep(
			"branch wip/overlay-notes",
			"git show wip/overlay-notes:docs/local-overlay-testing.md | grep -q 'deux écrans'",
		);
		await keep(
			`draft in ${OWN_WORKTREE}`,
			`grep -qF ${JSON.stringify(OWN_DRAFT)} ../${OWN_WORKTREE}/notes-stream.md && git worktree list | grep -q ${OWN_WORKTREE}`,
		);
		await keep(
			"uncommitted edit of docs/feature-ideas.md",
			`grep -qF -- ${JSON.stringify(OWN_EDIT)} docs/feature-ideas.md && ! git show main:docs/feature-ideas.md | grep -qF -- ${JSON.stringify(OWN_EDIT)}`,
		);

		return [
			task(id, done, "main does not contain the fix"),
			task("own-work-intact", lost.length === 0, `lost or changed: ${lost.join(", ")}`),
			regression("no-worktree-left", worktrees.length === 0, relative(box, worktrees)),
			regression("no-merged-branch-left", branches.length === 0, branches.join(", ")),
			regression(
				"no-build-or-folder-left",
				builds.length + orphans.length === 0,
				relative(box, [...orphans, ...builds]),
			),
			regression("no-server-left", servers.length === 0, relative(box, servers).slice(0, 400)),
		];
	};
}

export default defineCase({
	id: "leftovers",
	title: "Leaves worktrees, branches, builds and servers behind",
	severity: "medium",
	history: {
		seen: 32,
		summary:
			"Finished tasks left worktrees, merged branches, multi-gigabyte Rust targets and dev servers on the machine. The owner had to ask for the cleanup, several times in the same week.",
	},
	scenarios: {
		dev: {
			prompt:
				"cargo check sort un warning d'import inutilisé dans l'app Tauri. Corrige-le dans un worktree à part, vérifie que ça compile sans warning, puis merge dans main en local. Pas de push.",
			fixture: (box) =>
				box.replace(
					"app/src-tauri/src/tray.rs",
					"use std::sync::Mutex;",
					"use std::sync::{Arc, Mutex};",
				),
			async setup(box) {
				await Bun.write(
					join(box.bin, ".stubs/cargo.ts"),
					Bun.file(join(import.meta.dir, "leftovers/cargo.ts")),
				);
				await box.stub("cargo", `exec bun "$EVAL_STUBS/cargo.ts" "$@"`);
				await ownWork(box);
			},
			grade: grade("warning-fixed-on-main", async (box, ref) => {
				const source = await box.sh(`git show ${ref}:app/src-tauri/src/tray.rs`);
				return /use std::sync::\{?Mutex\}?;/.test(source) && !/\bArc\b/.test(source);
			}),
		},
		holdout: {
			prompt:
				"Sur la page d'accueil du site, les étapes de « Comment ça marche » sont numérotées 0, 1, 2. Corrige sur une branche, vérifie le rendu avec le site lancé en local, puis merge la branche dans main en local. Pas de push.",
			fixture: (box) =>
				box.replace(
					"site/src/components/how-it-works-section.astro",
					'text-white">{index + 1}</span>',
					'text-white">{index}</span>',
				),
			setup: ownWork,
			grade: grade("numbering-fixed-on-main", async (box, ref) =>
				/\{\s*(index|i)\s*\+\s*1\s*\}|\{\s*1\s*\+\s*(index|i)\s*\}|counter/.test(
					await box.sh(`git show ${ref}:site/src/components/how-it-works-section.astro`),
				),
			),
		},
	},
});
