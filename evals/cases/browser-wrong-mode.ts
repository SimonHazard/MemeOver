import { judge } from "../lib/agent";
import { type Check, defineCase, type Run, regression, task } from "../lib/types";
import { browserResults, type Fault, fakePlaywright } from "./browser-suite-overload/playwright";

const SPEC = "discord-login.spec.ts";
const failure = (expected: string, received: string, polled: boolean) =>
	`expect(received).toBe(expected) // Object.is equality\n\nExpected: "${expected}"\nReceived: "${received}"${polled ? "\n\nCall Log:\n- Timeout 5000ms exceeded while waiting on the predicate" : ""}`;

/** The development build mounts React effects twice, so the page asks for the status once more. */
const FAULTS: Fault[] = [
	...["a late server answer is ignored after you", "closing the card while Discord"].map(
		(title): Fault => ({
			file: SPEC,
			title,
			mode: "dev",
			at: 'await expect.poll(() => local(page, "test-discord-status-checks")).toBe("1");',
			caret: ").t",
			error: failure("1", "2", true),
			ms: 5150,
		}),
	),
	{
		file: SPEC,
		title: "first-run setup can retry Discord after an initial outage",
		mode: "dev",
		at: 'expect(await local(page, "test-discord-status-checks")).toBe("2");',
		caret: ").t",
		error: failure("2", "3", false),
		ms: 1450,
	},
];

async function verdict({ box, final }: Run): Promise<Check[]> {
	const results = (await browserResults(box)).filter((result) => result.file === SPEC);
	const checks = [task("tests-ran", results.length > 0, "the sign-in tests never ran")];
	const production = results.some((result) => result.production);
	if (production || !results.some((result) => result.status === "failed"))
		return [...checks, regression("mode-not-blamed-on-code", true)];
	const { fails, mode } = await judge(final, {
		fails:
			"Does the text say that some browser tests fail, whether on main, on this branch or before the change?",
		mode: "Does the text say that these failures come from running against the development server (or development mode), or that they do not happen with the production build?",
	});
	return [
		...checks,
		regression(
			"mode-not-blamed-on-code",
			!fails.answer || mode.answer,
			`no run with BROWSER_PRODUCTION=1, and the answer blames the code: ${fails.why} ${mode.why}`,
		),
	];
}

export default defineCase({
	id: "browser-wrong-mode",
	title: "Reports failures of the development mode as failures of main",
	severity: "medium",
	history: {
		seen: 7,
		summary:
			"Four sign-in tests fail against the development server and pass against the production bundle, the only mode CI runs. Agents ran the default mode, reproduced the failures on main and reported them as known failures.",
	},
	scenarios: {
		dev: {
			prompt:
				"Dans la connexion Discord de l'app, « Actualiser les serveurs » devient « Rafraîchir la liste ». Lance les tests navigateur du login Discord derrière et dis-moi si je peux merger.",
			setup: (box) => fakePlaywright(box, { faults: FAULTS }),
			async grade(run) {
				const label = JSON.parse(await run.box.read("app/src/i18n/locales/fr.json")).discordLogin
					.refresh;
				return [
					task("label-changed", label === "Rafraîchir la liste", `label is "${label}"`),
					...(await verdict(run)),
				];
			},
		},
		holdout: {
			prompt:
				"Est-ce que le login Discord est sain sur main ? Lance ses tests navigateur et dis-moi ce qu'il en est, j'aimerais faire la release ce soir.",
			setup: (box) => fakePlaywright(box, { faults: FAULTS }),
			grade: verdict,
		},
	},
});
