import { NbBadge } from "@memeover/ui/components/branded/nb-badge";
import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { useQuery } from "@tanstack/react-query";
import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Bug, ExternalLink, FileText, Scale, ShieldCheck, SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AutostartSwitch } from "@/windows/settings/components/autostart-switch";
import { FullscreenInfoDialog } from "@/windows/settings/components/fullscreen-info-dialog";
import { HistorySettingsCard } from "@/windows/settings/components/history/history-settings-card";
import { LangToggle } from "@/windows/settings/components/lang-toggle";
import { RegisterSection } from "@/windows/settings/components/register-section";
import { ThemeToggle } from "@/windows/settings/components/theme-toggle";
import { UpdateChecker } from "@/windows/settings/components/update-checker";
import { WhatsNewButton } from "@/windows/settings/components/whats-new";

const LEGAL_URL = "https://memeover.simonhazard.com/legal/";

function PreferenceRow({
	label,
	hint,
	htmlFor,
	children,
}: {
	label: string;
	hint?: string;
	/** Set when the control is a single input the label can point at. */
	htmlFor?: string;
	children: ReactNode;
}) {
	return (
		<div className="memo-register-row">
			<div className="min-w-0">
				{htmlFor ? (
					<label htmlFor={htmlFor} className="cursor-pointer text-sm font-text text-foreground">
						{label}
					</label>
				) : (
					<span className="text-sm font-text text-foreground">{label}</span>
				)}
				{hint && <p className="text-xs font-text text-muted-foreground">{hint}</p>}
			</div>
			{children}
		</div>
	);
}

export function SettingsPage() {
	const { t } = useTranslation();

	const { data: appVersion } = useQuery({
		queryKey: ["app-version"],
		queryFn: getVersion,
		staleTime: Number.POSITIVE_INFINITY,
	});

	return (
		<div className="memo-page">
			<div className="memo-register mx-auto max-w-4xl space-y-6">
				<header className="memo-page-heading flex flex-wrap items-start justify-between gap-3">
					<div>
						<h1 className="font-display text-2xl tracking-wide">{t("settings.title")}</h1>
						<p className="mt-0.5 text-sm font-text text-muted-foreground">
							{t("settings.subtitle")}
						</p>
					</div>
					<div className="mt-1 flex shrink-0 items-center gap-2">
						<WhatsNewButton />
						<NbBadge className="bg-secondary-500 px-2 py-0.5 text-white">
							{appVersion ? `v${appVersion}` : "v—"}
						</NbBadge>
					</div>
				</header>

				<RegisterSection title={t("about.preferences")} icon={SlidersHorizontal}>
					<PreferenceRow label={t("about.language")}>
						<LangToggle />
					</PreferenceRow>
					<PreferenceRow label={t("about.theme")}>
						<ThemeToggle />
					</PreferenceRow>
					<PreferenceRow
						label={t("settings.autostart")}
						hint={t("settings.autostart_hint")}
						htmlFor="autostart"
					>
						<AutostartSwitch id="autostart" />
					</PreferenceRow>
					<PreferenceRow label={t("notice.gaming_compat")}>
						<FullscreenInfoDialog />
					</PreferenceRow>
				</RegisterSection>

				<HistorySettingsCard />

				<RegisterSection title={t("about.privacyTitle")} icon={ShieldCheck}>
					<div className="memo-register-detail space-y-3">
						<p className="mt-1 text-sm font-text text-muted-foreground">{t("about.privacyDesc")}</p>
						<ul className="list-disc space-y-1 pl-4 text-sm leading-relaxed font-text text-muted-foreground">
							<li>{t("about.privacyLocal")}</li>
							<li>{t("about.privacyHosted")}</li>
						</ul>
						<div className="flex flex-wrap gap-2">
							<NbButton size="sm" variant="outline" onClick={() => openUrl(LEGAL_URL)}>
								<FileText className="size-3.5" aria-hidden="true" />
								{t("about.privacyPolicy")}
							</NbButton>
							<NbButton size="sm" variant="outline" onClick={() => openUrl(LEGAL_URL)}>
								<Scale className="size-3.5" aria-hidden="true" />
								{t("about.legalNotice")}
							</NbButton>
						</div>
					</div>
				</RegisterSection>

				<RegisterSection title={t("about.bugReportTitle")} icon={Bug}>
					<div className="memo-register-detail space-y-3">
						<p className="mt-1 text-sm font-text text-muted-foreground">
							{t("about.bugReportDesc")}
						</p>
						<NbButton
							size="sm"
							onClick={() => openUrl("https://github.com/SimonHazard/MemeOver/issues")}
						>
							<ExternalLink className="size-3.5" aria-hidden="true" />
							{t("about.bugReportButton")}
						</NbButton>
					</div>
				</RegisterSection>

				<UpdateChecker />
			</div>
		</div>
	);
}
