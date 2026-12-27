import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..", "app", "src-tauri");
const read = (path: string) => readFileSync(join(root, path), "utf8");

function handlerCommands(): string[] {
	const handler = read("src/lib.rs").match(/tauri::generate_handler!\[([\s\S]*?)\]/);
	if (!handler) throw new Error("Missing Tauri command handler");
	return handler[1]
		.split(",")
		.map((command) => command.trim().split("::").at(-1) ?? "")
		.filter(Boolean);
}

function manifestCommands(): string[] {
	const commands = read("build.rs").match(/const COMMANDS:[\s\S]*?=\s*&\[([\s\S]*?)\]/);
	if (!commands) throw new Error("Missing Tauri app manifest commands");
	return [...commands[1].matchAll(/"([a-z_]+)"/g)].map((match) => match[1]);
}

interface Capability {
	windows: string[];
	permissions: string[];
}

const overlay = JSON.parse(read("capabilities/overlay.json")) as Capability;
const settings = JSON.parse(read("capabilities/settings.json")) as Capability;
const permissionFor = (command: string) => `allow-${command.replaceAll("_", "-")}`;

test("the app manifest declares exactly the registered Tauri commands", () => {
	expect(manifestCommands().sort()).toEqual(handlerCommands().sort());
});

test("each Tauri app command has a window capability grant", () => {
	const grants = new Set([...overlay.permissions, ...settings.permissions]);
	for (const command of handlerCommands()) expect(grants.has(permissionFor(command))).toBe(true);
});

test("the overlay is limited to player, tray, stream, presence and background update commands", () => {
	expect(overlay.windows).toEqual(["overlay"]);
	expect(settings.windows).toEqual(["settings"]);
	expect(
		overlay.permissions.filter((permission) => permission.startsWith("allow-")).sort(),
	).toEqual(
		[
			"allow-ensure-overlay-visible",
			"allow-quit-overlay",
			"allow-reload-overlay",
			"allow-set-overlay-blank",
			"allow-set-overlay-click-through",
			"allow-move-overlay-to-monitor",
			"allow-update-tray-labels",
			"allow-set-tray-overlay-muted",
			"allow-start-browser-source",
			"allow-browser-source-status",
			"allow-discord-login-presence",
			"allow-set-browser-source-controls",
			"allow-auto-update-stage",
		].sort(),
	);
});

test("only settings can read the snapshot and hide or destroy its window", () => {
	for (const grant of [
		"allow-settings-snapshot",
		"core:window:allow-hide",
		"core:window:allow-destroy",
	]) {
		expect(settings.permissions).toContain(grant);
		expect(overlay.permissions).not.toContain(grant);
	}
	expect(settings.permissions).not.toContain("allow-set-browser-source-controls");
	expect(overlay.permissions.filter((grant) => grant.startsWith("updater:"))).toEqual([
		"updater:allow-check",
	]);
});

test("only the overlay registers global shortcuts", () => {
	const grants = (permissions: string[]) =>
		permissions.filter((grant) => grant.startsWith("global-shortcut:")).sort();
	expect(grants(overlay.permissions)).toEqual([
		"global-shortcut:allow-register",
		"global-shortcut:allow-unregister-all",
	]);
	expect(grants(settings.permissions)).toEqual([]);
});

test("the page policy lets each platform reach the native commands", () => {
	const { csp } = JSON.parse(read("tauri.conf.json")).app.security;
	const connect = csp.match(/connect-src ([^;]+)/)[1].split(" ");
	// Windows serves them over http, macOS and Linux over their own scheme.
	expect(connect).toContain("http://ipc.localhost");
	expect(connect).toContain("ipc:");
});
