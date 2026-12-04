import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { emit } from "@tauri-apps/api/event";
import { MonitorPlay, Play } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { OVERLAY_SAMPLES, PLAY_OVERLAY_SAMPLE } from "@/shared/overlay-samples";
import { showOverlay } from "@/shared/overlay-window";
import { MAX_QUEUE_SIZE, useAppStore } from "@/shared/store";
import { OverlayDialog } from "../components/overlay-dialog";

export function OverlaySamples({ desktopEnabled }: { desktopEnabled: boolean }) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const overlayAlive = useAppStore((s) => s.overlayHealth === "alive");
	const queueFull = useAppStore((s) => s.queueSize >= MAX_QUEUE_SIZE);

	async function playSample(id: (typeof OVERLAY_SAMPLES)[number]["id"]) {
		const { isDisplaying, queueSize } = useAppStore.getState();
		try {
			await emit(PLAY_OVERLAY_SAMPLE, id);
			setOpen(false);
			if (isDisplaying || queueSize > 0) toast.info(t("overlaySample.queued"));
		} catch {
			toast.error(t("overlaySample.playError"));
		}
	}

	return (
		<OverlayDialog
			title={t("overlaySample.title")}
			description={
				!desktopEnabled
					? t("overlaySample.streamOnly")
					: !overlayAlive
						? t("overlaySample.closed")
						: queueFull
							? t("overlaySample.queueFull")
							: t("overlaySample.description")
			}
			trigger={<NbButton type="button" size="sm" variant="outline" />}
			triggerContent={
				<>
					<MonitorPlay aria-hidden="true" />
					{t("overlaySample.title")}
				</>
			}
			open={open}
			onOpenChange={setOpen}
		>
			<div className="flex flex-wrap gap-2">
				{desktopEnabled && !overlayAlive ? (
					<NbButton
						type="button"
						size="sm"
						variant="outline"
						onClick={() =>
							void showOverlay().catch(() => toast.error(t("overlaySample.openError")))
						}
					>
						{t("overlay.show")}
					</NbButton>
				) : (
					OVERLAY_SAMPLES.map(({ id }) => (
						<NbButton
							key={id}
							type="button"
							size="sm"
							variant="outline"
							disabled={!desktopEnabled || queueFull}
							onClick={() => void playSample(id)}
						>
							<Play aria-hidden="true" />
							{t(`overlaySample.${id}`)}
						</NbButton>
					))
				)}
			</div>
		</OverlayDialog>
	);
}
