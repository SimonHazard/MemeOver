import { Skeleton } from "@memeover/ui/components/ui/skeleton";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { loadSettings } from "@/shared/settings";
import { useAppStore } from "@/shared/store";
import { DEFAULT_SETTINGS, type Settings } from "@/shared/types";
import { HistoryFeed } from "@/windows/settings/components/history/history-feed";
import { OnboardingWizard } from "@/windows/settings/components/onboarding-wizard";
import { SetupForm } from "@/windows/settings/components/setup-form/setup-form";
import { isFirstInstall } from "@/windows/settings/onboarding-state";

export function SetupPage() {
	const { data: saved, isLoading } = useQuery({
		queryKey: ["settings"],
		queryFn: loadSettings,
	});

	if (isLoading) {
		return (
			<div className="p-5">
				<div className="mx-auto max-w-2xl space-y-5">
					<Skeleton className="h-4 w-64 max-w-full" />
					<Skeleton className="h-40 w-full rounded-xl" />
					<Skeleton className="h-32 w-full rounded-xl" />
				</div>
			</div>
		);
	}

	return <SetupContent saved={saved ?? DEFAULT_SETTINGS} />;
}

function SetupContent({ saved }: { saved: Settings }) {
	const { t } = useTranslation();
	const wsStatus = useAppStore((s) => s.wsStatus);
	// Keep an already-started wizard mounted after saving the connection,
	// so its final step remains available until the user finishes or skips it.
	const [showWizard, setShowWizard] = useState(() => isFirstInstall(saved));

	if (showWizard) {
		return <OnboardingWizard onComplete={() => setShowWizard(false)} />;
	}

	return (
		<div className="memo-dashboard">
			<p className="memo-dashboard-heading font-text text-sm text-muted-foreground">
				{t("app.subtitle")}
			</p>
			<div className="memo-dashboard-layout">
				<SetupForm initialData={saved} wsStatus={wsStatus} />
				<HistoryFeed />
			</div>
		</div>
	);
}
