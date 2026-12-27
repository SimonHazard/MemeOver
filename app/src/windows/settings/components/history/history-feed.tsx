import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { Alert, AlertDescription } from "@memeover/ui/components/ui/alert";
import { Skeleton } from "@memeover/ui/components/ui/skeleton";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { MonitorOff, SlidersHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useTauriEventVersion } from "@/hooks/useTauriEvent";
import type { HistoryItem } from "@/shared/history";
import { loadHistory, replayHistoryItem } from "@/shared/history";
import { loadSettings } from "@/shared/settings";
import { useAppStore } from "@/shared/store";
import { desktopPlaybackEnabled } from "@/shared/stream-destination";
import { SendTo } from "../people/send-to";
import { useMutePerson } from "../people/use-mute-person";
import { usePeople } from "../people/use-people";
import { HistoryReel } from "./history-reel";

/** Recent media on the dashboard. Retention and moderation options live in Settings. */
export function HistoryFeed({ onSignIn }: { onSignIn: () => void }) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: loadSettings });
	const overlayAlive = useAppStore((s) => s.overlayHealth === "alive");
	// Stream only: the desktop plays nothing, so nothing is recorded and replays would be dropped.
	const streamOnly = settings ? !desktopPlaybackEnabled(settings) : false;

	const historyVersion = useTauriEventVersion("history-updated");

	const { data: items = [], isLoading } = useQuery({
		queryKey: ["history", historyVersion],
		queryFn: loadHistory,
		// Keep previous data visible while the new query is loading to avoid
		// a skeleton flash on every history update.
		placeholderData: keepPreviousData,
		// The version restarts at 0 when this page comes back: its cached list may be an old one.
		staleTime: 0,
	});

	const { mutate: doReplay } = useMutation({
		mutationFn: (item: HistoryItem) => replayHistoryItem(item),
		onSuccess: () => toast.success(t("toast.replayQueued")),
		onError: () => toast.error(t("toast.replayError")),
	});

	const { mute } = useMutePerson();
	const people = usePeople(settings?.wsUrl);

	return (
		<section aria-labelledby="history-title" className="memo-dashboard-section">
			<header className="space-y-3">
				<div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
					<div className="min-w-0 flex-1 basis-64">
						<h2 id="history-title" className="font-display text-xl tracking-wide">
							{t("history.title")}
						</h2>
						<p className="mt-0.5 text-xs font-text text-muted-foreground">
							{t("history.localNote")}
						</p>
					</div>
					<NbButton variant="outline" size="sm" onClick={() => navigate({ to: "/settings" })}>
						<SlidersHorizontal className="size-3.5" aria-hidden="true" />
						{t("history.manage")}
					</NbButton>
				</div>

				{streamOnly && (
					<Alert role="status" className="border-2 border-foreground">
						<MonitorOff />
						<AlertDescription className="text-foreground">
							{t("history.streamOnlyNotice")}
						</AlertDescription>
					</Alert>
				)}
			</header>

			{isLoading ? (
				<Skeleton className="h-64 w-full rounded-lg" />
			) : (
				<HistoryReel
					items={items}
					disabled={!overlayAlive || streamOnly}
					onMuteAuthor={(item) =>
						mute({
							id: item.author_id,
							username: item.author_display_name ?? item.author_username,
							avatarUrl: item.author_avatar_url,
						})
					}
					onReplay={doReplay}
					renderSend={
						people && settings
							? (item, expired) => (
									<SendTo
										item={item}
										guildId={settings.guildId}
										people={people}
										disabled={expired}
										onSignIn={onSignIn}
									/>
								)
							: undefined
					}
				/>
			)}
		</section>
	);
}
