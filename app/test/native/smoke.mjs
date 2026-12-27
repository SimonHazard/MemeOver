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
	// The embedded macOS driver can report a successful pointer click on a background
	// window without activating the button. Exercise the same mounted controls via the DOM.
	async function activate(selector) {
		await browser.$(selector).waitForExist();
		await browser.execute((target) => document.querySelector(target).click(), selector);
	}
	const notes = '[role="dialog"]:has([id^="whats-new-"])';
	if (await browser.$(notes).isExisting()) {
		await activate(`${notes} [data-slot="dialog-footer"] button:last-child`);
		await browser.$(notes).waitForExist({ reverse: true });
	}
	await activate('button[data-route="/overlay"]');
	await activate('.memo-preview-edit [aria-haspopup="dialog"]');
	await activate(".overlay-editor [data-screen-test-toggle]");
	await browser.switchToWindow("overlay");
	await browser.waitUntil(() => browser.execute(() => {
		const image = document.querySelector('[data-screen-test="active"] img[draggable="false"]');
		return image?.naturalWidth > 0 && image.getBoundingClientRect().width > 0;
	}));
	await browser.switchToWindow("settings");
	await activate(".overlay-editor [data-screen-test-toggle]");
	await browser.switchToWindow("overlay");
	await browser.$('[data-screen-test="active"]').waitForExist({ reverse: true });
	await browser.switchToWindow("settings");
	await browser.closeWindow();
	await browser.waitUntil(async () => !(await browser.getWindowHandles()).includes("settings"));
	assert.deepEqual(await browser.getWindowHandles(), ["overlay"]);
	console.log("Settings navigation was visible and closing it left only the overlay.");
} finally {
	await cleanupWdioSession(browser);
}
