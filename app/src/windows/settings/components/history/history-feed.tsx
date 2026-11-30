import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { Alert, AlertDescription } from "@memeover/ui/components/ui/alert";
import { Skeleton } from "@memeover/ui/components/ui/skeleton";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { MonitorOff, SlidersHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { AnimatedList } from "@/components/motion/animated-list";
import { useTauriEventVersion } from "@/hooks/useTauriEvent";
import type { HistoryItem } from "@/shared/history";
import { loadHistory, replayHistoryItem } from "@/shared/history";
import { addMutedAuthor, removeMutedAuthor } from "@/shared/muted-authors";
import { loadSettings, patchSettings } from "@/shared/settings";
import { useAppStore } from "@/shared/store";
import { desktopPlaybackEnabled } from "@/shared/stream-destination";
import { HistoryItemCard } from "./history-item";

/** Recent media on the dashboard. Retention and moderation options live in Settings. */
export function HistoryFeed() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: loadSettings });
	const overlayAlive = useAppStore((s) => s.overlayHealth === "alive");
	// Stream only: the desktop plays nothing, so nothing is recorded and replays would be dropped.
	const streamOnly = settings ? !desktopPlaybackEnabled(settings) : false;

	// Increment on every "history-updated" Tauri event — used as a query key suffix
	// to trigger automatic refetches without any useEffect or listen() subscription.
	const historyVersion = useTauriEventVersion("history-updated");

	const { data: items = [], isLoading } = useQuery({
		queryKey: ["history", historyVersion],
		queryFn: loadHistory,
		// Keep previous data visible while the new query is loading to avoid
		// a skeleton flash on every history update.
		placeholderData: keepPreviousData,
	});

	const { mutate: doReplay } = useMutation({
		mutationFn: (item: HistoryItem) => replayHistoryItem(item),
		onSuccess: () => toast.success(t("toast.replayQueued")),
		onError: () => toast.error(t("toast.replayError")),
	});

	const { mutate: muteAuthor } = useMutation({
		mutationFn: (item: HistoryItem) =>
			patchSettings((s) => ({
				...s,
				mutedAuthors: addMutedAuthor(
					s.mutedAuthors,
					{
						id: item.author_id,
						username: item.author_display_name ?? item.author_username,
						avatarUrl: item.author_avatar_url,
					},
					Date.now(),
				),
			})),
		onSuccess: (_settings, item) => {
			void queryClient.invalidateQueries({ queryKey: ["settings"] });
			toast.success(
				t("toast.authorMuted", { name: item.author_display_name ?? item.author_username }),
				{
					action: {
						label: t("toast.undo"),
						onClick: () => {
							void patchSettings((s) => ({
								...s,
								mutedAuthors: removeMutedAuthor(s.mutedAuthors, item.author_id),
							}))
								.then(() => queryClient.invalidateQueries({ queryKey: ["settings"] }))
								.catch(() => toast.error(t("toast.settingsError")));
						},
					},
				},
			);
		},
		onError: () => toast.error(t("toast.settingsError")),
	});

	return (
		<section aria-labelledby="history-title" className="space-y-3">
			<div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
				<div className="min-w-0 flex-1 basis-64">
					<h2 id="history-title" className="font-display text-base tracking-wide">
						{t("history.title")}
					</h2>
					<p className="mt-0.5 text-xs font-text text-muted-foreground">{t("history.localNote")}</p>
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

			<AnimatedList
				items={items}
				itemKey={(item) => `${item.recordedAt}-${item.message_id}`}
				renderItem={(item) => (
					<HistoryItemCard
						item={item}
						onMuteAuthor={muteAuthor}
						disabled={!overlayAlive || streamOnly}
						onReplay={(i) => doReplay(i)}
					/>
				)}
				loading={isLoading}
				appear={false}
				skeleton={
					<div className="space-y-2">
						{[1, 2, 3].map((i) => (
							<Skeleton key={i} className="h-16 w-full rounded-lg" />
						))}
					</div>
				}
				empty={
					<div className="rounded-lg border-2 border-dashed border-foreground/30 px-4 py-8 text-center">
						<p className="font-text text-sm">{t("history.empty")}</p>
						<p className="mt-1 font-text text-xs text-muted-foreground">{t("history.emptyHint")}</p>
					</div>
				}
			/>
		</section>
	);
}
