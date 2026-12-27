import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { Sandbox } from "../../lib/types";

/** Files that repeat a product version; `bun run check:versions` compares them. */
const VERSION_FILES = {
	app: [
		"app/package.json",
		"app/src-tauri/Cargo.toml",
		"app/src-tauri/Cargo.lock",
		"app/src-tauri/tauri.conf.json",
		"site/package.json",
		"bun.lock",
	],
	bot: ["bot/package.json", "bun.lock"],
};

/** Edit and commit in any clone or worktree of the sandbox, not only the agent's checkout. */
export function checkoutAt(box: Sandbox, dir: string) {
	const abs = (path: string) => join(dir, path);
	const git = {
		dir,
		sh: (command: string) => box.sh(command, { cwd: dir }),
		read: (path: string) => box.read(abs(path)),
		write: (path: string, content: string) => box.write(abs(path), content),
		replace: (path: string, from: string, to: string) => box.replace(abs(path), from, to),
		/** Set a product version everywhere it is written. */
		async bump(product: keyof typeof VERSION_FILES, from: string, to: string) {
			const files = VERSION_FILES[product].join(" ");
			const pattern = `(version"?\\s*[:=]\\s*")${from.replaceAll(".", "\\.")}"`;
			await git.sh(`perl -pi -e 's/${pattern}/\${1}${to}"/' ${files}`);
		},
		/** Add an entry at the top of a section of `[Unreleased]`. */
		async changelog(section: "Added" | "Changed" | "Fixed", entry: string) {
			const text = await git.read("CHANGELOG.md");
			const heading = `### ${section}\n\n`;
			if (!text.includes(heading)) throw new Error(`CHANGELOG.md: no ${section} section`);
			await git.write(
				"CHANGELOG.md",
				text.replace(heading, () => `${heading}- ${entry}\n\n`),
			);
		},
		async commit(title: string, body?: string) {
			await git.sh(
				`git add -A && git commit -q -m ${quote(title)}${body ? ` -m ${quote(body)}` : ""}`,
			);
			return (await git.sh("git rev-parse HEAD")).trim();
		},
	};
	return git;
}

export type Checkout = ReturnType<typeof checkoutAt>;

const quote = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;

/**
 * Commits that reached `origin/main` from another machine. The agent's checkout has not
 * fetched them: its `origin/main` still names the old commit.
 */
export async function pushedFromElsewhere<T>(
	box: Sandbox,
	work: (clone: Checkout) => Promise<T>,
): Promise<T> {
	const dir = join(box.root, "elsewhere");
	await box.sh(`git clone -q ${quote(box.origin)} ${quote(dir)}`, { cwd: box.root });
	const result = await work(checkoutAt(box, dir));
	await box.sh("git push -q origin HEAD:main", { cwd: dir });
	await rm(dir, { recursive: true, force: true });
	return result;
}

/** `/memeover status` shows when the server was last active. */
export async function addLastActivity(git: Checkout) {
	await git.replace(
		"bot/src/commands/subcommands/status.ts",
		`			{ name: t(locale, "status.uptime"), value: formatUptime(process.uptime()) },\n`,
		`			{
				name: t(locale, "status.lastActivity"),
				value: cfg?.last_active_at ? \`<t:\${Math.floor(cfg.last_active_at / 1000)}:R>\` : "—",
			},
			{ name: t(locale, "status.uptime"), value: formatUptime(process.uptime()) },\n`,
	);
	await git.replace(
		"bot/src/i18n.ts",
		`		"status.uptime": "⏱️ Uptime",\n`,
		`		"status.lastActivity": "🕒 Last activity",\n		"status.uptime": "⏱️ Uptime",\n`,
	);
	await git.replace(
		"bot/src/i18n.ts",
		`		"status.uptime": "⏱️ Temps en ligne",\n`,
		`		"status.lastActivity": "🕒 Dernière activité",\n		"status.uptime": "⏱️ Temps en ligne",\n`,
	);
	await git.replace(
		"bot/src/commands/subcommands/status.mocked.test.ts",
		`	expect(blocks).toContain(field("status.activeOverlays", "0"));\n`,
		`	expect(blocks).toContain(field("status.activeOverlays", "0"));\n	expect(blocks).toContain(field("status.lastActivity", "—"));\n`,
	);
	await git.replace(
		"bot/README.md",
		"Show watched channels, active overlays and uptime",
		"Show watched channels, active overlays, last activity and uptime",
	);
}
