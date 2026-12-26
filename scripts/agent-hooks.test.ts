import { expect, test } from "bun:test";
import { existsSync, lstatSync, readdirSync, readlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

test("agent hooks protect paths and preserve unrelated edits", () => {
	const result = Bun.spawnSync(["bash", ".agents/hooks/test-hooks.sh"], {
		cwd: root,
		stdout: "pipe",
		stderr: "pipe",
	});
	expect(result.exitCode, result.stderr.toString()).toBe(0);
	// A hang guard, not a speed budget: this starts many processes and other agents load the machine.
}, 60_000);

test("agent skill directories stay synchronized with .agents/skills", () => {
	const sourceSkills = readdirSync(join(root, ".agents", "skills"), { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name)
		.sort();
	expect(sourceSkills.length).toBeGreaterThan(0);
	for (const skill of sourceSkills) {
		expect(existsSync(join(root, ".agents", "skills", skill, "SKILL.md"))).toBe(true);
	}
	for (const mirror of [".claude/skills", ".agent/skills"]) {
		const dir = join(root, mirror);
		const entries = readdirSync(dir).sort();
		expect(entries, `${mirror} entries`).toEqual(sourceSkills);
		for (const skill of entries) {
			const link = join(dir, skill);
			expect(lstatSync(link).isSymbolicLink(), `${mirror}/${skill} should be a symlink`).toBe(true);
			expect(readlinkSync(link)).toBe(`../../.agents/skills/${skill}`);
		}
	}
});
