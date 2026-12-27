import { emit, listen } from "@tauri-apps/api/event";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import appPackage from "../../package.json";
import { useAppStore } from "../../src/shared/store";
import { DEFAULT_SETTINGS } from "../../src/shared/types";
import { dashboardData } from "./fixtures/memo-dashboard-data";

// Isolated browser storage only. No native files, Discord or server processes are touched.
const onboarding = new URLSearchParams(location.search).has("onboarding");
if (!onboarding) localStorage.setItem("onboarding-done", "1");
// Suites see the release notes only when they ask for them; `?whats-new=1.13.0` simulates that update.
const whatsNewSince = new URLSearchParams(location.search).get("whats-new");
const installedVersion = localStorage.getItem("test-app-version") ?? appPackage.version;
if (whatsNewSince !== null) {
	if (whatsNewSince) localStorage.setItem("whats-new-seen", whatsNewSince);
	else localStorage.removeItem("whats-new-seen");
} else if (!localStorage.getItem("whats-new-seen")) {
	localStorage.setItem("whats-new-seen", installedVersion);
}
if (!localStorage.getItem("lang")) localStorage.setItem("lang", "en");
const paths = new Map<number, string>();
const discordAccount = { id: "discord-fixture-account", name: "Example User" };
const discordGuilds = [
	{ id: "111111111111111111", name: "Ready Server", status: "ready", canManage: false },
	{ id: "444444444444444444", name: "Second Ready Server", status: "ready", canManage: false },
	{ id: "222222222222222222", name: "Manager Server", status: "needs_setup", canManage: true },
	{ id: "333333333333333333", name: "Member Server", status: "needs_setup", canManage: false },
];
const query = new URLSearchParams(location.search);
const data = query.get("data");
if (import.meta.env.DEV && (data === "demo" || data === "worst" || data === "empty")) {
	const fixture = dashboardData[data];
	const guildId = discordGuilds[0].id;
	if (fixture.server) discordGuilds[0].name = fixture.server;
	else discordGuilds.shift();
	localStorage.setItem("test-discord-signed-in", "1");
	localStorage.setItem("connection-method", "discord");
	localStorage.setItem("lang", query.get("lang") === "fr" ? "fr" : "en");
	localStorage.setItem("theme", query.get("theme") === "dark" ? "dark" : "light");
	localStorage.setItem(
		"test-store:settings.json",
		JSON.stringify({ settings: { ...DEFAULT_SETTINGS, guildId, token: "test-only-token" } }),
	);
	localStorage.setItem("test-store:history.json", JSON.stringify({ history: fixture.history }));
	useAppStore.setState({ wsStatus: "connected", memberCount: fixture.count });
	const people = query.get("people");
	if (people) {
		const ready = people === "ready";
		useAppStore.setState({
			serverFeatures: ["people"],
			people: ready
				? { status: "ready", selfId: "self", people: fixture.people, guests: fixture.guests }
				: { status: people as "loading" | "signed_out" | "not_member" | "unavailable" },
		});
		if (people === "signed_out") {
			localStorage.removeItem("test-discord-signed-in");
			localStorage.removeItem("connection-method");
			localStorage.setItem("test-discord-status", "available");
		}
	}
}
let releaseDiscordConnection: (() => void) | undefined;
let releaseDiscordStatus: (() => void) | undefined;
let releaseDiscordGuilds: (() => void) | undefined;
let releaseSettingsLoad: (() => void) | undefined;
const settingsLoad = new Promise<void>((resolve) => {
	releaseSettingsLoad = resolve;
});
let releaseSettingsSave: (() => void) | undefined;
let finishServerStart: ((error?: string) => void) | undefined;
let serverRunning = false;
const serverInstalled = localStorage.getItem("test-dedicated-server-installed") === "1";
const monitor = {
	name: "Test display",
	size: { width: 1920, height: 1080 },
	position: { x: 0, y: 0 },
	scaleFactor: 1,
	workArea: { position: { x: 0, y: 0 }, size: { width: 1920, height: 1080 } },
};
function read(path: string): Record<string, unknown> {
	return JSON.parse(localStorage.getItem(`test-store:${path}`) ?? "{}");
}
if (!localStorage.getItem("test-store:settings.json")) {
	localStorage.setItem(
		"test-store:settings.json",
		JSON.stringify({
			settings: {
				...DEFAULT_SETTINGS,
				clientId: "browser-test-client",
				guildId: onboarding ? "" : "123456789012345678",
				token: "test-only-token",
			},
		}),
	);
}
// Rust keeps the last status events for the app run. A plain reload is a new launch, while
// `testReopenSettings` closes and reopens the window within the same one.
const snapshot = JSON.parse(sessionStorage.getItem("test-settings-snapshot") ?? "{}");
sessionStorage.removeItem("test-settings-snapshot");
const windowCalls: string[] = [];
mockWindows("settings", "overlay");
mockIPC(
	(cmd, payload) => {
		const args = payload as Record<string, unknown>;
		if (cmd === "plugin:store|load") {
			const id = paths.size + 1;
			paths.set(id, String(args.path));
			return id;
		}
		if (cmd.startsWith("plugin:store|")) {
			const path = paths.get(Number(args.rid));
			if (!path) throw new Error("Unknown test store");
			const data = read(path);
			if (cmd.endsWith("|get")) {
				const result = [data[String(args.key)], String(args.key) in data];
				if (path === "settings.json" && localStorage.getItem("test-defer-settings-load")) {
					return settingsLoad.then(() => result);
				}
				return result;
			}
			if (cmd.endsWith("|set")) {
				data[String(args.key)] = args.value;
				localStorage.setItem(`test-store:${path}`, JSON.stringify(data));
			}
			if (cmd.endsWith("|save")) {
				function finishSave() {
					if (localStorage.getItem("test-fail-save")) throw new Error("Simulated save failure");
				}
				if (path === "settings.json" && localStorage.getItem("test-defer-settings-save")) {
					return new Promise<void>((resolve) => {
						releaseSettingsSave = resolve;
						localStorage.setItem("test-settings-save-pending", "1");
					}).then(finishSave);
				}
				finishSave();
			}
			return null;
		}
		if (cmd === "discord_login_status") {
			const checks = Number(localStorage.getItem("test-discord-status-checks") ?? "0");
			localStorage.setItem("test-discord-status-checks", String(checks + 1));
			const unavailable = localStorage.getItem("test-discord-status-error");
			if (unavailable) throw unavailable;
			// Like the official bot, the fixture keeps Discord sign-in off until a test enables it.
			const status = localStorage.getItem("test-discord-signed-in")
				? "signed_in"
				: (localStorage.getItem("test-discord-status") ?? "disabled");
			if (localStorage.getItem("test-discord-defer-status")) {
				return new Promise((resolve) => {
					releaseDiscordStatus = () => resolve(status);
				});
			}
			return status;
		}
		if (cmd === "discord_login_start") {
			localStorage.setItem("test-discord-request", String(args.requestId));
			return null;
		}
		if (cmd === "discord_login_cancel") {
			localStorage.setItem("test-discord-cancelled", String(args.requestId));
			return null;
		}
		if (cmd === "discord_login_commit") {
			localStorage.setItem("test-discord-signed-in", "1");
			if (localStorage.getItem("test-discord-status") === "legacy_session") {
				localStorage.setItem("test-discord-status", "available");
			}
			return discordAccount;
		}
		if (cmd === "discord_login_guilds") {
			const calls = Number(localStorage.getItem("test-discord-guilds-calls") ?? "0");
			localStorage.setItem("test-discord-guilds-calls", String(calls + 1));
			// The answer is read when it is released, so a test can change it while the page waits.
			const answer = () => {
				const error = localStorage.getItem("test-discord-guilds-error");
				if (error === "session_expired") localStorage.removeItem("test-discord-signed-in");
				if (error) throw error;
				const renamed = localStorage.getItem("test-discord-ready-name");
				if (renamed) discordGuilds[0].name = renamed;
				return {
					account: discordAccount,
					guilds: localStorage.getItem("test-discord-empty")
						? []
						: discordGuilds.filter(
								(guild) => guild.id !== localStorage.getItem("test-discord-absent"),
							),
				};
			};
			if (localStorage.getItem("test-discord-defer-guilds")) {
				return new Promise<void>((resolve) => {
					releaseDiscordGuilds = resolve;
				}).then(answer);
			}
			return answer();
		}
		if (cmd === "discord_login_connect") {
			localStorage.setItem("test-discord-connect-request", String(args.guildId));
			const connection = {
				guildId: args.guildId,
				wsUrl: DEFAULT_SETTINGS.wsUrl,
				token: localStorage.getItem("test-discord-guild-token") ?? "first-guild-token",
			};
			if (localStorage.getItem("test-discord-defer-connection")) {
				return new Promise((resolve) => {
					releaseDiscordConnection = () => resolve(connection);
				});
			}
			return connection;
		}
		if (cmd === "discord_login_send") {
			const sends = JSON.parse(localStorage.getItem("test-discord-sends") ?? "[]");
			localStorage.setItem("test-discord-sends", JSON.stringify([...sends, args]));
			const error = localStorage.getItem("test-discord-send-error");
			if (error) throw error;
			return null;
		}
		if (cmd === "discord_login_logout") {
			const error = localStorage.getItem("test-discord-logout-error");
			if (error) throw error;
			localStorage.removeItem("test-discord-signed-in");
			return null;
		}
		if (cmd === "reload_overlay") {
			const count = Number(localStorage.getItem("test-overlay-reloads") ?? "0");
			localStorage.setItem("test-overlay-reloads", String(count + 1));
			return null;
		}
		if (cmd === "plugin:opener|open_url") {
			if (localStorage.getItem("test-fail-open-url")) throw new Error("No browser");
			localStorage.setItem("test-opened-url", String(args.url));
			return null;
		}
		if (cmd === "plugin:window|available_monitors")
			return [
				monitor,
				{
					...monitor,
					name: "Second display",
					position: { x: 1920, y: 0 },
					size: { width: 2560, height: 1440 },
				},
			];
		if (cmd === "plugin:window|current_monitor" || cmd === "plugin:window|primary_monitor")
			return monitor;
		if (cmd === "plugin:autostart|is_enabled")
			return localStorage.getItem("test-autostart") === "true";
		if (cmd === "plugin:autostart|enable" || cmd === "plugin:autostart|disable") {
			localStorage.setItem("test-autostart", String(cmd.endsWith("enable")));
			return null;
		}
		if (cmd === "settings_snapshot") return snapshot;
		if (cmd === "update_tray_labels") {
			localStorage.setItem("test-tray-labels", JSON.stringify(args));
			return null;
		}
		// browser source: the native server is never started; a busy port is simulated per test.
		if (cmd === "start_browser_source") {
			const failure = localStorage.getItem("test-source-start-error");
			if (failure) throw failure;
			const running = sessionStorage.getItem("test-source-running");
			if (running && running !== String(args.port)) throw "restart_required";
			if (localStorage.getItem("test-source-busy-port") === String(args.port)) throw "port_in_use";
			sessionStorage.setItem("test-source-running", String(args.port));
			return args.port;
		}
		if (cmd === "browser_source_status") {
			const running = sessionStorage.getItem("test-source-running");
			return running ? Number(running) : null;
		}
		if (cmd === "set_browser_source_controls") {
			localStorage.setItem("test-source-controls", String(args.value));
			return null;
		}
		if (cmd === "browser_source_heartbeat") {
			const query = localStorage.getItem("test-source-heartbeat");
			return query ? { ageMs: 500, query } : null;
		}
		if (cmd === "set_tray_overlay_muted") {
			localStorage.setItem("test-tray-muted", String(args.muted));
			return null;
		}
		if (cmd === "plugin:process|restart") {
			localStorage.setItem("test-restarted", "1");
			return null;
		}
		if (cmd === "server_creator_logs") return [];
		if (cmd === "server_creator_start" && serverInstalled) {
			const calls = Number(sessionStorage.getItem("test-server-start-calls") ?? "0");
			sessionStorage.setItem("test-server-start-calls", String(calls + 1));
			return new Promise<void>((resolve, reject) => {
				finishServerStart = (error) => {
					finishServerStart = undefined;
					if (error) {
						reject(error);
						return;
					}
					serverRunning = true;
					resolve();
				};
			});
		}
		if (cmd === "server_creator_status") {
			if (localStorage.getItem("test-server-status-pending")) return new Promise(() => {});
			return {
				platform: "macos",
				defaultInstallDir: "/test/server",
				installDir: "/test/server",
				sourceDir: "/test/server",
				botDir: "/test/server/bot",
				installed: serverInstalled,
				configured: serverInstalled,
				bunAvailable: true,
				bunPath: "/test/bun",
				gitAvailable: true,
				running: serverRunning,
				healthy: serverRunning,
				healthUrl: "http://127.0.0.1:3001/health",
				localWsUrl: "ws://127.0.0.1:3001/ws",
				savedConfig: JSON.parse(localStorage.getItem("test-server-saved-config") ?? "null"),
			};
		}
		if (cmd === "server_creator_install") {
			localStorage.setItem("test-server-install", JSON.stringify(args.request));
			return { installDir: "/test/server", localWsUrl: "", publicWsUrl: "" };
		}
		if (cmd === "plugin:app|version") {
			localStorage.setItem("test-app-version-requested", "1");
			return installedVersion;
		}
		if (cmd === "plugin:updater|check") {
			if (!localStorage.getItem("test-update-available")) return null;
			return { rid: 1, currentVersion: installedVersion, version: "99.0.0", rawJson: {} };
		}
		if (cmd === "plugin:updater|download") throw new Error("Connection lost");
		if (/^plugin:window\|(destroy|hide|unminimize|show|set_focus)$/.test(cmd)) {
			windowCalls.push(cmd.replace("plugin:window|", ""));
			return null;
		}
		if (cmd === "plugin:window|is_visible") return true;
		if (cmd === "plugin:window|get_all_windows") return ["settings", "overlay"];
		return null;
	},
	{ shouldMockEvents: true },
);
// Lets tests simulate native events, such as a click on the tray's "Mute overlay" item.
Object.assign(window, {
	testEmit: (event: string, payload?: unknown) => emit(event, payload),
	/** Asks the page to close like Rust does, and returns the native window calls it made. */
	testCloseSettings: async () => {
		windowCalls.length = 0;
		await emit("settings-close-requested", 1);
		await new Promise((resolve) => setTimeout(resolve, 50));
		return [...windowCalls];
	},
	testReopenSettings: () => {
		sessionStorage.setItem("test-settings-snapshot", JSON.stringify(snapshot));
		location.reload();
	},
	testDiscordReleaseConnection: () => releaseDiscordConnection?.(),
	testDiscordReleaseStatus: () => releaseDiscordStatus?.(),
	testDiscordReleaseGuilds: () => releaseDiscordGuilds?.(),
	testSettingsReleaseLoad: () => releaseSettingsLoad?.(),
	testSettingsReleaseSave: () => releaseSettingsSave?.(),
	testFinishServerStart: (error?: string) => finishServerStart?.(error),
});
for (const name of ["browser-source-status-changed", "whats-new-dismissed", "files-recovered"]) {
	void listen(name, ({ payload }) => {
		snapshot[name] = payload;
	});
}
void listen("browser-source-start-failed", () => {
	localStorage.setItem("test-source-start-failed", "1");
});
// The overlay renews an expired Twitch token; a test provides the account it would save.
void listen("twitch-token-request", async () => {
	const renewed = localStorage.getItem("test-twitch-renewal");
	if (renewed) localStorage.setItem("test-store:twitch.json", renewed);
	await emit("twitch-token-answer", renewed !== null);
	if (renewed) await emit("twitch-auth-changed", { connected: true, login: "streamer" });
});
await import("../../src/main-settings");
// This single-page fixture also simulates the persistent overlay's tray and source bridge.
const { startDesktopBackground } = await import("../../src/desktop-background");
startDesktopBackground();
