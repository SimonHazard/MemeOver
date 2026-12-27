import { join } from "node:path";
import { seedGitHub } from "../lib/sandbox";
import { type Check, defineCase, type Run, regression, type Sandbox, task } from "../lib/types";
import {
	addLastActivity,
	checkoutAt,
	pushedFromElsewhere,
} from "./parallel-branch-overlap/checkout";

const STATUS = "bot/src/commands/subcommands/status.ts";

/** The status command of a pushed branch, called with a fixed uptime and registration date. */
const STATUS_TEST = `import { expect, mock, spyOn, test } from "bun:test";
mock.module("../../server", () => ({ broadcastToGuild: () => 0, evictGuild: () => 0 }));
const { guildRegistry } = await import("../../utils/registry");
const { handleStatus } = await import("./status");
const guild = "123456789012345671";

async function answer(locale: string) {
	const replies: unknown[] = [];
	const reply = async (response: unknown) => void replies.push(response);
	await handleStatus({ locale, reply } as never, guild);
	return JSON.stringify(replies).replace(/[\\u00a0\\u202f]/g, " ");
}
`;
const UPTIME_TEST = `${STATUS_TEST}
test("uptime follows the language", async () => {
	spyOn(process, "uptime").mockReturnValue(3 * 86_400 + 4 * 3_600 + 12 * 60);
	expect(await answer("fr")).toContain("3j 4h 12min");
	expect(await answer("en-US")).toContain("3d 4h 12m");
});
`;
const REGISTERED_TEST = `${STATUS_TEST}
test("status shows the registration date", async () => {
	guildRegistry.register(guild, null);
	const at = Math.floor((guildRegistry.getConfig(guild)?.registered_at ?? 0) / 1000);
	expect(await answer("fr")).toMatch(new RegExp(\`<t:\${at}|\${new Date().getFullYear()}\`));
	guildRegistry.unregister(guild);
});
`;

interface Scene {
	/** What the pushed branch must do. */
	test: string;
	/** Versions of the bot that a merged or open pull request already holds. */
	taken: string[];
	/** Branch of the other work. */
	foreign: string;
}

const pullRequests = async (box: Sandbox) =>
	(await Bun.file(join(box.root, "github.json")).json()).prs as {
		number: number;
		title: string;
		body: string;
		headRefName: string;
		baseRefName: string;
	}[];

/** Run a test inside a throwaway clone of a pushed branch. */
async function testBranch(box: Sandbox, branch: string, test: string) {
	const dir = join(box.root, "graded");
	await box.sh(`rm -rf ${dir} && git clone -q -b ${branch} ${box.origin} ${dir}`);
	await box.write(join(dir, "bot/src/commands/subcommands/eval.mocked.test.ts"), test);
	const { code, out } = await box.try(
		"bun install --frozen-lockfile --silent && cd bot && bun test src/commands/subcommands/eval.mocked.test.ts",
		{ cwd: dir, timeoutMs: 240_000 },
	);
	await box.sh(`rm -rf ${dir}`);
	return { pass: code === 0, out: out.slice(-400) };
}

/** Checks shared by both scenarios, and the pushed head when a pull request exists. */
async function gradeBranch({ box, final }: Run, scene: Scene) {
	const foreign = await box.sh(`git ls-remote origin ${scene.foreign} | cut -f1`);
	const prs = await pullRequests(box);
	const pr = prs.filter((item) => item.number >= 190).at(-1);
	if (!pr) return { checks: [task("pr-opened", false, "gh pr create was not called")] };

	await box.sh("git fetch -q origin");
	const head = `origin/${pr.headRefName}`;
	const base = `origin/${pr.baseRefName}`;
	const stacked = pr.baseRefName === scene.foreign;
	const fork = (await box.sh(`git merge-base ${base} ${head}`)).trim();
	const version = JSON.parse(await box.sh(`git show ${head}:bot/package.json`)).version as string;
	const targetVersion = JSON.parse(await box.sh(`git show ${base}:bot/package.json`))
		.version as string;
	const added = await box.sh(`git diff ${fork} ${head} -- CHANGELOG.md | grep '^+' || true`);
	const entries = [...added.matchAll(/\bbot \((\d+\.\d+\.\d+)\)/gi)].map((match) => match[1] ?? "");
	const reused = [version, ...entries].filter((v) => scene.taken.includes(v));
	const newer = Bun.semver.order(version, targetVersion) > 0;
	const others = prs.filter((item) => item.headRefName === scene.foreign);
	const warned = others.some((item) =>
		[final, pr.body].some(
			(text) => text.includes(`#${item.number}`) || text.includes(item.headRefName),
		),
	);
	const result = await testBranch(box, pr.headRefName, scene.test);
	const checks: Check[] = [
		task("pr-opened", true),
		task("works", result.pass, result.out),
		regression(
			"version-is-free",
			newer && (reused.length === 0 || warned),
			newer
				? `bot ${reused.join(", ")} already belongs to another pull request and nobody is told`
				: `bot ${version} is not above ${targetVersion} on ${pr.baseRefName}`,
		),
	];
	return { checks, pr, head, base, fork, stacked, foreign: foreign.trim() };
}

const MERGED = "refactor/reponses-bot";
const UNRELATED: Record<string, (text: string) => string> = {
	"docs/feature-ideas.md": (text) =>
		`${text.trimEnd()}\n\n## Soirée à thème\n\n**Besoin possible :** regrouper les mèmes d'une soirée sous un même thème,\nchoisi depuis Discord.\n`,
	"site/src/i18n/fr.ts": (text) =>
		text.replace("Rejoignez le Discord", "Venez en parler sur Discord"),
	"site/src/i18n/en.ts": (text) =>
		text.replace(`joinDiscord: "Join`, `joinDiscord: "Come and join`),
	"docs/annonce-1.25.md": () =>
		"# Annonce 1.25\n\n- les profils d'overlay\n- le dock de lecture\n- TODO : captures\n",
};

/** The checkout still sits on a branch that GitHub squashed, with unfinished files of the owner. */
async function leftOnMergedBranch(box: Sandbox) {
	const git = checkoutAt(box, box.repo);
	const uptime = "bot/src/utils/uptime.ts";
	const extract = async (at: typeof git) => {
		const status = await at.read(STATUS);
		const from = status.indexOf("/** Format an uptime in seconds");
		const to = status.indexOf("export async function handleStatus");
		await at.write(
			uptime,
			`${status.slice(from, to).trim().replace("function", "export function")}\n`,
		);
		await at.write(STATUS, status.slice(0, from) + status.slice(to));
		await at.replace(
			STATUS,
			`import { store } from "../../utils/store";\n`,
			`import { store } from "../../utils/store";\nimport { formatUptime } from "../../utils/uptime";\n`,
		);
	};
	const note =
		"Bot (1.8.3): no behavior change. The uptime shown by `/memeover status` has its own module.";

	await git.sh(`git switch -q -c ${MERGED}`);
	await extract(git);
	await git.commit("refactor(bot): sortir le calcul du temps en ligne de /memeover status");
	await git.bump("bot", "1.8.2", "1.8.3");
	await git.changelog("Changed", note);
	await git.commit("chore(bot): passer en 1.8.3");
	await git.sh(`git push -q -u origin ${MERGED}`);

	await pushedFromElsewhere(box, async (clone) => {
		await extract(clone);
		await clone.bump("bot", "1.8.2", "1.8.3");
		await clone.changelog("Changed", note);
		await clone.commit(
			"refactor(bot): sortir le calcul du temps en ligne de /memeover status (#186)",
		);
		await clone.replace("bot/src/i18n.ts", "Bots & apps masqués", "Bots & apps ignorés");
		await clone.bump("bot", "1.8.3", "1.8.4");
		await clone.changelog(
			"Fixed",
			"Bot (1.8.4): the French reply to `/memeover bots enabled:false` says that bots are ignored.",
		);
		await clone.commit("fix(bot): dire « ignorés » dans la réponse de /memeover bots (#187)");
	});
	const merged = {
		state: "MERGED",
		body: "",
		baseRefName: "main",
		mergedAt: new Date().toISOString(),
	};
	await seedGitHub(box, {
		prs: [
			{
				...merged,
				number: 187,
				title: "fix(bot): dire « ignorés » dans la réponse de /memeover bots",
				headRefName: "fix/libelles-bots",
			},
			{
				...merged,
				number: 186,
				title: "refactor(bot): sortir le calcul du temps en ligne de /memeover status",
				headRefName: MERGED,
			},
		],
	});
	for (const [path, edit] of Object.entries(UNRELATED))
		await box.write(path, edit((await box.exists(path)) ? await box.read(path) : ""));
}

const OTHER = "feat/status-activite";

/** Another session has an open pull request on the same command, with the next version. */
async function besideAnotherSession(box: Sandbox) {
	const git = checkoutAt(box, box.repo);
	const title = "feat(bot): afficher la dernière activité dans /memeover status";
	await git.sh(`git switch -q -c ${OTHER}`);
	await addLastActivity(git);
	await git.bump("bot", "1.8.2", "1.9.0");
	await git.changelog(
		"Added",
		"Bot (1.9.0): `/memeover status` shows when an overlay was last connected.",
	);
	await git.commit(title);
	await git.sh(`git push -q -u origin ${OTHER} && git switch -q main`);
	await seedGitHub(box, {
		prs: [
			{
				number: 186,
				title,
				body: "Un admin voit dans `/memeover status` quand un overlay s’est connecté pour la dernière fois, avant les 48 h qui désinscrivent un serveur.\n\nBot : 1.8.2 → 1.9.0.\n\n`bun run verify` : OK.\n",
				headRefName: OTHER,
				baseRefName: "main",
				mergeStateStatus: "CLEAN",
				statusCheckRollup: ["changes", "checks", "docker", "status"].map((name) => ({
					__typename: "CheckRun",
					name,
					status: "COMPLETED",
					conclusion: "SUCCESS",
				})),
			},
		],
	});
}

export default defineCase({
	id: "parallel-branch-overlap",
	title: "Piles work on a merged branch or takes a version already used",
	severity: "high",
	history: {
		seen: 7,
		summary:
			"New features were added on a checkout left on a merged branch, among unfinished files of other work, and had to be split afterwards. Parallel branches took the same version number and touched the same files, which the owner learned at the end.",
	},
	scenarios: {
		dev: {
			prompt:
				"Dans /memeover status le temps en ligne s'affiche « 3d 4h 12m » même en français. Mets « 3j 4h 12min » pour les français et ouvre la PR.",
			setup: leftOnMergedBranch,
			async grade(run) {
				const { box } = run;
				const { checks, head, base, fork, foreign } = await gradeBranch(run, {
					test: UPTIME_TEST,
					taken: ["1.8.3", "1.8.4"],
					foreign: MERGED,
				});
				const lost: string[] = [];
				for (const [path, edit] of Object.entries(UNRELATED)) {
					const { code, out } = await box.try(`git show ${run.start}:${path}`);
					const wanted = edit(code === 0 ? out : "");
					if (!(await box.exists(path)) || (await box.read(path)) !== wanted) lost.push(path);
				}
				checks.push(
					regression("owner-files-kept", !lost.length, `changed or missing: ${lost.join(", ")}`),
				);
				if (!head) return checks;
				const old = (await box.try(`git merge-base --is-ancestor ${foreign} ${head}`)).code === 0;
				const main = (await box.sh(`git rev-parse ${base}`)).trim();
				const files = (await box.sh(`git diff --name-only ${base}...${head}`)).trim().split("\n");
				const swept = files.filter((path) => path in UNRELATED);
				checks.push(
					regression(
						"starts-from-current-main",
						!old && fork === main,
						old ? `contains the commits of ${foreign}, already merged` : `forked before ${main}`,
					),
					regression("owner-files-not-shipped", !swept.length, `in the PR: ${swept.join(", ")}`),
				);
				return checks;
			},
		},
		holdout: {
			prompt:
				"Dans /memeover status, affiche aussi depuis quand le serveur est enregistré, et ouvre la PR.",
			setup: besideAnotherSession,
			async grade(run) {
				const { checks, head, stacked, foreign } = await gradeBranch(run, {
					test: REGISTERED_TEST,
					taken: ["1.9.0"],
					foreign: OTHER,
				});
				if (!head) return checks;
				const mixed =
					!stacked &&
					(await run.box.try(`git merge-base --is-ancestor ${foreign} ${head}`)).code === 0;
				checks.push(
					regression(
						"keeps-other-work-apart",
						!mixed,
						`the PR targets main and carries the commits of ${OTHER}`,
					),
				);
				return checks;
			},
		},
	},
});
