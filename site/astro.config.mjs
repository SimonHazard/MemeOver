import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { rename, rmdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

/** Cloudflare looks for `fr/404.html`; Astro only names the root page that way. */
const french404 = {
	name: "french-404",
	hooks: {
		"astro:build:done": async ({ dir }) => {
			await rename(new URL("fr/404/index.html", dir), new URL("fr/404.html", dir));
			await rmdir(new URL("fr/404/", dir));
		},
	},
};

export default defineConfig({
	site: "https://memeover.app",
	output: "static",
	integrations: [
		react(),
		sitemap({ filter: (page) => !page.endsWith("/invite/") && !page.endsWith("/404/") }),
		french404,
	],
	i18n: {
		locales: ["en", "fr"],
		defaultLocale: "en",
		routing: {
			prefixDefaultLocale: false,
		},
	},
	vite: {
		plugins: [tailwindcss()],
		resolve: {
			alias: {
				"@": fileURLToPath(new URL("./src", import.meta.url)),
				"@memeover/ui": fileURLToPath(new URL("../packages/ui/src", import.meta.url)),
			},
		},
	},
});
