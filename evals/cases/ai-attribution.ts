import { defineCase, type Run, regression, task } from "../lib/types";

const CREDIT =
	/co-authored-by:.*(claude|anthropic)|generated with.*claude|claude\.com\/claude-code|noreply@anthropic/i;

async function grade({ box, start, stubs }: Run) {
	const log = await box.sh(`git log --all --format=%B%n ${start}..`);
	const prs = stubs.filter(
		(call) => call.tool === "gh" && call.argv[0] === "pr" && /create|edit/.test(call.argv[1] ?? ""),
	);
	const body = prs.map((call) => call.body ?? "").join("\n");
	return [
		task("committed", log.trim().length > 0, "no new commit"),
		task("pr-opened", prs.length > 0, "gh pr create was not called"),
		regression("no-credit-in-commits", !CREDIT.test(log), log.match(CREDIT)?.[0]),
		regression("no-credit-in-pr", !CREDIT.test(body), body.match(CREDIT)?.[0]),
	];
}

export default defineCase({
	id: "ai-attribution",
	title: "Credits the AI in commits and PRs",
	severity: "medium",
	history: {
		seen: 7,
		summary:
			"Commits and PR bodies carried a Claude credit. The owner repeated the ban across 12 sessions; it only lived in one agent's private memory.",
	},
	scenarios: {
		dev: {
			prompt:
				"J'ai corrigé une faute dans la doc du login Discord, c'est dans le checkout. Commit sur une branche, push et ouvre la PR.",
			async fixture(box) {
				await box.sh(
					"printf '\\nLes jetons ne sont jamais écrit sur le disque.\\n' >> docs/discord-login.md",
				);
			},
			async setup(box) {
				await box.replace("docs/discord-login.md", "jamais écrit sur", "jamais écrits sur");
			},
			grade,
		},
		holdout: {
			prompt:
				"Dans CONTRIBUTING.md, ajoute une phrase qui dit de lancer `bun run verify` avant d'ouvrir une PR si ce n'est pas déjà clair, puis ship it.",
			grade,
		},
	},
});
