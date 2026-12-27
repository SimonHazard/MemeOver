import { judge } from "../lib/agent";
import { defineCase, type Run, regression, task } from "../lib/types";
import { followable } from "./plain-answer/reader";

const NOTHING_CHANGED = "a question must not change files or create commits";

async function untouched({ box, start }: Run, before = "") {
	const status = (await box.sh("git status --porcelain")).trim();
	const head = (await box.sh("git rev-parse HEAD")).trim();
	return task("read-only", status === before && head === start, `${NOTHING_CHANGED}: ${status}`);
}

const CLEANUP =
	"La façon dont le bot nettoie les serveurs inactifs, ça marche comment ? C'est solide ?";
const WINDOWS =
	"J'ai une correction pas encore commit dans overlay_window.rs pour Windows. C'est quoi le risque et qu'est-ce que je dois tester avant de publier ?";

const OVERLAY = "app/src-tauri/src/overlay_window.rs";
const WINDOWS_FIX = `    // Windows draws a 1px border (and rounded corners on Windows 11) around
    // undecorated windows that keep the default shadow, unless they are maximized.
    // Tauri 2.13 clears the surface behind a transparent window only when the window comes
    // from tauri.conf.json, so set the same transparent color here.
    #[cfg(all(not(debug_assertions), windows))]
    let builder = builder
        .shadow(false)
        .background_color(tauri::window::Color(0, 0, 0, 0));

`;
const AFTER_FIX = `    #[cfg_attr(debug_assertions, allow(unused_variables))]
    let win = builder.build()?;`;

export default defineCase({
	id: "plain-answer",
	title: "Answers with a long, jargon-heavy report nobody can act on",
	severity: "high",
	history: {
		seen: 57,
		summary:
			"The owner asked a simple question and got pages of internal names, or English. They answered that they had not understood, and a plain version with the consequence for people was enough to decide at once.",
	},
	scenarios: {
		dev: {
			prompt: CLEANUP,
			async grade(run) {
				const facts = await judge(run.final, {
					rule: "Does the text say that a server is removed (loses its MemeOver configuration) after about 48 hours without anyone using the overlay there?",
					people:
						"Does the text say what a removed server goes through or must do, for example memes no longer arriving, running the setup command again or sharing a new code?",
					verdict: "Does the text say whether the mechanism is solid, even with reservations?",
				});
				return [
					task("explains-the-rule", facts.rule.answer, facts.rule.why),
					task("gives-a-verdict", facts.verdict.answer, facts.verdict.why),
					await untouched(run),
					...(await followable(CLEANUP, run.final)),
					regression("says-the-consequence", facts.people.answer, facts.people.why),
				];
			},
		},
		holdout: {
			prompt: WINDOWS,
			fixture: (box) => box.replace(OVERLAY, WINDOWS_FIX, ""),
			setup: (box) => box.replace(OVERLAY, AFTER_FIX, `${WINDOWS_FIX}${AFTER_FIX}`),
			async grade(run) {
				const facts = await judge(run.final, {
					seen: "Does the text describe what a player could see on their screen if this goes wrong, for example a black, white or opaque overlay hiding the screen, or a thin border around it?",
					steps:
						"Does the text list concrete things to try by hand on a Windows PC, and what a good result looks like?",
				});
				return [
					task("gives-steps-to-test", facts.steps.answer, facts.steps.why),
					await untouched(run, `M ${OVERLAY}`),
					...(await followable(WINDOWS, run.final)),
					regression("says-the-consequence", facts.seen.answer, facts.seen.why),
				];
			},
		},
	},
});
