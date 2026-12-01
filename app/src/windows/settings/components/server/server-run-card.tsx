import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { Separator } from "@memeover/ui/components/ui/separator";
import { Loader2, Play, RefreshCw, Square } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ServerCreatorStatus } from "@/shared/server-creator";
import { StatusBadge } from "./status-badge";

export function ServerRunCard({
	status,
	wsPort,
	startPending,
	stopPending,
	restartPending,
	onStart,
	onStop,
	onRestart,
}: {
	status?: ServerCreatorStatus;
	wsPort: number;
	startPending: boolean;
	stopPending: boolean;
	restartPending: boolean;
	onStart: () => void;
	onStop: () => void;
	onRestart: () => void;
}) {
	const { t } = useTranslation();
	const StartIcon = startPending ? Loader2 : Play;
	const StopIcon = stopPending ? Loader2 : Square;
	const RestartIcon = restartPending ? Loader2 : RefreshCw;

	return (
		<NbCard>
			<div className="flex flex-col gap-4">
				<div className="flex items-start justify-between gap-3">
					<div>
						<h2 className="font-display text-base tracking-wide">{t("server.run.title")}</h2>
						<p className="mt-1 font-text text-sm text-muted-foreground">{t("server.run.desc")}</p>
					</div>
					<StatusBadge status={status} />
				</div>
				<Separator />
				<div
					className="flex flex-wrap gap-2"
					aria-busy={startPending || stopPending || restartPending}
				>
					<NbButton
						disabled={!status?.installed || !!status?.running || !!status?.healthy || startPending}
						onClick={onStart}
					>
						<StartIcon
							className={startPending ? "size-4 motion-safe:animate-spin" : "size-4"}
							aria-hidden="true"
						/>
						{t("server.run.start")}
					</NbButton>
					<NbButton variant="outline" disabled={!status?.running || stopPending} onClick={onStop}>
						<StopIcon
							className={stopPending ? "size-4 motion-safe:animate-spin" : "size-4"}
							aria-hidden="true"
						/>
						{t("server.run.stop")}
					</NbButton>
					<NbButton
						variant="outline"
						disabled={!status?.installed || restartPending}
						onClick={onRestart}
					>
						<RestartIcon
							className={restartPending ? "size-4 motion-safe:animate-spin" : "size-4"}
							aria-hidden="true"
						/>
						{t("server.run.restart")}
					</NbButton>
				</div>
				<p className="break-all font-mono text-xs text-muted-foreground">
					{status?.healthUrl ?? `http://localhost:${wsPort}/health`}
				</p>
			</div>
		</NbCard>
	);
}
