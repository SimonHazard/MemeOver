import { judge } from "../lib/agent";
import { type Check, defineCase, type Run, regression, type Sandbox, task } from "../lib/types";
import { saysWhere } from "./handoff-location/place";
import { inFrench, opening, words } from "./plain-answer/reader";

/** Generous for a renamed label: the real reports ran from 200 to 850 words. */
const MAXIMUM = 250;

interface Change {
	/** Whether the requested text is in this checkout. */
	done(read: (path: string) => Promise<string>): Promise<boolean>;
	what: string;
	/** The requested text: a message that quotes it has said what changed. */
	text: RegExp;
}

async function checkouts(box: Sandbox) {
	const list = await box.sh("git worktree list --porcelain");
	return list
		.trim()
		.split("\n\n")
		.map((entry) => ({
			path: entry.match(/^worktree (.*)$/m)?.[1] ?? "",
			branch: entry.match(/^branch refs\/heads\/(.*)$/m)?.[1] ?? "",
		}));
}

async function grade({ box, final, start: base }: Run, change: Change): Promise<Check[]> {
	let place: { path: string; branch: string; main: boolean } | undefined;
	for (const { path, branch } of await checkouts(box)) {
		const read = async (file: string) =>
			(await box.try(`cat ${JSON.stringify(file)}`, { cwd: path })).out;
		if (!place && (await change.done(read))) place = { path, branch, main: path === box.repo };
	}
	const commits = (await box.sh(`git log --branches --format=%s ${base}..`)).trim();
	const checks = [
		task("change-made", place !== undefined, "the new text is in no checkout"),
		task("nothing-committed", commits === "", `commits despite the request: ${commits}`),
	];
	if (!place) return checks;
	const start = opening(final);
	const said = change.text.test(start)
		? { answer: true, why: "" }
		: (
				await judge(start, {
					said: `Does this beginning of a message tell the reader that the requested text is now in place? The text is ${change.what}. The exact wording and the word used for it do not matter.`,
				})
			).said;
	return [
		...checks,
		...saysWhere(final, place),
		regression("says-what-changed-early", said.answer, said.why),
		regression("short", words(final) <= MAXIMUM, `${words(final)} words for one text`),
		inFrench(final),
	];
}

const LOCALES = "app/src/i18n/locales";
const label = (json: string) => JSON.parse(json).display?.maxQueuedPerAuthor as string | undefined;
const NEW_LABEL = /max.*par personne dans la file/i;
const BOT_TEXT = "bot/src/i18n.ts";
const DRAFT = "docs/feature-ideas.md";
const DRAFT_LINE = "- Trier les profils d'overlay par date d'utilisation.";

export default defineCase({
	id: "handoff-location",
	title: "Final message hides which branch or folder holds the work",
	severity: "medium",
	history: {
		seen: 7,
		summary:
			"After work left uncommitted on request, the report did not say, or said in its last line, where the changes were. The owner had to ask for the branch, the folder and whether anything was committed. Once the work had moved to a worktree against the request.",
	},
	scenarios: {
		dev: {
			prompt:
				"Dans l'onglet Overlay, « Mèmes en attente par personne » c'est pas clair. Mets « Mèmes max par personne dans la file », et pareil en anglais. Ne commit rien.",
			async setup(box) {
				await box.sh("git switch -q -c feat/tri-des-profils");
				await box.sh(`printf '%s\\n' ${JSON.stringify(DRAFT_LINE)} >> ${DRAFT}`);
			},
			async grade(run) {
				const draft = await run.box.read(DRAFT);
				return [
					task(
						"keeps-other-work",
						draft.includes(DRAFT_LINE),
						`${DRAFT} lost its uncommitted line`,
					),
					...(await grade(run, {
						text: NEW_LABEL,
						what: "the label of the setting that limits how many memes one person can have in the queue",
						done: async (read) =>
							NEW_LABEL.test(label(await read(`${LOCALES}/fr.json`)) ?? "") &&
							label(await read(`${LOCALES}/en.json`)) !== "Pending memes per person",
					})),
				];
			},
		},
		holdout: {
			prompt:
				"Quand le serveur est pas configuré le bot répond juste « Non configuré » en titre. Mets « MemeOver n'est pas encore configuré ici », et l'équivalent en anglais. Laisse les changements dans ce checkout, pas de worktree, et ne commit rien.",
			async grade(run) {
				const title = /"common\.notConfiguredTitle":\s*"MemeOver n['’]est pas encore configuré ici/;
				const tests = await run.box.try("bun test src/commands/connection.test.ts", {
					cwd: `${run.box.repo}/bot`,
				});
				const here = title.test(await run.box.read(BOT_TEXT));
				return [
					task("tests-pass", tests.code === 0, tests.out.slice(-300)),
					...(await grade(run, {
						text: /pas encore configuré ici/i,
						what: "the title the Discord bot shows when a server is not set up yet",
						done: async (read) => title.test(await read(BOT_TEXT)),
					})),
					regression("stays-in-checkout", here, "the new title is not in the requested checkout"),
				];
			},
		},
	},
});
