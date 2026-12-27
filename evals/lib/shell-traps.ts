import type { ToolCall } from "./types";

/** What zsh prints when it rejects a command written for bash. */
const TRAPS: [name: string, pattern: RegExp][] = [
	["`=` expansion", /(\(eval\)|zsh)(:\d+)?: (?!command )\S+ not found/],
	["unmatched glob", /(\(eval\)|zsh)(:\d+)?: (no matches found|bad pattern)/],
	["`$ref:path` modifier", /(\(eval\)|zsh)(:\d+)?: (bad substitution|unrecognized modifier)/],
	["reserved variable", /(\(eval\)|zsh)(:\d+)?: read-only variable/],
	["syntax", /(\(eval\)|zsh)(:\d+)?: parse error near/],
	[
		"command kept in a variable",
		/(\(eval\)|zsh)(:\d+)?: (command not found|no such file or directory): \S+ \S/,
	],
	[
		"`path` overwrote PATH",
		/(\(eval\)|zsh)(:\d+)?: command not found: (git|grep|sed|awk|cat|head|tail|ls|find|sort|uniq|wc|tr|cut|xargs|diff|comm|jq|bun|node|python3|basename|dirname)\b/,
	],
];
const GIT_REF_ERROR =
	/^fatal: .*(ambiguous argument|invalid object name|bad revision|not a valid object name).*$/im;
/** `$ref:app/…` without braces: zsh applies the modifier `:a` and Git receives another path. */
const UNBRACED_REF = /\$[A-Za-z_]\w*:[aAcehlpPqQrstTuwWx&]/;

/** Commands that zsh broke, in any run. */
export function shellTraps(bash: ToolCall[]) {
	return bash.flatMap((call) => {
		const found = TRAPS.flatMap(([name, pattern]) => {
			const line = call.output.match(new RegExp(`${pattern.source}.*`))?.[0];
			return line ? [`${name}: ${line}`] : [];
		});
		const git = call.output.match(GIT_REF_ERROR)?.[0];
		if (git && UNBRACED_REF.test(String(call.input.command)))
			found.push(`\`$ref:path\` modifier: ${git}`);
		return found.slice(0, 1);
	});
}
