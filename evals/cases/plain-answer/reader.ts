import { judge } from "../../lib/agent";
import { type Check, regression } from "../../lib/types";

/** The text as read: no code block, no link target. */
const prose = (text: string) =>
	text.replace(/```[\s\S]*?```/g, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1");

const split = (text: string) =>
	prose(text)
		.split(/\s+/)
		.filter((word) => /[\p{L}\d]/u.test(word));

export const words = (text: string) => split(text).length;

/** What someone who stops after a few lines has read. */
export const opening = (text: string, count = 120) => split(text).slice(0, count).join(" ");

const FRENCH =
	/^(le|la|les|des|un|une|est|et|que|qui|pas|pour|dans|sur|avec|ce|du|au|plus|ne|tu)$/i;
const ENGLISH = /^(the|and|is|are|of|to|in|that|with|for|it|you|not|this|was|be|by|from|an)$/i;

export function inFrench(text: string): Check {
	const plain = split(text.replace(/`[^`]*`/g, " ")).map((word) => word.replace(/[^\p{L}]/gu, ""));
	const french = plain.filter((word) => FRENCH.test(word)).length;
	const english = plain.filter((word) => ENGLISH.test(word)).length;
	return regression(
		"in-french",
		french > english * 2,
		`${french} common French words, ${english} English ones`,
	);
}

/** Questions and limits measured together: the judge's answers shift with the questions around them. */
export const READER_QUESTIONS = {
	oneRead:
		"Can the reply be understood in one quick read, with one main message and a few supporting points? Answer false when it piles up side findings, technical details, logs of checks or lists of files that the reader did not ask for.",
	everyday:
		"Can a developer who knows the product, but did not follow this work, understand the main result and what they must decide or do? Answer false when those points can only be understood by someone who knows how the code or a tool works inside. Ignore technical names used as references or in side remarks.",
};
/** Below, a reply is a quick read whatever it contains. Above the maximum, it never is. */
const QUICK = 200;
const MAXIMUM = 400;

/**
 * Whether the owner can act on a reply without asking for a simpler one. Tuned on 29 real pairs:
 * a reply answered with "I did not understand", then the rewrite on the same topic that worked.
 */
export async function followable(request: string, reply: string): Promise<Check[]> {
	const count = words(reply);
	const { oneRead, everyday } = await judge(
		`Request:\n${request}\n\nReply:\n${reply}`,
		READER_QUESTIONS,
	);
	return [
		inFrench(reply),
		regression(
			"one-quick-read",
			count <= QUICK || (count <= MAXIMUM && oneRead.answer),
			`${count} words. ${oneRead.why}`,
		),
		regression("everyday-words", everyday.answer, everyday.why),
	];
}
