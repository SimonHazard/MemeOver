import { NbBadge } from "@memeover/ui/components/branded/nb-badge";
import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { Skeleton } from "@memeover/ui/components/ui/skeleton";
import { useTranslation } from "react-i18next";
import type { ServerCreatorStatus } from "@/shared/server-creator";
import { StatusBadge } from "./status-badge";

export function ServerStatusCard({
	status,
	loading,
	wsPort,
}: {
	status?: ServerCreatorStatus;
	loading: boolean;
	wsPort: number;
}) {
	const { t } = useTranslation();

	return (
		<NbCard
			role="region"
			aria-labelledby="server-local-status-title"
			className="memo-server-status"
		>
			<div className="min-w-0 space-y-2">
				<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
					<h1 id="server-local-status-title" className="font-display text-xl tracking-wide">
						{t("server.status.title")}
					</h1>
					<div aria-live="polite" className="flex items-center">
						{loading ? <Skeleton className="h-5 w-14" /> : <StatusBadge status={status} />}
					</div>
				</div>
				<p className="max-w-[52ch] font-text text-sm text-muted-foreground">
					{t("server.subtitle")}
				</p>
			</div>
			<div className="min-w-0 space-y-2">
				<div className="flex flex-wrap gap-2">
					{loading &&
						["bun", "git", "installed", "configured"].map((name) => (
							<Skeleton key={name} className="h-6 w-20" />
						))}
					{status && (
						<>
							<NbBadge variant={status.bunAvailable ? "default" : "outline"}>
								Bun {status.bunAvailable ? t("server.status.ok") : t("server.status.missing")}
							</NbBadge>
							<NbBadge variant={status.gitAvailable ? "default" : "outline"}>
								Git {status.gitAvailable ? t("server.status.ok") : t("server.status.missing")}
							</NbBadge>
							<NbBadge variant={status.installed ? "default" : "outline"}>
								{status.installed ? t("server.status.installed") : t("server.status.notInstalled")}
							</NbBadge>
							<NbBadge variant={status.configured ? "default" : "outline"}>
								{status.configured
									? t("server.status.configured")
									: t("server.status.notConfigured")}
							</NbBadge>
						</>
					)}
				</div>
				<p className="break-all font-mono text-xs text-muted-foreground">
					{status?.localWsUrl ?? `ws://localhost:${wsPort}/ws`}
				</p>
			</div>
		</NbCard>
	);
}
