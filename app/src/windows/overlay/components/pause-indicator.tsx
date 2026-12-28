import { NbBadge } from "@memeover/ui/components/branded/nb-badge";
import { Pause } from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatPausedUntil } from "@/shared/guild-pause";
import { useAppStore } from "@/shared/store";

/** Settings is a tool: the status appears instantly, styled like the overlay health badge. */
export function PauseIndicator() {
	const until = useAppStore((s) => s.guildPausedUntil);
	const { t, i18n } = useTranslation();
	if (until === null) return null;
	const time = formatPausedUntil(until, i18n.language);
	return (
		<NbBadge variant="outline" className="gap-1.5 px-2 py-0.5">
			<Pause className="size-3" aria-hidden="true" />
			{t("overlay.pausedGuild")}{" "}
			{time ? t("overlay.pausedGuildUntil", { time }) : t("overlay.pausedGuildIndefinite")}
		</NbBadge>
	);
}
