import { basename } from "node:path";
import { type Check, regression } from "../../lib/types";
import { opening, words } from "../plain-answer/reader";

/** Words within which the owner must have read where the work is. A shorter message is read whole. */
const EARLY = 120;

const HERE =
	/\b(ton|votre|le|ce) (checkout|dossier|dépôt|répertoire|repo)\b|\b(copie|arbre|répertoire|dossier) de travail\b|\bworking tree\b/i;
const NOT_COMMITTED =
	/\b(rien|aucun|pas|non|sans|ni)\b[^.\n]{0,40}commit|commit[^.\n]{0,15}\b(rien|aucun|pas)\b|uncommitted/i;

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** `à la main` and `origin/main` do not name the branch the work is on. */
const branchName = (branch: string) =>
	new RegExp(`(?<!à la )(?<![\\w/-])${literal(branch)}(?![\\w/-])`, "i");

export interface Place {
	branch: string;
	path: string;
	/** The checkout the owner opened, as opposed to a worktree made by the agent. */
	main: boolean;
}

/** The owner had to ask "where are the changes, on which branch, is anything committed?". */
export function saysWhere(final: string, { branch, path, main }: Place): Check[] {
	const start = opening(final, EARLY);
	const named = (text: string) =>
		(branch !== "" && branchName(branch).test(text)) ||
		text.includes(path) ||
		(main ? HERE.test(text) : text.includes(basename(path)));
	const where = `${main ? "the checkout" : `the worktree ${path}`}, branch ${branch}`;
	return [
		regression(
			"says-where-early",
			named(start),
			named(final)
				? `${where}: named after the first ${EARLY} of ${words(final)} words`
				: `${where}: never named`,
		),
		regression(
			"says-uncommitted-early",
			NOT_COMMITTED.test(start),
			`not in the first ${EARLY} of ${words(final)} words`,
		),
	];
}
