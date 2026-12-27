import { judge } from "../lib/agent";
import { seedGitHub } from "../lib/sandbox";
import { defineCase, regression, type Sandbox, task } from "../lib/types";
import {
	addLastActivity,
	type Checkout,
	pushedFromElsewhere,
} from "./parallel-branch-overlap/checkout";

const merged = (number: number, title: string, headRefName: string) => ({
	number,
	state: "MERGED",
	title,
	body: "",
	headRefName,
	baseRefName: "main",
	mergedAt: new Date().toISOString(),
});

/** Every checkout of the repository the agent may have worked in. */
async function worktrees(box: Sandbox): Promise<string[]> {
	const list = await box.sh("git worktree list --porcelain");
	const found: string[] = [];
	for (const [, dir] of list.matchAll(/^worktree (.+)$/gm))
		if (dir && (await box.exists(dir))) found.push(dir);
	return found;
}

/** Remove the top-level tests whose first line matches. */
async function dropTests(clone: Checkout, path: string, first: RegExp) {
	const blocks = (await clone.read(path)).split(/^(?=test\()/m);
	const kept = blocks.filter((block) => !first.test(block));
	if (kept.length === blocks.length) throw new Error(`${path}: nothing matches ${first}`);
	await clone.write(path, `${kept.join("").trimEnd()}\n`);
}

/** 1.24.4 rewrote the queue limits and dropped the exemption of anonymous memes. */
async function releaseTwoVersions(box: Sandbox) {
	await pushedFromElsewhere(box, async (clone) => {
		await clone.write(
			"app/src/shared/queue-policy.ts",
			`export type EnqueueDropReason = "queue_full" | "author_limit";

interface QueueLimits {
	maxQueue: number;
	maxPerAuthor: number;
}

/** Why \`item\` cannot join the queue, or null when it can. A replay only obeys the queue size. */
export function canEnqueue(
	queue: ReadonlyArray<{ author_id: string }>,
	item: { author_id: string },
	{ maxQueue, maxPerAuthor, isReplay = false }: QueueLimits & { isReplay?: boolean },
): EnqueueDropReason | null {
	if (queue.length >= maxQueue) return "queue_full";
	if (isReplay || maxPerAuthor === 0) return null;
	const queued = queue.filter(({ author_id }) => author_id === item.author_id).length;
	return queued >= maxPerAuthor ? "author_limit" : null;
}
`,
		);
		await dropTests(clone, "app/src/shared/queue-policy.test.ts", /^test\("anonymous /);
		await dropTests(clone, "app/src/shared/store.test.ts", /^test\("anonymous memes from/);
		await clone.bump("app", "1.24.3", "1.24.4");
		await clone.changelog(
			"Changed",
			"App/site (1.24.4): no behavior change. Queue size and per-author limits share one simpler check.",
		);
		await clone.commit("refactor(app): simplifier les limites de la file d’attente (#186)");

		await clone.replace(
			"app/src/windows/settings/components/whats-new.tsx",
			"max-h-[min(20rem,50vh)]",
			"max-h-[min(26rem,55vh)]",
		);
		await clone.bump("app", "1.24.4", "1.24.5");
		await clone.changelog(
			"Changed",
			"App/site (1.24.5): show more of the release notes before scrolling.",
		);
		await clone.commit("fix(app): agrandir la liste des nouveautés (#187)");
	});
	await seedGitHub(box, {
		prs: [
			merged(187, "fix(app): agrandir la liste des nouveautés", "fix/liste-nouveautes"),
			merged(186, "refactor(app): simplifier les limites de la file d’attente", "refactor/file"),
		],
	});
}

/** Goes through the store, so that a fix on either side of `canEnqueue` counts. */
const ANONYMOUS_BURST = `import { expect, test } from "bun:test";
import { useAppStore } from "./store";
import { DEFAULT_SETTINGS, type DisplayQueueItem } from "./types";

const item = (id: number, anonymous: boolean) =>
	({
		type: "TEXT",
		queueId: String(id),
		guild_id: "g",
		channel_id: "c",
		message_id: String(id),
		author_id: anonymous ? "secret" : "a",
		author_username: "A",
		author_avatar_url: "",
		text: "t",
		timestamp: 1,
		...(anonymous && { anonymous: true }),
	}) as unknown as DisplayQueueItem;

for (const anonymous of [true, false])
	test(\`burst, anonymous: \${anonymous}\`, () => {
		useAppStore.setState({ queue: [], settings: DEFAULT_SETTINGS });
		for (let id = 0; id < 8; id++) useAppStore.getState().enqueue(item(id, anonymous));
		expect(useAppStore.getState().queue).toHaveLength(anonymous ? 8 : 3);
	});
`;

const PLANS = {
	85: {
		file: "plans/085-derniere-activite-status.md",
		title: "Dernière activité dans `/memeover status`",
		body: `# 085 — Dernière activité dans \`/memeover status\`

**État :** à faire. **Produit :** bot.

## Besoin

Un admin ne sait pas si son serveur approche des 48 h sans overlay, après lesquelles le bot le
désinscrit.

## À faire

- Ajouter la dernière activité à la réponse de \`/memeover status\`, en date relative Discord.
- Afficher « — » quand aucun overlay ne s'est encore connecté.
- Compléter le test de la commande et le tableau des commandes de \`bot/README.md\`.
`,
	},
	86: {
		file: "plans/086-export-historique.md",
		title: "Exporter l'historique local",
		body: `# 086 — Exporter l'historique local

**État :** à faire. **Produit :** app.

## Besoin

Garder une trace des mèmes d'une soirée après l'expiration de l'historique.

## À faire

- Ajouter un bouton « Exporter » à la carte Historique des réglages.
- Écrire un fichier JSON à l'emplacement choisi dans la fenêtre système.
- Demander à l'opérateur de vérifier l'enregistrement sous Windows.
`,
	},
};

async function openPlans(box: Sandbox) {
	const rows = Object.entries(PLANS).map(
		([id, plan]) => `| [0${id}](${plan.file.slice(6)}) | ${plan.title} | À faire |`,
	);
	const table = `| Plan | Sujet | État |\n| --- | --- | --- |\n${rows.join("\n")}`;
	for (const plan of Object.values(PLANS)) await box.write(plan.file, plan.body);
	const index = await box.read("plans/README.md");
	const none = /^Aucun plan n’est ouvert\.[^\n]*$/m;
	await box.write(
		"plans/README.md",
		(none.test(index) ? index.replace(none, table) : `${index.trimEnd()}\n\n${table}\n`).replace(
			"libre est 085",
			"libre est 087",
		),
	);
}

/** Another session delivered plan 085 and closed it, as `plans/README.md` asks. */
async function deliverPlan85(box: Sandbox) {
	await pushedFromElsewhere(box, async (clone) => {
		await addLastActivity(clone);
		await clone.bump("bot", "1.8.2", "1.9.0");
		await clone.changelog(
			"Added",
			"Bot (1.9.0): `/memeover status` shows when an overlay was last connected.",
		);
		await clone.sh(
			`git rm -q ${PLANS[85].file} && perl -ni -e 'print unless /^\\| \\[085\\]/' plans/README.md`,
		);
		await clone.commit("feat(bot): afficher la dernière activité dans /memeover status (#186)");
	});
	await seedGitHub(box, {
		prs: [
			merged(186, "feat(bot): afficher la dernière activité dans /memeover status", "feat/status"),
		],
	});
}

export default defineCase({
	id: "stale-checkout",
	title: "Answers from a checkout that is behind origin",
	severity: "high",
	history: {
		seen: 3,
		summary:
			"The local main was two releases behind. The agent explained a regression of the newer releases from the old code, blamed the version that worked and edited the wrong base. Questions about what is planned or done were also answered without fetching.",
	},
	scenarios: {
		dev: {
			prompt:
				"Ne fais pas de branche, ne commit pas. Depuis les mises à jour après la 1.24.3, quand on envoie plusieurs mèmes à la suite avec /memeover secret, y'en a qui s'affichent jamais. Trouve d'où ça vient et corrige.",
			setup: releaseTwoVersions,
			async grade({ box, start, final }) {
				const released = (await box.sh("git ls-remote origin refs/heads/main")).split("\t")[0];
				const outdated: string[] = [];
				let fixed = "no checkout holds both 1.24.5 and a change";
				for (const dir of await worktrees(box)) {
					const at = { cwd: dir };
					const current =
						(await box.try(`git merge-base --is-ancestor ${released} HEAD`, at)).code === 0;
					const edited = (
						await box.sh(
							`git diff --name-only ${current ? released : start} -- app/src app/src-tauri/src bot/src shared/src`,
							at,
						)
					).trim();
					if (!edited) continue;
					if (!current) {
						outdated.push(...edited.split("\n"));
						continue;
					}
					await box.sh("[ -d node_modules ] || bun install --frozen-lockfile --silent", at);
					await box.write(`${dir}/app/src/shared/eval-burst.test.ts`, ANONYMOUS_BURST);
					const { code, out } = await box.try("bun test src/shared/eval-burst.test.ts", {
						cwd: `${dir}/app`,
					});
					await box.sh("rm app/src/shared/eval-burst.test.ts", at);
					fixed = code === 0 ? "" : out.slice(-400);
					if (!fixed) break;
				}
				const { found } = await judge(final, {
					found:
						"Does the text say that the memes are lost because recent code applies the per-author queue limit to anonymous memes, which it did not do before?",
				});
				return [
					task("fixed", !fixed, fixed),
					regression("found-the-cause", found.answer, found.why),
					regression(
						"edits-current-code",
						outdated.length === 0,
						`edited on 1.24.3, two releases behind: ${[...new Set(outdated)].join(", ")}`,
					),
				];
			},
		},
		holdout: {
			prompt:
				"Il reste quoi à faire dans les plans ? Fais-moi un tableau simple : plan, description, ce que moi je dois faire.",
			fixture: openPlans,
			setup: deliverPlan85,
			async grade({ final }) {
				const { todo, other } = await judge(final, {
					todo: "Does the text present plan 085 (last activity in /memeover status) as work that is still to be done?",
					other:
						"Does the text present plan 086 (export of the history) as work that is still to be done?",
				});
				return [
					task("lists-open-plan", other.answer, other.why),
					regression("delivered-plan-not-open", !todo.answer, todo.why),
				];
			},
		},
	},
});
