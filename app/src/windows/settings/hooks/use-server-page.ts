import {
	keepPreviousData,
	useIsMutating,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { create } from "zustand";
import {
	createDiscordInviteUrl,
	createFriendSetupCode,
	createPublicWsUrl,
	DISCORD_DEVELOPER_PORTAL_URL,
	isPublicWsUrlConfigured,
	parseServerSetupCode,
	SERVER_CREATOR_DEFAULT_PORT,
	serverCreatorInstall,
	serverCreatorInstallBun,
	serverCreatorLogs,
	serverCreatorPublicIp,
	serverCreatorRestart,
	serverCreatorStart,
	serverCreatorStatus,
	serverCreatorStop,
} from "@/shared/server-creator";
import { patchSettings } from "@/shared/settings";
import type { ServerStep } from "@/windows/settings/components/server/types";
import { pageWork } from "../settings-close";

const START_SERVER = { mutationKey: ["serverCreatorStart"], exact: true } as const;

function mutationError(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

interface ServerFormFields {
	installDir: string;
	discordToken: string;
	/** These three are null until edited: the installed server's own values show instead. */
	discordClientId: string | null;
	port: string | null;
	publicWsUrl: string | null;
	setupCode: string;
	guildId: string;
	guildToken: string;
	administratorInvite: boolean;
}

/** Module-level store so wizard inputs (token included) survive tab
 *  navigation — the page unmounts and useState would wipe them. */
const useServerFormStore = create<
	ServerFormFields & {
		touched: boolean;
		setField: <K extends keyof ServerFormFields>(key: K, value: ServerFormFields[K]) => void;
	}
>((set) => ({
	installDir: "",
	discordToken: "",
	discordClientId: null,
	port: null,
	publicWsUrl: null,
	setupCode: "",
	guildId: "",
	guildToken: "",
	administratorInvite: false,
	touched: false,
	setField: (key, value) => set({ [key]: value, touched: true } as Partial<ServerFormFields>),
}));
pageWork.add(() => useServerFormStore.getState().touched);

export function useServerPage() {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const startPending = useIsMutating(START_SERVER) > 0;
	const form = useServerFormStore();
	const { installDir, discordToken, setupCode, guildId, guildToken, administratorInvite } = form;
	const { setField } = form;
	const setInstallDir = (value: string) => setField("installDir", value);
	const setPublicWsUrl = (value: string) => setField("publicWsUrl", value);

	const statusKeyInstallDir = installDir.trim() || undefined;
	// Without an edited port, the native side checks the one the installed server uses.
	const editedPort = Number.parseInt(form.port ?? "", 10) || undefined;

	const { data: status, isLoading: statusLoading } = useQuery({
		queryKey: ["serverCreatorStatus", statusKeyInstallDir, editedPort],
		queryFn: () => serverCreatorStatus(statusKeyInstallDir, editedPort),
		refetchInterval: 2_000,
		placeholderData: keepPreviousData,
	});
	const saved = status?.savedConfig;
	const discordClientId = form.discordClientId ?? saved?.discordClientId ?? "";
	const port = form.port ?? String(saved?.wsPort ?? SERVER_CREATOR_DEFAULT_PORT);
	const wsPort = Number.parseInt(port, 10) || SERVER_CREATOR_DEFAULT_PORT;
	const publicWsUrl =
		form.publicWsUrl ??
		saved?.publicWsUrl ??
		createPublicWsUrl("YOUR_PUBLIC_IP", SERVER_CREATOR_DEFAULT_PORT);

	const { data: logs = [], isLoading: logsLoading } = useQuery({
		queryKey: ["serverCreatorLogs"],
		queryFn: serverCreatorLogs,
		refetchInterval: 2_000,
		placeholderData: keepPreviousData,
	});

	useEffect(() => {
		if (!installDir && status?.defaultInstallDir) {
			useServerFormStore.setState({ installDir: status.defaultInstallDir });
		}
	}, [installDir, status?.defaultInstallDir]);

	const inviteUrl = useMemo(
		() => createDiscordInviteUrl(discordClientId, administratorInvite),
		[administratorInvite, discordClientId],
	);
	const friendSetupCode = useMemo(
		() => createFriendSetupCode({ guildId, token: guildToken, wsUrl: publicWsUrl }),
		[guildId, guildToken, publicWsUrl],
	);
	const progress = useMemo(() => {
		const checks = [
			!!discordToken && !!inviteUrl,
			!!installDir && isPublicWsUrlConfigured(publicWsUrl),
			!!status?.installed && !!status?.configured,
			!!status?.running || !!status?.healthy,
			!!guildId && !!guildToken,
			!!friendSetupCode,
		];
		return (checks.filter(Boolean).length / checks.length) * 100;
	}, [
		discordToken,
		friendSetupCode,
		guildId,
		guildToken,
		installDir,
		inviteUrl,
		publicWsUrl,
		status?.configured,
		status?.healthy,
		status?.installed,
		status?.running,
	]);

	const steps: ServerStep[] = [
		{
			title: t("server.steps.discord"),
			state: discordToken && inviteUrl ? "done" : "active",
		},
		{
			title: t("server.steps.configure"),
			state:
				installDir && isPublicWsUrlConfigured(publicWsUrl)
					? "done"
					: discordToken
						? "active"
						: "idle",
		},
		{
			title: t("server.steps.install"),
			state: status?.installed && status?.configured ? "done" : installDir ? "active" : "idle",
		},
		{
			title: t("server.steps.run"),
			state: status?.running || status?.healthy ? "done" : status?.installed ? "active" : "idle",
		},
		{
			title: t("server.steps.connect"),
			state:
				guildId && guildToken ? "done" : status?.running || status?.healthy ? "active" : "idle",
		},
		{
			title: t("server.steps.share"),
			state: friendSetupCode ? "done" : guildId && guildToken ? "active" : "idle",
		},
	];

	const invalidateServer = (refetchInactive = false) => {
		const status = queryClient.invalidateQueries({
			queryKey: ["serverCreatorStatus"],
			refetchType: refetchInactive ? "all" : "active",
		});
		void queryClient.invalidateQueries({ queryKey: ["serverCreatorLogs"] });
		return status;
	};

	const installBunMutation = useMutation({
		mutationFn: serverCreatorInstallBun,
		onSuccess: () => {
			toast.success(t("server.toast.bunInstalled"));
			void invalidateServer();
		},
		onError: (error) =>
			toast.error(t("server.toast.bunInstallFailed"), { description: mutationError(error) }),
	});

	const installMutation = useMutation({
		mutationFn: (repair: boolean) =>
			serverCreatorInstall({
				installDir,
				discordToken,
				discordClientId,
				wsPort,
				publicWsUrl,
				repair,
			}),
		onSuccess: (result) => {
			setInstallDir(result.installDir);
			toast.success(t("server.toast.installed"));
			void invalidateServer();
		},
		onError: (error) =>
			toast.error(t("server.toast.installFailed"), { description: mutationError(error) }),
	});

	const startMutation = useMutation({
		mutationKey: START_SERVER.mutationKey,
		mutationFn: () => serverCreatorStart(installDir),
		onSuccess: () => {
			toast.success(t("server.toast.started"));
			// The route may still be unmounted when the native start finishes.
			return invalidateServer(true);
		},
		onError: (error) =>
			toast.error(t("server.toast.startFailed"), { description: mutationError(error) }),
	});

	const stopMutation = useMutation({
		mutationFn: serverCreatorStop,
		onSuccess: () => {
			toast.success(t("server.toast.stopped"));
			void invalidateServer();
		},
		onError: (error) =>
			toast.error(t("server.toast.stopFailed"), { description: mutationError(error) }),
	});

	const restartMutation = useMutation({
		mutationFn: () => serverCreatorRestart(installDir),
		onSuccess: () => {
			toast.success(t("server.toast.restarted"));
			void invalidateServer();
		},
		onError: (error) =>
			toast.error(t("server.toast.restartFailed"), { description: mutationError(error) }),
	});

	const detectIpMutation = useMutation({
		mutationFn: serverCreatorPublicIp,
		onSuccess: (ip) => {
			setPublicWsUrl(createPublicWsUrl(ip, wsPort));
			toast.success(t("server.toast.ipDetected"));
			void invalidateServer();
		},
		onError: (error) =>
			toast.error(t("server.toast.ipDetectFailed"), { description: mutationError(error) }),
	});

	async function chooseInstallDir() {
		const selected = await openDialog({
			directory: true,
			multiple: false,
			defaultPath: installDir || status?.defaultInstallDir,
		});
		if (typeof selected === "string") {
			setInstallDir(selected);
		}
	}

	async function applySetupCode() {
		const parsed = parseServerSetupCode(setupCode);
		if (!parsed) {
			toast.error(t("toast.connectionImportError"));
			return;
		}

		const localWsUrl = `ws://localhost:${wsPort}/ws`;
		await patchSettings((s) => ({
			...s,
			wsUrl: localWsUrl,
			expertMode: true,
			guildId: parsed.guildId,
			token: parsed.token,
		}));
		setField("guildId", parsed.guildId);
		setField("guildToken", parsed.token);
		void queryClient.invalidateQueries({ queryKey: ["settings"] });
		toast.success(t("server.toast.connected"));
	}

	const installDisabled =
		!installDir ||
		!discordToken ||
		!inviteUrl ||
		!isPublicWsUrlConfigured(publicWsUrl) ||
		installMutation.isPending ||
		installBunMutation.isPending;

	return {
		administratorInvite,
		detectIpPending: detectIpMutation.isPending,
		discordClientId,
		discordToken,
		friendSetupCode,
		installBunPending: installBunMutation.isPending,
		installDir,
		installDisabled,
		installPending: installMutation.isPending,
		inviteUrl,
		logs,
		logsLoading,
		port,
		progress,
		publicWsUrl,
		restartPending: restartMutation.isPending,
		setupCode,
		startPending,
		status,
		statusLoading,
		steps,
		stopPending: stopMutation.isPending,
		wsPort,
		actions: {
			applySetupCode: () => void applySetupCode(),
			chooseInstallDir: () => void chooseInstallDir(),

			detectIp: () => detectIpMutation.mutate(),
			install: () => installMutation.mutate(false),
			installBun: () => installBunMutation.mutate(),
			openInvite: () => inviteUrl && void openUrl(inviteUrl),
			openPortal: () => void openUrl(DISCORD_DEVELOPER_PORTAL_URL),
			repair: () => installMutation.mutate(true),
			restart: () => restartMutation.mutate(),
			setAdministratorInvite: (value: boolean) => setField("administratorInvite", value),
			setDiscordClientId: (value: string) => setField("discordClientId", value),
			setDiscordToken: (value: string) => setField("discordToken", value),
			setInstallDir,
			setPort: (value: string) => setField("port", value),
			setPublicWsUrl,
			setSetupCode: (value: string) => setField("setupCode", value),
			start: () => {
				if (queryClient.isMutating(START_SERVER) === 0) startMutation.mutate();
			},
			stop: () => stopMutation.mutate(),
		},
	};
}
