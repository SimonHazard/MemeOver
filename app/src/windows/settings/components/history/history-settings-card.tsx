import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { NbSwitch } from "@memeover/ui/components/branded/nb-switch";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ConfirmActionButton } from "@/components/confirm-action-button";
import { clearHistory, purgeExpiredHistory } from "@/shared/history";
import { loadSettings, patchSettings } from "@/shared/settings";
import { RegisterSection } from "../register-section";
import { MutedAuthors } from "./muted-authors";

/** Local history retention and the moderation choices made from history items. */
export function HistorySettingsCard() {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: loadSettings });

	const { mutate: setAutoPurge, isPending: isSavingPurge } = useMutation({
		mutationFn: async (historyAutoPurge: boolean) => {
			await patchSettings((settings) => ({ ...settings, historyAutoPurge }));
			if (historyAutoPurge) await purgeExpiredHistory();
		},
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: ["settings"] });
			void queryClient.invalidateQueries({ queryKey: ["history"] });
		},
		onError: () => toast.error(t("toast.settingsError")),
	});
	const { mutate: cleanNow, isPending: isCleaning } = useMutation({
		mutationFn: () => purgeExpiredHistory(),
		onSuccess: (count) => {
			void queryClient.invalidateQueries({ queryKey: ["history"] });
			toast.success(count ? t("toast.historyPurged", { count }) : t("history.nothingToPurge"));
		},
		onError: () => toast.error(t("toast.clearError")),
	});
	const { mutate: clearAll } = useMutation({
		mutationFn: clearHistory,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: ["history"] });
			toast.success(t("toast.historyCleared"));
		},
		onError: () => toast.error(t("toast.clearError")),
	});

	return (
		<RegisterSection title={t("history.settingsTitle")} icon={History}>
			<div className="memo-register-row">
				<div>
					<label htmlFor="history-auto-purge" className="cursor-pointer text-sm font-text">
						{t("history.autoPurge")}
					</label>
					<p className="text-xs text-muted-foreground">{t("history.autoPurgeHint")}</p>
				</div>
				<NbSwitch
					id="history-auto-purge"
					checked={settings?.historyAutoPurge ?? true}
					disabled={!settings || isSavingPurge}
					onCheckedChange={(checked) => setAutoPurge(checked)}
					className="shrink-0"
				/>
			</div>
			<div className="memo-register-detail flex flex-wrap gap-2">
				<NbButton variant="outline" size="sm" disabled={isCleaning} onClick={() => cleanNow()}>
					{t("history.cleanNow")}
				</NbButton>
				<ConfirmActionButton
					label={t("about.clearLocalHistory")}
					title={t("history.clearConfirmTitle")}
					description={t("history.clearConfirmDesc")}
					confirmLabel={t("about.clearLocalHistory")}
					onConfirm={() => clearAll()}
				/>
			</div>
			{settings && (
				<div className="memo-register-detail">
					<MutedAuthors settings={settings} />
				</div>
			)}
		</RegisterSection>
	);
}
