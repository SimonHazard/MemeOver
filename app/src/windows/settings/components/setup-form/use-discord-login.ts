import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useIsPresent } from "framer-motion";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/components/theme";
import { settingsCloseRequests } from "../../settings-close";
import type { SetupValues } from "./schema";

type LoginStatus = "disabled" | "available" | "signed_in" | "legacy_session";
type Action = "load" | "refresh" | "connect" | "logout";
type LoginProgress = { requestId: string } & (
	| { stage: "browser_opened" | "returned" }
	| { stage: "failed"; error: string }
);

interface LoginAttempt {
	id: string;
	cancelled: boolean;
	unlisten?: UnlistenFn;
}

interface Account {
	name: string;
}
export interface DiscordGuild {
	id: string;
	name: string;
	status: "ready" | "needs_setup";
	canManage: boolean;
}
interface GuildList {
	account: Account;
	guilds: DiscordGuild[];
}
export type DiscordConnection = Omit<SetupValues, "expertMode">;
export type DiscordLogin = ReturnType<typeof useDiscordLogin>;

// Display hints only. The session itself stays in native storage.
const OFFERED_KEY = "discord-login-offered";
const METHOD_KEY = "connection-method";
const SERVER_NAME_KEY = "connected-server-name";

/** Whether the last check found Discord sign-in offered, so the panel can render before the next one. */
export function discordLoginExpected() {
	return localStorage.getItem(OFFERED_KEY) === "1";
}

function rememberOffered(offered: boolean) {
	if (offered) localStorage.setItem(OFFERED_KEY, "1");
	else localStorage.removeItem(OFFERED_KEY);
}

/** Whether the saved connection came from the server list rather than the classic form. */
export function connectedWithDiscord() {
	return localStorage.getItem(METHOD_KEY) === "discord";
}

export function rememberConnectionMethod(method: "discord" | "classic") {
	if (method === "discord") localStorage.setItem(METHOD_KEY, "discord");
	else localStorage.removeItem(METHOD_KEY);
}

/** The name this server had in the last list, to show while the next one loads. */
export function lastServerName(guildId: string): string | undefined {
	try {
		const [savedId, name] = JSON.parse(localStorage.getItem(SERVER_NAME_KEY) ?? "[]");
		return savedId === guildId && typeof name === "string" ? name : undefined;
	} catch {
		return undefined;
	}
}

/** Without a name, the saved one is forgotten. */
export function rememberServerName(guildId: string, name: string | undefined) {
	try {
		if (name) localStorage.setItem(SERVER_NAME_KEY, JSON.stringify([guildId, name]));
		else localStorage.removeItem(SERVER_NAME_KEY);
	} catch {} // The next visit waits for the list again.
}

function cancelNative(id: string) {
	return invoke("discord_login_cancel", { requestId: id }).catch(() => {});
}

export function useDiscordLogin(
	enabled: boolean,
	onConnect: (connection: DiscordConnection) => Promise<void>,
) {
	const { i18n } = useTranslation();
	const { theme } = useTheme();
	const present = useIsPresent();
	const [status, setStatus] = useState<LoginStatus | null>(null);
	const [account, setAccount] = useState<Account | null>(null);
	const [guilds, setGuilds] = useState<DiscordGuild[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [action, setAction] = useState<Action | null>(null);
	const [login, setLogin] = useState<"starting" | "waiting" | null>(null);
	const operation = useRef<{ kind: Action; controller: AbortController } | null>(null);
	const attempt = useRef<LoginAttempt | null>(null);
	const savingConnection = useRef(false);

	const reportError = useCallback((value: unknown) => {
		const code = typeof value === "string" ? value : "unavailable";
		if (code === "session_expired") {
			setStatus("available");
			setAccount(null);
			setGuilds([]);
		}
		setError(code);
	}, []);

	const run = useCallback(
		async (kind: Action, work: (signal: AbortSignal) => Promise<void>) => {
			if (operation.current) return false;
			const controller = new AbortController();
			operation.current = { kind, controller };
			setAction(kind);
			setError(null);
			try {
				await work(controller.signal);
				return !controller.signal.aborted;
			} catch (problem) {
				if (!controller.signal.aborted) reportError(problem);
				return false;
			} finally {
				if (operation.current?.controller === controller) {
					operation.current = null;
					setAction(null);
				}
			}
		},
		[reportError],
	);

	const loadGuilds = useCallback(async (signal: AbortSignal) => {
		const result = await invoke<GuildList>("discord_login_guilds");
		if (signal.aborted) return;
		setAccount(result.account);
		setGuilds(result.guilds);
	}, []);

	const loadStatus = useCallback(
		() =>
			run("load", async (signal) => {
				const current = await invoke<LoginStatus>("discord_login_status");
				if (signal.aborted) return;
				setStatus(current);
				rememberOffered(current !== "disabled");
				if (current === "signed_in") await loadGuilds(signal);
			}),
		[loadGuilds, run],
	);

	function refresh() {
		void run("refresh", loadGuilds);
	}

	const cancel = useCallback(() => {
		const current = attempt.current;
		if (!current) return;
		attempt.current = null;
		current.cancelled = true;
		current.unlisten?.();
		void cancelNative(current.id);
		setLogin(null);
	}, []);

	const leave = useCallback(() => {
		cancel();
		operation.current?.controller.abort();
		operation.current = null;
		setAction(null);
	}, [cancel]);

	const leavePanel = useCallback(() => {
		// Once persistence starts, the caller must wait for the result. Before that, a late
		// selection can be discarded without clearing an unrelated availability request.
		if (savingConnection.current) return false;
		if (operation.current?.kind === "connect") leave();
		else cancel();
		return true;
	}, [cancel, leave]);

	useLayoutEffect(() => {
		if (!present || !enabled) return;
		void loadStatus();
		function close(event: Event) {
			if (!leavePanel()) event.preventDefault();
		}
		settingsCloseRequests.addEventListener("close", close);
		return () => {
			settingsCloseRequests.removeEventListener("close", close);
			leave();
		};
	}, [enabled, leave, leavePanel, loadStatus, present]);

	async function start() {
		if (attempt.current) return;
		const request: LoginAttempt = { id: crypto.randomUUID(), cancelled: false };
		attempt.current = request;
		setError(null);
		setLogin("starting");

		function finish() {
			request.unlisten?.();
			attempt.current = null;
			setLogin(null);
		}

		try {
			request.unlisten = await listen<LoginProgress>("discord-login-progress", ({ payload }) => {
				if (payload.requestId !== request.id || attempt.current !== request) return;
				if (payload.stage === "browser_opened") {
					setLogin("waiting");
					return;
				}
				if (payload.stage === "failed") {
					finish();
					reportError(payload.error);
					return;
				}
				void invoke<Account>("discord_login_commit", { requestId: request.id }).then(
					(user) => {
						if (attempt.current !== request) return;
						finish();
						setStatus("signed_in");
						rememberOffered(true);
						setAccount(user);
						refresh();
					},
					(problem) => {
						if (attempt.current !== request) return;
						cancel();
						reportError(problem);
					},
				);
			});
			if (request.cancelled) {
				request.unlisten();
				return;
			}
			await invoke("discord_login_start", {
				requestId: request.id,
				locale: i18n.resolvedLanguage ?? i18n.language,
				theme,
			});
			// A very quick cancel can run before the native start command claims the request.
			if (request.cancelled) await cancelNative(request.id);
		} catch (problem) {
			if (attempt.current !== request) return;
			cancel();
			reportError(problem);
		}
	}

	function connect(guildId: string) {
		void run("connect", async (signal) => {
			const credentials = await invoke<DiscordConnection>("discord_login_connect", { guildId });
			if (signal.aborted) return;
			// Both forms use their existing mutation and show its own persistence error.
			savingConnection.current = true;
			try {
				await onConnect(credentials).catch(() => {});
			} finally {
				savingConnection.current = false;
			}
		});
	}

	function logout(onSuccess?: () => void) {
		return run("logout", async (signal) => {
			await invoke("discord_login_logout");
			if (signal.aborted) return;
			onSuccess?.();
			setStatus("available");
			setAccount(null);
			setGuilds([]);
		});
	}

	return {
		status,
		account,
		guilds,
		error,
		action,
		login,
		loadStatus,
		refresh,
		start,
		cancel,
		leavePanel,
		connect,
		logout,
	};
}
