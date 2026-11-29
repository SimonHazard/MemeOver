import { tryParseUrl } from "@memeover/shared";
import { NbBadge } from "@memeover/ui/components/branded/nb-badge";
import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { Alert, AlertDescription } from "@memeover/ui/components/ui/alert";
import { Button } from "@memeover/ui/components/ui/button";
import { Separator } from "@memeover/ui/components/ui/separator";
import { NB_BTN_DISABLED, NB_BTN_LG, NB_SHADOW_LG } from "@memeover/ui/lib/nb-classes";
import { cn } from "@memeover/ui/lib/utils";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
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
import { ConnectionCredentialsFields } from "./connection-fields";
import { ConnectionMethods, useConnectionMethods } from "./connection-methods";
import { Monogram, tileColor } from "./discord-panel";
import type { SetupValues } from "./schema";
import {
	connectedWithDiscord,
	type DiscordConnection,
	rememberConnectionMethod,
} from "./use-discord-login";

interface SetupFormProps {
	initialData: Settings;
	wsStatus: WsStatus;
}

/**
 * The dashboard's bot connection. A working connection folds into a one-line summary so the
 * history below stays in view; a missing or failing one opens the editor.
 */
export function SetupForm({ initialData, wsStatus }: SetupFormProps) {
	const wsRevokedReason = useAppStore((s) => s.wsRevokedReason);
	const lastJoinError = useAppStore((s) => s.lastJoinError);
	const queryClient = useQueryClient();
	const { t } = useTranslation();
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
	// In code mode the hidden fields hold the saved values, so only a freshly read code may submit.
	const [codeReady, setCodeReady] = useState(false);
	// Remounting the fields clears the pasted code once it has been saved.
	const [fieldsKey, setFieldsKey] = useState(0);

	const { mutateAsync: save, isPending } = useMutation({
		mutationFn: async (values: SetupValues | DiscordConnection) => {
			await patchSettings((s) => ({ ...s, ...values }));
		},
		onSuccess: async () => {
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
		onSubmit: async ({ value }) => {
			// A server list answer still in flight must not replace what is being saved here.
			methods.discord.leave();
			await save(value);
			rememberConnectionMethod("classic");
			setSavedMethod("classic");
			// Only a classic save clears its pasted code; a Discord choice leaves the draft alone.
			setCodeReady(false);
			setFieldsKey((key) => key + 1);
		},
	});

	const methods = useConnectionMethods({
		official,
		initialMethod: !official || (hasConnection && savedMethod === "classic") ? "code" : "discord",
		onConnect: async (credentials) => {
			await save(credentials);
			setSavedMethod("discord");
			if (!form.state.isDirty) form.reset({ ...form.state.values, ...credentials });
		},
	});

	const guildName = methods.discord.guilds.find((guild) => guild.id === initialData.guildId)?.name;
	const host = tryParseUrl(initialData.wsUrl)?.host ?? initialData.wsUrl;
	const summaryDetail = !official
		? t("connection.viaSelfHosted", { host })
		: savedMethod === "discord"
			? t("connection.viaDiscord")
			: t("connection.viaCode");
	const open = !hasConnection || editing;
	// A first connection only shows its summary once the saved settings come back, so wait for it.
	useEffect(() => {
		if (open || !returnFocus.current || !toggleRef.current) return;
		returnFocus.current = false;
		toggleRef.current.focus();
	}, [open]);

	return (
		<>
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

			<NbCard>
				<div className="space-y-5">
					<div className="flex items-center justify-between">
						<h2 className="font-display text-base tracking-wide">{t("connection.title")}</h2>
						<NbBadge
							variant={statusVariant(wsStatus)}
							className="px-2 py-0.5 transition-[color,background-color,border-color] duration-200 ease-out"
						>
							<StatusLabel status={wsStatus} label={t(`status.${wsStatus}`)} />
						</NbBadge>
					</div>
					<Separator />

					{hasConnection && (
						<div className="flex items-center gap-3">
							<Monogram
								label={guildName ?? "#"}
								className={cn("rounded-md", tileColor(initialData.guildId))}
							/>
							<div className="min-w-0 flex-1 font-text">
								<p className="truncate font-semibold">
									{guildName ?? t("connection.serverFallback", { id: initialData.guildId })}
								</p>
								<p className="truncate text-xs text-muted-foreground">{summaryDetail}</p>
							</div>
							<NbButton
								ref={toggleRef}
								type="button"
								variant="outline"
								size="sm"
								aria-expanded={open}
								aria-controls={editorId}
								onClick={() => setEditing((value) => !value)}
							>
								{/* Both labels share one cell so the button keeps its width when it flips. */}
								<span className="grid">
									<span className={cn("col-start-1 row-start-1", open && "invisible")}>
										{t("connection.change")}
									</span>
									<span className={cn("col-start-1 row-start-1", !open && "invisible")}>
										{t("connection.close")}
									</span>
								</span>
								<ChevronDown aria-hidden="true" className="disclosure-chevron size-3.5" />
							</NbButton>
						</div>
					)}

					<Collapsible keepMounted open={open}>
						<div
							ref={editorRef}
							id={editorId}
							className={cn(hasConnection && "border-t-2 border-foreground/10 pt-5")}
						>
							<ConnectionMethods
								methods={methods}
								saving={isPending}
								savedGuildId={official && initialData.token ? initialData.guildId : undefined}
							>
								<form
									className="space-y-5"
									onSubmit={(event) => {
										event.preventDefault();
										if (!form.state.values.expertMode && !codeReady) return;
										// Persistence failures are already reported by the mutation toast.
										void form.handleSubmit().catch(() => {});
									}}
								>
									<div className="space-y-4">
										<ConnectionCredentialsFields
											key={fieldsKey}
											form={form}
											defaultWsUrl={DEFAULT_WS_URL}
											inputClassName="border-2 border-input focus:border-foreground"
											onCodeChange={(parsed) => setCodeReady(parsed !== null)}
										/>
									</div>
									<form.Subscribe selector={(s) => [s.isSubmitting, s.values] as const}>
										{([isSubmitting, values]) => (
											<Button
												type="submit"
												disabled={
													isSubmitting ||
													(values.expertMode
														? !values.wsUrl || !values.guildId || !values.token
														: !codeReady)
												}
												className={cn(NB_BTN_LG, NB_BTN_DISABLED, "w-full")}
											>
												{isSubmitting ? t("connection.saving") : t("connection.save")}
											</Button>
										)}
									</form.Subscribe>
								</form>
							</ConnectionMethods>
						</div>
					</Collapsible>
				</div>
			</NbCard>
		</>
	);
}
