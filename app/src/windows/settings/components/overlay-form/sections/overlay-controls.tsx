import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { Badge } from "@memeover/ui/components/ui/badge";
import { Separator } from "@memeover/ui/components/ui/separator";
import { DURATION, EASE_OUT } from "@memeover/ui/lib/motion";
import { cn } from "@memeover/ui/lib/utils";
import { invoke } from "@tauri-apps/api/core";
import { motion, useReducedMotion } from "framer-motion";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StatusLabel } from "@/components/motion/status-label";
import { quitOverlay, reloadOverlay, showOverlay } from "@/shared/overlay-window";
import { useAppStore } from "@/shared/store";
import { OverlayDialog } from "../components/overlay-dialog";
import { OverlaySamples } from "./overlay-samples";

/** Overlay status, opening the window lifecycle commands that do not need to stay on screen. */
export function OverlayControls({ desktopEnabled }: { desktopEnabled: boolean }) {
	const { t } = useTranslation();
	const reduced = useReducedMotion();
	const overlayHealth = useAppStore((s) => s.overlayHealth);
	const overlayAlive = overlayHealth === "alive";
	const statusLabel = t(`health.${overlayHealth}`);

	const [open, setOpen] = useState(false);
	const [devPreviewActive, setDevPreviewActive] = useState(false);

	async function handleToggleDevPreview() {
		const next = !devPreviewActive;
		await invoke("toggle_overlay_preview_mode", { enabled: next });
		setDevPreviewActive(next);
	}

	return (
		<OverlayDialog
			title={t("overlay.controls")}
			open={open}
			onOpenChange={setOpen}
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
			<OverlaySamples desktopEnabled={desktopEnabled} onPlayed={() => setOpen(false)} />

			{import.meta.env.DEV && (
				<>
					<Separator />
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
				</>
			)}
		</OverlayDialog>
	);
}
