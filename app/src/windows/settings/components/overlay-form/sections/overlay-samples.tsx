import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { emit } from "@tauri-apps/api/event";
import { Play } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { OVERLAY_SAMPLES, PLAY_OVERLAY_SAMPLE } from "@/shared/overlay-samples";
import { MAX_QUEUE_SIZE, useAppStore } from "@/shared/store";

/** Plays a sample once through the real queue, with the saved duration, entrance and exit. */
export function OverlaySamples({
	desktopEnabled,
	onPlayed,
}: {
	desktopEnabled: boolean;
	onPlayed: () => void;
}) {
	const { t } = useTranslation();
	const overlayAlive = useAppStore((s) => s.overlayHealth === "alive");
	const queueFull = useAppStore((s) => s.queueSize >= MAX_QUEUE_SIZE);

	async function playSample(id: (typeof OVERLAY_SAMPLES)[number]["id"]) {
		const { isDisplaying, queueSize } = useAppStore.getState();
		try {
			await emit(PLAY_OVERLAY_SAMPLE, id);
			onPlayed();
			if (isDisplaying || queueSize > 0) toast.info(t("overlaySample.queued"));
		} catch {
			toast.error(t("overlaySample.playError"));
		}
	}

	return (
		<section className="space-y-2" aria-labelledby="overlay-samples-title">
			<h3 id="overlay-samples-title" className="font-display text-sm tracking-wide">
				{t("overlaySample.fullTitle")}
			</h3>
			<p className="text-sm text-muted-foreground">
				{!desktopEnabled
					? t("overlaySample.streamOnly")
					: !overlayAlive
						? t("overlaySample.closed")
						: queueFull
							? t("overlaySample.queueFull")
							: t("overlaySample.description")}
			</p>
			<div className="flex flex-wrap gap-2">
				{OVERLAY_SAMPLES.map(({ id }) => (
					<NbButton
						key={id}
						type="button"
						size="sm"
						variant="outline"
						disabled={!desktopEnabled || !overlayAlive || queueFull}
						onClick={() => void playSample(id)}
					>
						<Play aria-hidden="true" />
						{t(`overlaySample.${id}`)}
					</NbButton>
				))}
			</div>
		</section>
	);
}
