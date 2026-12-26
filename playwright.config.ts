import { defineConfig } from "@playwright/test";

const production = process.env.BROWSER_PRODUCTION === "1";

export default defineConfig({
	testDir: "./test/browser",
	// Lets --shard split long files between CI jobs, so tests cannot share state through a file.
	fullyParallel: true,
	workers: process.env.CI ? 2 : 1,
	use: {
		baseURL: "http://127.0.0.1:1429",
		viewport: { width: 960, height: 800 },
		trace: "retain-on-failure",
	},
	projects: [
		{ name: "chrome", use: { browserName: "chromium", channel: "chrome" } },
		{
			name: "webkit",
			use: { browserName: "webkit" },
			// Linux WebKit occasionally freezes the page on a key press; the report still flags it as flaky.
			retries: process.env.CI ? 1 : 0,
		},
	],
	webServer: {
		command: production
			? "bun run --cwd app build:browser && bun run --cwd app preview:browser --host 127.0.0.1 --port 1429"
			: "bun run --cwd app dev --host 127.0.0.1 --port 1429",
		url: "http://127.0.0.1:1429",
		reuseExistingServer: false,
	},
});
