import { tryParseUrl } from "@memeover/shared";
import { NbBadge } from "@memeover/ui/components/branded/nb-badge";
import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { Alert, AlertDescription } from "@memeover/ui/components/ui/alert";
import { Button } from "@memeover/ui/components/ui/button";
import { Skeleton } from "@memeover/ui/components/ui/skeleton";
import { NB_BTN_DISABLED, NB_BTN_LG, NB_SHADOW_LG } from "@memeover/ui/lib/nb-classes";
import { cn } from "@memeover/ui/lib/utils";
import { useForm, useStore } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown } from "lucide-react";
import { type Ref, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Collapsible } from "@/components/motion/collapsible";
import { StatusLabel } from "@/components/motion/status-label";
import { statusVariant } from "@/shared/helpers";
import { joinErrorKey } from "@/shared/join-error";
import { reloadOverlay } from "@/shared/overlay-window";
import { patchSettings } from "@/shared/settings";
import { useAppStore } from "@/shared/store";
import { DEFAULT_WS_URL, type Settings, type WsStatus } from "@/shared/types";
import { memoForVersion } from "../../assets/memo-variants";
import { useAppVersion } from "../../hooks/use-app-version";
import { usePageWork } from "../../settings-close";
import { OverflowName } from "../overflow-name";
import { PeoplePanel } from "../people/people-panel";
import { usePeople } from "../people/use-people";
import { UserCountIndicator } from "../user-count-indicator";
import { useConnectionCode } from "./connection-code";
import { ConnectionCredentialsFields } from "./connection-fields";
import { ConnectionMethods, useConnectionMethods } from "./connection-methods";
import type { SetupValues } from "./schema";
import {
	connectedWithDiscord,
	type DiscordConnection,
	lastServerName,
	rememberConnectionMethod,
	rememberServerName,
} from "./use-discord-login";

export interface SetupFormHandle {
	/** Starts the Discord sign-in where its progress can be followed. */
	signIn: () => void;
}

interface SetupFormProps {
	initialData: Settings;
	wsStatus: WsStatus;
	ref?: Ref<SetupFormHandle>;
}

/**
 * The dashboard's bot connection. A working connection folds into a one-line summary so the
 * history below stays in view; a missing or failing one opens the editor.
 */
export function SetupForm({ initialData, wsStatus, ref }: SetupFormProps) {
	const wsRevokedReason = useAppStore((s) => s.wsRevokedReason);
	const lastJoinError = useAppStore((s) => s.lastJoinError);
	const queryClient = useQueryClient();
	const { t } = useTranslation();
	const appVersion = useAppVersion();
	const editorId = useId();
	const editorRef = useRef<HTMLDivElement>(null);
	const toggleRef = useRef<HTMLButtonElement>(null);
	// Set when a save folds the editor around the focused control.
	const returnFocus = useRef(false);

	const hasConnection = Boolean(initialData.token && initialData.guildId);
	const official = initialData.wsUrl === DEFAULT_WS_URL;
	const [savedMethod, setSavedMethod] = useState<"discord" | "classic">(() =>
		connectedWithDiscord() ? "discord" : "classic",
	);
	const [editing, setEditing] = useState(() => !hasConnection || wsStatus === "error");
	// A connection that starts failing reopens the editor; the person can still fold it again.
	const [seenStatus, setSeenStatus] = useState(wsStatus);
	if (seenStatus !== wsStatus) {
		setSeenStatus(wsStatus);
		if (wsStatus === "error") setEditing(true);
	}
	const code = useConnectionCode(initialData.wsUrl);

	const { mutateAsync: save, isPending } = useMutation({
		mutationFn: (values: SetupValues | DiscordConnection) =>
			patchSettings((s) => ({ ...s, ...values })),
		onSuccess: async (saved) => {
			queryClient.setQueryData(["settings"], saved);
			void queryClient.invalidateQueries({ queryKey: ["settings"] });
			// A server button disables itself while connecting, which can drop focus to the page first.
			const active = document.activeElement;
			returnFocus.current =
				active === document.body || (editorRef.current?.contains(active) ?? false);
			setEditing(false);
			try {
				await reloadOverlay();
			} catch {} // best-effort: overlay may not be open yet
			toast.success(t("toast.connectionSaved"));
		},
		onError: () => {
			toast.error(t("toast.settingsError"));
		},
	});

	const form = useForm({
		defaultValues: {
			wsUrl: initialData.wsUrl,
			expertMode: initialData.expertMode,
			guildId: initialData.guildId,
			token: initialData.token,
		} satisfies SetupValues,
		onSubmit: ({ value }) => saveClassic(value),
	});
	const hasDraft = useStore(form.store, (state) => state.isDirty) || code.value !== "";
	usePageWork(hasDraft);

	const methods = useConnectionMethods({
		official,
		initialMethod: !official || (hasConnection && savedMethod === "classic") ? "code" : "discord",
		onConnect: async (credentials) => {
			await save(credentials);
			setSavedMethod("discord");
			if (!form.state.isDirty) form.reset({ ...form.state.values, ...credentials });
		},
	});

	async function saveClassic(values: SetupValues) {
		if (!methods.discord.leavePanel()) return;
		await save(values);
		rememberConnectionMethod("classic");
		setSavedMethod("classic");
		const hasExpertDraft = (["wsUrl", "guildId", "token"] as const).some(
			(name) => form.getFieldMeta(name)?.isDirty,
		);
		if (values.expertMode || !hasExpertDraft) form.reset(values);
		code.clear();
	}

	const discord = methods.discord;
	const listedName = official
		? discord.guilds.find((guild) => guild.id === initialData.guildId)?.name
		: undefined;
	const listLoading =
		official &&
		!listedName &&
		!discord.error &&
		(discord.status === null || discord.action === "load" || discord.action === "refresh");
	const guildName = listedName ?? (listLoading ? lastServerName(initialData.guildId) : undefined);
	const nameLoading = listLoading && !guildName;
	// A failed request says nothing about the server. An expired session counts as signed out.
	const listAnswered =
		official && !listLoading && (!discord.error || discord.status === "available");
	useEffect(() => {
		if (listAnswered) rememberServerName(initialData.guildId, listedName);
	}, [initialData.guildId, listAnswered, listedName]);
	const host = tryParseUrl(initialData.wsUrl)?.host ?? initialData.wsUrl;
	const summaryDetail = !official
		? t("connection.viaSelfHosted", { host })
		: savedMethod === "discord"
			? t("connection.viaDiscord")
			: t("connection.viaCode");
	const open = !hasConnection || editing;
	const people = usePeople(initialData.wsUrl);
	const cardRef = useRef<HTMLDivElement>(null);

	useImperativeHandle(ref, () => ({
		signIn: () => {
			// The open editor covers the people, and shows the same sign-in on its Discord tab.
			if (open) methods.choose("discord");
			void discord.start();
			cardRef.current?.scrollIntoView({ block: "nearest" });
		},
	}));

	// A first connection only shows its summary once the saved settings come back, so wait for it.
	useEffect(() => {
		if (open || isPending || !returnFocus.current || !toggleRef.current) return;
		returnFocus.current = false;
		toggleRef.current.focus();
	}, [isPending, open]);

	return (
		<section aria-labelledby="dashboard-connection-title" className="memo-dashboard-section">
			<header className="space-y-3">
				<h2 id="dashboard-connection-title" className="font-display text-xl tracking-wide">
					{t("connection.title")}
				</h2>
				<Collapsible open={wsStatus === "error"}>
					<Alert
						variant="destructive"
						className={`border-2 border-foreground bg-destructive/10 ${NB_SHADOW_LG}`}
					>
						<AlertDescription>
							{t(
								wsRevokedReason === "TOKEN_ROTATED"
									? "connection.tokenRotated"
									: wsRevokedReason === "GUILD_UNREGISTERED"
										? "connection.guildUnregistered"
										: joinErrorKey(lastJoinError),
							)}
						</AlertDescription>
					</Alert>
				</Collapsible>
			</header>

			<NbCard
				ref={cardRef}
				className="memo-club"
				data-editor-open={open || undefined}
				data-people={(people !== null && !open) || undefined}
			>
				<div className="memo-club-poster">
					<img
						className="memo-club-mascot"
						src={memoForVersion(appVersion)}
						alt=""
						width={56}
						height={59}
					/>
					<div className="memo-club-copy">
						{hasConnection &&
							(nameLoading ? (
								<div role="status">
									<span className="sr-only">{t("connection.serverLoading")}</span>
									<div className="memo-club-name" aria-hidden="true">
										<Skeleton className="h-[1lh] w-48 max-w-full bg-current/20 [animation-duration:4s]" />
									</div>
								</div>
							) : (
								<OverflowName
									className={cn("memo-club-name", !guildName && "memo-club-name-fallback")}
									text={guildName ?? t("connection.serverFallback")}
								/>
							))}
						<div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
							<NbBadge
								variant={statusVariant(wsStatus)}
								className={cn(
									"transition-[color,background-color,border-color] duration-200 ease-out motion-reduce:transition-none",
									wsStatus === "connected" &&
										"gap-1.5 border-0 bg-transparent p-0 font-text text-sm font-semibold tracking-normal text-foreground",
								)}
							>
								{wsStatus === "connected" && (
									<span
										aria-hidden="true"
										className="grid size-4 place-items-center rounded-full bg-emerald-800 text-white"
									>
										<Check className="size-3" strokeWidth={3} />
									</span>
								)}
								<StatusLabel status={wsStatus} label={t(`status.${wsStatus}`)} />
							</NbBadge>
							{hasConnection && (
								<p className="min-w-0 wrap-anywhere font-text text-sm">{summaryDetail}</p>
							)}
						</div>

						{hasConnection ? (
							<NbButton
								ref={toggleRef}
								type="button"
								variant="outline"
								size="sm"
								aria-expanded={open}
								aria-controls={editorId}
								disabled={isPending}
								onClick={() => {
									if (open && !methods.discord.leavePanel()) return;
									if (!open) methods.resetChoice();
									setEditing(!open);
								}}
							>
								{/* Both labels share one cell so the button keeps its width when it flips. */}
								<span className="grid">
									<span className="memo-connection-label" aria-hidden={open}>
										{t("connection.change")}
									</span>
									<span className="memo-connection-label" aria-hidden={!open}>
										{t("connection.close")}
									</span>
								</span>
								<ChevronDown aria-hidden="true" className="disclosure-chevron size-3.5" />
							</NbButton>
						) : (
							<p className="font-text text-sm">{t("app.subtitle")}</p>
						)}
					</div>
					<div className="memo-club-count">
						<UserCountIndicator wsStatus={wsStatus} />
					</div>
				</div>

				<Collapsible keepMounted open={open}>
					<div ref={editorRef} id={editorId} className="memo-club-editor">
						<ConnectionMethods
							methods={methods}
							saving={isPending}
							savedGuildId={official && initialData.token ? initialData.guildId : undefined}
						>
							<form
								className="space-y-4"
								method="post"
								onSubmit={(event) => {
									event.preventDefault();
									if (!open || !methods.classicShown || isPending || form.state.isSubmitting)
										return;
									// Persistence failures are already reported by the mutation toast.
									if (form.state.values.expertMode) {
										void form.handleSubmit().catch(() => {});
									} else if (code.values) {
										void saveClassic(code.values).catch(() => {});
									}
								}}
							>
								<ConnectionCredentialsFields
									form={form}
									code={code}
									saving={isPending}
									defaultWsUrl={DEFAULT_WS_URL}
									inputClassName="border-2 border-input focus:border-foreground"
									expertModeFirst
								/>
								<form.Subscribe selector={(s) => [s.isSubmitting, s.values] as const}>
									{([isSubmitting, values]) => (
										<Button
											type="submit"
											disabled={
												isPending ||
												isSubmitting ||
												(values.expertMode
													? !values.wsUrl || !values.guildId || !values.token
													: !code.values)
											}
											className={cn(NB_BTN_LG, NB_BTN_DISABLED, "w-full")}
										>
											{isPending || isSubmitting ? t("connection.saving") : t("connection.save")}
										</Button>
									)}
								</form.Subscribe>
							</form>
						</ConnectionMethods>
					</div>
				</Collapsible>
				{people && !open && (
					<PeoplePanel people={people} discord={discord} mutedAuthors={initialData.mutedAuthors} />
				)}
			</NbCard>
		</section>
	);
}
