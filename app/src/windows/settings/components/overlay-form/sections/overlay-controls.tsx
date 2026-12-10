import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { Badge } from "@memeover/ui/components/ui/badge";
import { Separator } from "@memeover/ui/components/ui/separator";
import { DURATION, EASE_OUT } from "@memeover/ui/lib/motion";
import { cn } from "@memeover/ui/lib/utils";
import { invoke } from "@tauri-apps/api/core";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { StatusLabel } from "@/components/motion/status-label";
import {
	clearQueue,
	quitOverlay,
	reloadOverlay,
	showOverlay,
	skipCurrentItem,
} from "@/shared/overlay-window";
import { useAppStore } from "@/shared/store";
import { useSourceConnection } from "@/windows/settings/components/stream/use-source-connection";
import { OverlayDialog } from "../components/overlay-dialog";

export function QueueBadge() {
	const { t } = useTranslation();
	const reduced = useReducedMotion();
	const queueSize = useAppStore((s) => s.queueSize);

	return (
		<AnimatePresence initial={false}>
			{queueSize > 0 && (
				<motion.span
					className="inline-flex"
					initial={{ opacity: 0, scale: reduced ? 1 : 0.95 }}
					animate={{ opacity: 1, scale: 1, transition: { duration: 0.15, ease: EASE_OUT } }}
					exit={{
						opacity: 0,
						scale: reduced ? 1 : 0.95,
						transition: { duration: 0.1, ease: EASE_OUT },
					}}
				>
					<Badge variant="secondary" className="border border-foreground rounded-md text-xs">
						<AnimatedNumber value={queueSize} /> {t("actions.queueSizeLabel", { count: queueSize })}
					</Badge>
				</motion.span>
			)}
		</AnimatePresence>
	);
}

export function SkipButton() {
	const { t } = useTranslation();
	const overlayAlive = useAppStore((s) => s.overlayHealth === "alive");
	const queueSize = useAppStore((s) => s.queueSize);
	const isDisplaying = useAppStore((s) => s.isDisplaying);
	const sourceRunning = useAppStore((s) => s.browserSourceRunningPort !== null);
	// A loaded browser source has its own player: Skip reaches it even with the desktop empty.
	const sourceLoaded = useSourceConnection(sourceRunning) !== "waiting";

	return (
		<NbButton
			type="button"
			variant="outline"
			size="sm"
			className="disabled:transition-none"
			disabled={!sourceLoaded && (!overlayAlive || (!isDisplaying && queueSize === 0))}
			onClick={() => void skipCurrentItem()}
		>
			{t("actions.skipCurrent")}
		</NbButton>
	);
}

/** Overlay status, opening the commands that do not need to stay on screen. */
export function OverlayControls() {
	const { t } = useTranslation();
	const reduced = useReducedMotion();
	const overlayHealth = useAppStore((s) => s.overlayHealth);
	const overlayAlive = overlayHealth === "alive";
	const statusLabel = t(`health.${overlayHealth}`);

	const [devPreviewActive, setDevPreviewActive] = useState(false);

	async function handleToggleDevPreview() {
		const next = !devPreviewActive;
		await invoke("toggle_overlay_preview_mode", { enabled: next });
		setDevPreviewActive(next);
	}

	return (
		<OverlayDialog
			title={t("overlay.controls")}
			trigger={
				<NbButton
					type="button"
					size="sm"
					className={
						overlayAlive
							? "bg-emerald-400 text-black hover:bg-emerald-400/90"
							: "bg-destructive/20 text-foreground hover:bg-destructive/30"
					}
					aria-label={statusLabel}
					title={t("overlay.controls")}
				/>
			}
			triggerContent={
				<>
					<span
						aria-hidden="true"
						className={cn(
							"relative size-2 shrink-0 rounded-full bg-current",
							overlayAlive ? "text-emerald-700" : "text-destructive",
						)}
					>
						{overlayAlive && !reduced && (
							<motion.span
								className="absolute inset-0 rounded-full bg-current"
								initial={{ opacity: 0.65, scale: 1 }}
								animate={{ opacity: 0, scale: 2.25 }}
								transition={{ duration: DURATION.modal, ease: EASE_OUT }}
							/>
						)}
					</span>
					<StatusLabel status={overlayHealth} label={statusLabel} />
				</>
			}
		>
			<div className="grid grid-cols-3 gap-2">
				<NbButton variant="outline" className="w-full" onClick={() => void showOverlay()}>
					{t("overlay.show")}
				</NbButton>
				<NbButton
					variant="outline"
					className="w-full"
					disabled={!overlayAlive}
					onClick={() => void reloadOverlay()}
				>
					{t("overlay.reload")}
				</NbButton>
				<NbButton
					variant="destructive"
					className="w-full"
					disabled={!overlayAlive}
					onClick={() => void quitOverlay()}
				>
					{t("overlay.close")}
				</NbButton>
			</div>

			<Separator />

			{import.meta.env.DEV && (
				<>
					<div className="flex items-center justify-between">
						<div className="flex items-center gap-2">
							<span className="font-display text-sm tracking-wide">{t("overlay.dev_preview")}</span>
							<Badge
								variant="secondary"
								className="border border-foreground rounded-md text-xs font-mono"
							>
								DEV
							</Badge>
						</div>
						<NbButton
							variant={devPreviewActive ? "default" : "outline"}
							size="sm"
							className={cn(
								"gap-1.5",
								devPreviewActive && "bg-primary-400 text-primary-foreground hover:bg-primary-500",
							)}
							onClick={() => void handleToggleDevPreview()}
						>
							{devPreviewActive ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
							{devPreviewActive ? t("overlay.dev_preview_exit") : t("overlay.dev_preview_enter")}
						</NbButton>
					</div>
					<Separator />
				</>
			)}

			<div className="flex items-center justify-between">
				<div className="flex items-center gap-2">
					<span className="font-display text-sm tracking-wide">{t("actions.clearQueue")}</span>
					<QueueBadge />
				</div>
				<NbButton variant="outline" size="sm" onClick={() => void clearQueue()}>
					{t("actions.clearQueue")}
				</NbButton>
			</div>
		</OverlayDialog>
	);
}
