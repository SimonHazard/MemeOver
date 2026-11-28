import { NbBadge } from "@memeover/ui/components/branded/nb-badge";
import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { NbSwitch } from "@memeover/ui/components/branded/nb-switch";
import { Alert, AlertDescription } from "@memeover/ui/components/ui/alert";
import { Button } from "@memeover/ui/components/ui/button";
import { Label } from "@memeover/ui/components/ui/label";
import { Separator } from "@memeover/ui/components/ui/separator";
import { NB_BTN_DISABLED, NB_BTN_LG, NB_SHADOW_LG } from "@memeover/ui/lib/nb-classes";
import { cn } from "@memeover/ui/lib/utils";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { useEffect, useState } from "react";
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
import { UserCountIndicator } from "@/windows/settings/components/user-count-indicator";
import { ConnectionCredentialsFields } from "./connection-fields";
import { ConnectionMethods, useConnectionMethods } from "./connection-methods";
import type { SetupValues } from "./schema";
import {
	connectedWithDiscord,
	type DiscordConnection,
	rememberConnectionMethod,
} from "./use-discord-login";

// ─── Types ────────────────────────────────────────────────────────────────────

interface SetupFormProps {
	initialData: Settings;
	wsStatus: WsStatus;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function SetupForm({ initialData, wsStatus }: SetupFormProps) {
	const wsRevokedReason = useAppStore((s) => s.wsRevokedReason);
	const lastJoinError = useAppStore((s) => s.lastJoinError);
	const queryClient = useQueryClient();
	const { t } = useTranslation();

	// ── Autostart ─────────────────────────────────────────────────────────────

	const [autostart, setAutostart] = useState<boolean>(false);
	useEffect(() => {
		void isEnabled().then(setAutostart);
	}, []);

	const handleAutostartChange = async (checked: boolean) => {
		try {
			if (checked) {
				await enable();
			} else {
				await disable();
			}
			setAutostart(checked);
		} catch {
			toast.error(t("toast.autostartError"));
		}
	};

	// ── Mutation ──────────────────────────────────────────────────────────────

	const { mutateAsync: save, isPending } = useMutation({
		mutationFn: async (values: SetupValues | DiscordConnection) => {
			await patchSettings((s) => ({ ...s, ...values }));
		},
		onSuccess: async () => {
			void queryClient.invalidateQueries({ queryKey: ["settings"] });
			try {
				await reloadOverlay();
			} catch {} // best-effort: overlay may not be open yet
			toast.success(t("toast.connectionSaved"));
		},
		onError: () => {
			toast.error(t("toast.settingsError"));
		},
	});

	// ── Form ──────────────────────────────────────────────────────────────────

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
		},
	});

	// ── Connection methods ────────────────────────────────────────────────────

	const official = initialData.wsUrl === DEFAULT_WS_URL;
	const methods = useConnectionMethods({
		official,
		// Someone who saved the classic form keeps finding it open, as before.
		classicInitiallyOpen: Boolean(initialData.token) && !connectedWithDiscord(),
		onConnect: async (credentials) => {
			await save(credentials);
			if (!form.state.isDirty) form.reset({ ...form.state.values, ...credentials });
		},
	});

	return (
		<div className="p-5">
			<div className="mx-auto max-w-2xl space-y-5">
				{/* ── Header ── */}
				<div className="flex items-start justify-between gap-3">
					<div>
						<h1 className="font-display text-2xl tracking-wide">{t("app.title")}</h1>
						<p className="text-sm text-muted-foreground mt-0.5 font-text">{t("app.subtitle")}</p>
					</div>
					<UserCountIndicator wsStatus={wsStatus} />
				</div>

				{/* ── WS error alert ── */}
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

				{/* ── Connection Card ── */}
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
						<ConnectionMethods
							methods={methods}
							saving={isPending}
							savedGuildId={official && initialData.token ? initialData.guildId : undefined}
						>
							<form
								className="space-y-5"
								onSubmit={(event) => {
									event.preventDefault();
									// Persistence failures are already reported by the mutation toast.
									void form.handleSubmit().catch(() => {});
								}}
							>
								<div className="space-y-4">
									<ConnectionCredentialsFields
										form={form}
										defaultWsUrl={DEFAULT_WS_URL}
										inputClassName="border-2 border-input focus:border-foreground"
										showExpertToggle
									/>
								</div>
								<form.Subscribe selector={(s) => [s.isSubmitting, s.values] as const}>
									{([isSubmitting, values]) => (
										<Button
											type="submit"
											disabled={isSubmitting || !values.wsUrl || !values.guildId || !values.token}
											className={cn(NB_BTN_LG, NB_BTN_DISABLED, "w-full")}
										>
											{isSubmitting ? t("connection.saving") : t("connection.save")}
										</Button>
									)}
								</form.Subscribe>
							</form>
						</ConnectionMethods>
					</div>
				</NbCard>
				{/* ── Autostart Card ── */}
				{/* Le toggle ne passe pas par le TanStack Form intentionnellement : l'autostart est une action système immédiate (write dans le registre/LaunchAgent), pas une valeur à valider et soumettre en batch avec d'autres champs — d'où le useState + useEffect direct.  */}
				<NbCard>
					<div className="flex items-center justify-between gap-4">
						<div className="space-y-0.5">
							<Label
								className="font-display tracking-wide text-sm cursor-pointer"
								htmlFor="autostart"
							>
								{t("settings.autostart")}
							</Label>
							<p className="text-xs text-muted-foreground font-text">
								{t("settings.autostart_hint")}
							</p>
						</div>
						<NbSwitch
							id="autostart"
							checked={autostart}
							onCheckedChange={(checked) => void handleAutostartChange(checked)}
							className="shrink-0"
						/>
					</div>
				</NbCard>
			</div>
		</div>
	);
}
