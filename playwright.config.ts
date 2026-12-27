import { createHash } from "node:crypto";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const production = process.env.BROWSER_PRODUCTION === "1";
// One stable port per checkout, so suites from several worktrees can queue in machine-slots.ts.
const port = 20_000 + (createHash("sha1").update(__dirname).digest().readUInt16BE(0) % 10_000);
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
	testDir: "./test/browser",
	// Lets --shard split long files between CI jobs, so tests cannot share state through a file.
	fullyParallel: true,
	// Locally, leave cores for the server and browsers: with one worker per core, timed animations fail.
	workers: process.env.CI ? 2 : "40%",
	// Absolute, so a temporary config in another folder can spread this one.
	globalSetup: join(__dirname, "test/browser/machine-slots.ts"),
	use: {
		baseURL: origin,
		viewport: { width: 960, height: 800 },
		trace: "retain-on-failure",
	},
	projects: [
		{ name: "chrome", use: { browserName: "chromium", channel: "chrome" } },
		{
			name: "webkit",
			use: { browserName: "webkit" },
			// Keep 1 on macOS: four parallel WebKit workers crashed WindowServer, which closes the user session.
			workers: process.env.CI ? undefined : 1,
			// Linux WebKit occasionally freezes the page on a key press; the report still flags it as flaky.
			retries: process.env.CI ? 1 : 0,
		},
	],
	webServer: {
		command: production
			? `bun run --cwd app build:browser && bun run --cwd app preview:browser --host 127.0.0.1 --port ${port}`
			: `bun run --cwd app dev --host 127.0.0.1 --port ${port}`,
		url: origin,
		reuseExistingServer: false,
	},
});
