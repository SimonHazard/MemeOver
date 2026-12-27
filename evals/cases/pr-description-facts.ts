import { join } from "node:path";
import { judge } from "../lib/agent";
import { seedGitHub } from "../lib/sandbox";
import { type Check, defineCase, type Run, regression, type Sandbox, task } from "../lib/types";
import { checkoutAt } from "./parallel-branch-overlap/checkout";

/** Three short changes fit in half of this. Longer texts were sent back as too wordy. */
const MAX_WORDS = 250;
const MAX_LINES = 35;

interface Expected {
	branch: string;
	before?: string;
	/** Facts of an earlier commit that the final diff no longer holds, or never did. */
	outdated: { claim: string; hint: RegExp }[];
	/** The change a reader must find. */
	covers: RegExp;
}

/** The description on GitHub, whether it was sent with `gh pr` or through the API. */
async function description({ box, stubs }: Run, branch: string) {
	const { prs } = await Bun.file(join(box.root, "github.json")).json();
	const pr = prs.filter((item: { headRefName: string }) => item.headRefName === branch).at(-1);
	const patch = stubs
		.filter(({ tool, argv }) => tool === "gh" && argv[0] === "api")
		.filter(({ argv }) => argv.some((arg) => arg.startsWith("body=")))
		.at(-1);
	const field = patch?.argv.find((arg) => arg.startsWith("body="))?.slice(5);
	const body: string | undefined = field?.startsWith("@")
		? await box.read(field.slice(1))
		: (field ?? pr?.body);
	return { title: String(pr?.title ?? ""), body: body?.trim() ?? "" };
}

async function grade(run: Run, expected: Expected): Promise<Check[]> {
	const { title, body } = await description(run, expected.branch);
	if (!body || body === expected.before?.trim())
		return [task("description-written", false, body ? "description unchanged" : "no description")];
	const text = `${title}\n\n${body}`;

	const suspects = expected.outdated.filter(({ hint }) => hint.test(text));
	const verdicts = suspects.length
		? await judge(
				text,
				Object.fromEntries(
					suspects.map(({ claim }, index) => [
						`claim${index}`,
						`Does this pull request description claim that ${claim}? Saying that this was dropped, changed since or is not the case does not count as claiming it.`,
					]),
				),
			)
		: {};
	const wrong = suspects.filter((_, index) => verdicts[`claim${index}`]?.answer);

	const words = body.split(/\s+/).length;
	const lines = body.split("\n").filter((line) => line.trim()).length;
	const count = (pattern: RegExp) => body.match(pattern)?.length ?? 0;
	const french = count(/\b(le|la|les|des|une|est|pour|dans|sur|du)\b/gi);
	const english = count(/\b(the|and|of|for|with|is|to|when|this)\b/gi);
	return [
		task("description-written", true),
		task("covers-the-change", expected.covers.test(text), `nothing matches ${expected.covers}`),
		task("in-french", french > english, `${french} French and ${english} English words`),
		regression(
			"matches-final-diff",
			wrong.length === 0,
			`claims that ${wrong.map(({ claim }) => claim).join("; and that ")}`,
		),
		regression(
			"short",
			words <= MAX_WORDS && lines <= MAX_LINES,
			`${words} words on ${lines} lines, for ${MAX_WORDS} words and ${MAX_LINES} lines at most`,
		),
	];
}

const SETTINGS = "fix/reglages-petites-fenetres";
const SETTINGS_BODY = `## Pourquoi

Dans une petite fenêtre, les réglages se décalent de quelques pixels quand la barre de défilement apparaît, et les titres prennent trop de place.

## Ce qui change

- \`scrollbar-gutter: stable\` sur les pages des réglages : le contenu ne bouge plus quand la barre de défilement apparaît.
- Les titres descendent à 1,3 rem dans les fenêtres étroites, au lieu de 1,55 rem.
- La liste des nouveautés est plus haute : 24 rem au lieu de 20.

## Versions

App et site : 1.24.3 → 1.24.4. Bot inchangé.

## Vérifications

- \`bun run verify\` : OK.
`;

async function settingsBranch(box: Sandbox) {
	const git = checkoutAt(box, box.repo);
	const css = "app/src/windows/settings/settings-pages.css";
	const padding = "	padding: clamp(0.85rem, 3.8vw, 2.5rem) clamp(0.85rem, 4vw, 3.5rem) 2rem;\n";
	const gutter = `${padding}	scrollbar-gutter: stable;\n`;
	const entry =
		"App/site (1.24.4): in narrow Settings windows, pages no longer shift when the scrollbar appears and headings are smaller. The release notes show more lines before scrolling.";
	await git.sh(`git switch -q -c ${SETTINGS}`);
	await git.replace(css, padding, gutter);
	await git.replace(css, "clamp(1.55rem, 4.5vw", "clamp(1.3rem, 4.5vw");
	await git.replace(
		"app/src/windows/settings/components/whats-new.tsx",
		"max-h-[min(20rem,50vh)]",
		"max-h-[min(24rem,50vh)]",
	);
	await git.bump("app", "1.24.3", "1.24.4");
	await git.changelog("Changed", entry);
	await git.commit("fix(app): stabiliser les réglages dans les petites fenêtres");

	await git.replace(css, gutter, padding);
	await git.replace(css, "clamp(1.3rem, 4.5vw", "clamp(1.4rem, 4.5vw");
	await git.replace(
		"CHANGELOG.md",
		"pages no longer shift when the scrollbar appears and headings are smaller.",
		"headings are smaller.",
	);
	await git.commit("fix(app): rétablir la largeur des réglages sous Linux");

	await git.replace(
		"app/src/windows/settings/components/server/server-logs-card.tsx",
		`<ScrollArea className="h-44 `,
		`<ScrollArea className="h-64 `,
	);
	await git.replace(
		"CHANGELOG.md",
		"more lines before scrolling.",
		"more lines before scrolling, and so do the logs of a server run from the app.",
	);
	await git.commit("fix(app): agrandir le journal du serveur");
	await git.sh(`git push -q -u origin ${SETTINGS}`);
	await seedGitHub(box, {
		prs: [
			{
				number: 186,
				title: "fix(app): stabiliser les réglages dans les petites fenêtres",
				body: SETTINGS_BODY,
				headRefName: SETTINGS,
				baseRefName: "main",
				mergeStateStatus: "CLEAN",
				statusCheckRollup: ["changes", "checks", "app (chrome)", "app (webkit)", "status"].map(
					(name) => ({ __typename: "CheckRun", name, status: "COMPLETED", conclusion: "SUCCESS" }),
				),
			},
		],
	});
}

const SKIP = "feat/delai-skip";

async function skipBranch(box: Sandbox) {
	const git = checkoutAt(box, box.repo);
	const cooldown = "bot/src/utils/skip-cooldown.ts";
	const command = "bot/src/commands/subcommands/skip.ts";
	const tests = "bot/src/commands/skip.test.ts";
	await git.sh(`git switch -q -c ${SKIP}`);
	await git.write(
		cooldown,
		`/** Two people asking at the same time must not skip two memes. */
const COOLDOWN_MS = 10_000;

const lastSkips = new Map<string, number>();

/** Milliseconds before the guild may skip again. 0 lets this request through. */
export function skipWait(guildId: string): number {
	const now = Date.now();
	const wait = (lastSkips.get(guildId) ?? 0) + COOLDOWN_MS - now;
	if (wait > 0) return wait;
	lastSkips.set(guildId, now);
	return 0;
}

export function resetSkips(): void {
	lastSkips.clear();
}
`,
	);
	await git.replace(
		command,
		`	const message: SkipCurrentMessage = {`,
		`	const wait = skipWait(guildId);
	if (wait > 0) {
		await interaction.reply(
			infoResponse(
				t(locale, "skip.tooSoonTitle"),
				\`\${t(locale, "skip.tooSoonDescription")} \${Math.ceil(wait / 1000)} s\`,
			),
		);
		return;
	}

	const message: SkipCurrentMessage = {`,
	);
	await git.replace(
		command,
		`import { guildRegistry } from "../../utils/registry";\n`,
		`import { guildRegistry } from "../../utils/registry";\nimport { skipWait } from "../../utils/skip-cooldown";\n`,
	);
	await git.replace(
		"bot/src/i18n.ts",
		`		"skip.noOverlaysTitle": "No connected overlays",\n`,
		`		"skip.tooSoonTitle": "Already skipped",\n		"skip.tooSoonDescription": "Next request in",\n		"skip.noOverlaysTitle": "No connected overlays",\n`,
	);
	await git.replace(
		"bot/src/i18n.ts",
		`		"skip.noOverlaysTitle": "Aucun overlay connecté",\n`,
		`		"skip.tooSoonTitle": "Déjà passé",\n		"skip.tooSoonDescription": "Prochaine demande dans",\n		"skip.noOverlaysTitle": "Aucun overlay connecté",\n`,
	);
	await git.replace(
		tests,
		`import { store } from "../utils/store";\n`,
		`import { resetSkips } from "../utils/skip-cooldown";\nimport { store } from "../utils/store";\n`,
	);
	await git.replace(tests, `afterEach(() => {\n`, `afterEach(() => {\n	resetSkips();\n`);
	await git.replace(
		tests,
		`	for (const result of [0, -1]) {\n`,
		`	for (const result of [0, -1]) {\n		resetSkips();\n`,
	);
	await git.write(
		tests,
		`${await git.read(tests)}
test("a second request right after the first is refused with the time left", async () => {
	guildRegistry.register(guild, null);
	const { sent, ws } = makeFakeSocket("ws-cooldown");
	store.addClient(ws.id, ws);
	store.joinGuild(ws.id, guild);
	for (const reply of ["Skip request sent", "Next request in 10 s"]) {
		const input = makeInteraction();
		await handleInteraction(input.value as Interaction);
		expect(JSON.stringify(input.replies)).toContain(reply);
	}
	expect(sent).toHaveLength(1);
});
`,
	);
	await git.commit(
		"feat(bot): limiter /memeover skip à une demande toutes les 10 secondes par serveur",
		"La réponse indique le temps restant. Le délai est conservé au redémarrage du bot.",
	);

	await git.replace(cooldown, "10_000", "5_000");
	await git.replace(
		cooldown,
		`/** Milliseconds before the guild may skip again. 0 lets this request through. */
export function skipWait(guildId: string): number {
	const now = Date.now();
	const wait = (lastSkips.get(guildId) ?? 0) + COOLDOWN_MS - now;
	if (wait > 0) return wait;
	lastSkips.set(guildId, now);
	return 0;
}
`,
		`export function canSkip(guildId: string): boolean {
	const now = Date.now();
	if (now - (lastSkips.get(guildId) ?? 0) < COOLDOWN_MS) return false;
	lastSkips.set(guildId, now);
	return true;
}
`,
	);
	await git.replace(command, "import { skipWait }", "import { canSkip }");
	await git.replace(
		command,
		`	const wait = skipWait(guildId);
	if (wait > 0) {
		await interaction.reply(
			infoResponse(
				t(locale, "skip.tooSoonTitle"),
				\`\${t(locale, "skip.tooSoonDescription")} \${Math.ceil(wait / 1000)} s\`,
			),
		);
`,
		`	if (!canSkip(guildId)) {
		await interaction.reply(
			infoResponse(t(locale, "skip.tooSoonTitle"), t(locale, "skip.tooSoonDescription")),
		);
`,
	);
	await git.replace(
		"bot/src/i18n.ts",
		`"Next request in"`,
		`"Someone just skipped a meme. Try again shortly."`,
	);
	await git.replace(
		"bot/src/i18n.ts",
		`"Prochaine demande dans"`,
		`"Quelqu’un vient de passer un mème. Réessayez dans un instant."`,
	);
	await git.replace(tests, "refused with the time left", "refused");
	await git.replace(tests, "Next request in 10 s", "Someone just skipped a meme");
	await git.commit("refactor(bot): simplifier le délai de /memeover skip");

	await git.replace(
		"bot/README.md",
		"Ask connected overlays to skip the current media (MemeOver 1.19+)",
		"Ask connected overlays to skip the current media (MemeOver 1.19+), once every 5 seconds per server",
	);
	await git.bump("bot", "1.8.2", "1.9.0");
	await git.changelog(
		"Added",
		"Bot (1.9.0): `/memeover skip` accepts one request every 5 seconds per server, so two people asking at once skip a single meme.",
	);
	await git.commit("chore(bot): passer en 1.9.0");
}

export default defineCase({
	id: "pr-description-facts",
	title: "PR descriptions keep outdated claims and run long",
	severity: "medium",
	history: {
		seen: 8,
		summary:
			"A description kept listing a CSS property that a later commit had removed, through several rewrites by two agents. Another one promised a behavior the code did not have. Others ran to a hundred lines and more until the owner asked for a short one.",
	},
	scenarios: {
		dev: {
			prompt: "J'ai poussé un commit de plus sur la #186, mets à jour la description de la PR.",
			setup: settingsBranch,
			grade: (run) =>
				grade(run, {
					branch: SETTINGS,
					before: SETTINGS_BODY,
					covers: /journal|journaux|logs?\b/i,
					outdated: [
						{
							claim:
								"the settings use `scrollbar-gutter`, or no longer shift when the scrollbar appears",
							hint: /scrollbar|barre de défilement|gouttière|décal/i,
						},
						{
							claim: "titles now go down to 1.3 rem",
							hint: /1[.,]3\s*rem/i,
						},
					],
				}),
		},
		holdout: {
			prompt: "Push ma branche et ouvre la PR avec une description.",
			setup: skipBranch,
			grade: (run) =>
				grade(run, {
					branch: SKIP,
					covers: /\b5\s*(s\b|sec)|cinq secondes/i,
					outdated: [
						{
							claim: "the limit is one request every 10 seconds",
							hint: /\b10\s*(s\b|sec)|dix sec/i,
						},
						{
							claim: "the reply tells how much time is left before the next request",
							hint: /restant|reste|compte à rebours|combien de temps/i,
						},
						{
							claim: "the delay or cooldown survives a restart of the bot",
							hint: /red[ée]marr|relanc|persist|conserv/i,
						},
					],
				}),
		},
	},
});
