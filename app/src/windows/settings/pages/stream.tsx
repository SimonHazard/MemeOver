import { NbBadge } from "@memeover/ui/components/branded/nb-badge";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useTauriEventVersion } from "@/hooks/useTauriEvent";
import { BrowserSourceCard } from "@/windows/settings/components/stream/browser-source-card";
import { DesktopMuteCard } from "@/windows/settings/components/stream/desktop-mute-card";
import { StreamIssues } from "@/windows/settings/components/stream/stream-issues";
import { TwitchCard } from "@/windows/settings/components/stream/twitch-card";

// ─── Component ────────────────────────────────────────────────────────────────

export function StreamPage() {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	// The tray mute writes settings outside React: refresh the cards when it does.
	const settingsVersion = useTauriEventVersion("settings-changed");
	useEffect(() => {
		if (settingsVersion > 0) void queryClient.invalidateQueries({ queryKey: ["settings"] });
	}, [settingsVersion, queryClient]);

	return (
		<div className="memo-page">
			<div className="mx-auto max-w-6xl space-y-5">
				<div role="note" className="flex items-center gap-3 text-sm text-muted-foreground">
					<NbBadge variant="secondary">{t("stream.beta.badge")}</NbBadge>
					<p>{t("stream.beta.text")}</p>
				</div>
				<div className="memo-stream-grid">
					<BrowserSourceCard />
					<TwitchCard />
					<DesktopMuteCard />
					<StreamIssues />
				</div>
			</div>
		</div>
	);
}
