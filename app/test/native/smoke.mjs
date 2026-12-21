import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	cleanupWdioSession,
	createTauriCapabilities,
	startWdioSession,
} from "@wdio/tauri-service";

const appDir = fileURLToPath(new URL("../../", import.meta.url));
const targetDir = join(appDir, "src-tauri", "target", "native-e2e");
execFileSync("bun", [
	"run", "tauri", "build", "--debug", "--no-bundle",
	"--features", "native-e2e", "--config", "test/native/tauri.conf.json",
], {
	cwd: appDir,
	env: { ...process.env, CARGO_TARGET_DIR: targetDir },
	stdio: "inherit",
});

const executable = process.platform === "win32" ? "memeover.exe" : "memeover";
const binary = join(targetDir, "debug", executable);
const capabilities = createTauriCapabilities({ appBinaryPath: binary });
const browser = await startWdioSession(capabilities);
try {
	const handles = await browser.getWindowHandles();
	assert.ok(handles.includes("overlay"), "Tauri created the overlay window");
	await browser.switchToWindow("overlay");
	await browser.$('html[data-window="overlay"] #root > .fixed').waitForExist();
	await browser.waitUntil(async () => (await browser.getWindowHandles()).includes("settings"));
	await browser.switchToWindow("settings");
	await browser.$('main nav button[aria-current="page"]').waitForDisplayed();
	await browser.closeWindow();
	await browser.waitUntil(async () => !(await browser.getWindowHandles()).includes("settings"));
	assert.deepEqual(await browser.getWindowHandles(), ["overlay"]);
	console.log("Settings navigation was visible and closing it left only the overlay.");
} finally {
	await cleanupWdioSession(browser);
}
