import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, normalizePath, type Plugin, type UserConfig } from "vite";
import { BROWSER_SOURCE_SESSION_HEADER } from "./src/shared/browser-source-contract.ts";
import {
	memoVariantAssetPath,
	memoVariantForVersion,
} from "./src/windows/settings/assets/memo-variant-selection.ts";

const host = process.env.TAURI_DEV_HOST;
const sourceSessionHeaders = { [BROWSER_SOURCE_SESSION_HEADER]: randomUUID() };
const defaultMemoVariantsPath = normalizePath(
	fileURLToPath(new URL("./src/windows/settings/assets/memo-variants.ts", import.meta.url)),
);

/**
 * Production builds only ever display classic (while the version loads) and the active release's
 * variant. Replacing memo-variants.ts avoids emitting unused variant SVGs into dist/assets/.
 */
function activeMemoVariantPlugin(): Plugin {
	let targetId = defaultMemoVariantsPath;
	return {
		name: "memeover-active-memo-variant",
		apply: "build",
		configResolved(config) {
			targetId = normalizePath(
				resolve(config.root, "src/windows/settings/assets/memo-variants.ts"),
			);
		},
		load(id) {
			if (normalizePath(id.split("?", 1)[0]) !== targetId) return null;
			const { version } = JSON.parse(
				readFileSync(new URL("./package.json", import.meta.url), "utf8"),
			) as { version?: string };
			const activeVariant = memoVariantForVersion(version);
			if (activeVariant === "classic") {
				return [
					`import classic from ${JSON.stringify(memoVariantAssetPath("classic"))};`,
					"export function memoForVersion() {",
					"\treturn classic;",
					"}",
				].join("\n");
			}
			return [
				`import classic from ${JSON.stringify(memoVariantAssetPath("classic"))};`,
				`import active from ${JSON.stringify(memoVariantAssetPath(activeVariant))};`,
				'import { memoVariantForVersion } from "./memo-variant-selection";',
				"export function memoForVersion(version) {",
				`\treturn memoVariantForVersion(version) === ${JSON.stringify(activeVariant)} ? active : classic;`,
				"}",
			].join("\n");
		},
	};
}

export function createAppConfig(options: { bundleAllMemoVariants?: boolean } = {}): UserConfig {
	return {
		plugins: [
			tanstackRouter({
				target: "react",
				autoCodeSplitting: true,
				routesDirectory: "./src/routes",
				generatedRouteTree: "./src/routeTree.gen.ts",
			}),
			react(),
			tailwindcss(),
			...(options.bundleAllMemoVariants ? [] : [activeMemoVariantPlugin()]),
		],
		resolve: {
			alias: {
				"@": fileURLToPath(new URL("./src", import.meta.url)),
				"@memeover/ui": fileURLToPath(new URL("../packages/ui/src", import.meta.url)),
			},
		},
		envPrefix: ["VITE_", "TAURI_ENV_"],
		// Keep Rust errors visible when the dev server refreshes.
		clearScreen: false,
		// Tauri expects a fixed port.
		server: {
			headers: sourceSessionHeaders,
			port: 1420,
			strictPort: true,
			host: host || false,
			hmr: host
				? {
						protocol: "ws",
						host,
						port: 1421,
					}
				: undefined,
			watch: {
				ignored: ["**/src-tauri/**"],
			},
		},
		preview: { headers: sourceSessionHeaders },
		build: {
			rolldownOptions: {
				input: {
					main: fileURLToPath(new URL("./index.html", import.meta.url)),
					overlay: fileURLToPath(new URL("./overlay.html", import.meta.url)),
					"browser-source": fileURLToPath(new URL("./browser-source.html", import.meta.url)),
				},
			},
		},
	};
}

export default defineConfig(createAppConfig());
