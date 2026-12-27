import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { NbSwitch } from "@memeover/ui/components/branded/nb-switch";
import { Button } from "@memeover/ui/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@memeover/ui/components/ui/dialog";
import { Progress } from "@memeover/ui/components/ui/progress";
import { ScrollArea } from "@memeover/ui/components/ui/scroll-area";
import { DURATION, EASE_OUT } from "@memeover/ui/lib/motion";
import { NB_SHADOW_SM } from "@memeover/ui/lib/nb-classes";
import { cn } from "@memeover/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
	ArrowRight,
	CheckCircle2,
	Download,
	Loader2,
	RefreshCw,
	Rocket,
	TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Components } from "react-markdown";
import Markdown from "react-markdown";
import { toast } from "sonner";
import { AutoHeight } from "@/components/motion/auto-height";
import { Collapsible } from "@/components/motion/collapsible";
import { loadSettings, patchSettings } from "@/shared/settings";
import { RegisterSection } from "@/windows/settings/components/register-section";
import {
	stageUpdateInBackground,
	type UpdateMeta,
	useUpdater,
} from "@/windows/settings/hooks/useUpdater";

// ─── Markdown components (styled to match the NB design) ─────────────────────

const markdownComponents: Components = {
	h1: ({ children }) => (
		<h1 className="mt-4 mb-2 text-lg font-display font-bold tracking-wide">{children}</h1>
	),
	h2: ({ children }) => (
		<h2 className="mt-4 mb-1 text-base font-display font-bold tracking-wide">{children}</h2>
	),
	h3: ({ children }) => (
		<h3 className="mt-3 mb-1 text-sm font-display font-bold tracking-wide">{children}</h3>
	),
	p: ({ children }) => <p className="text-sm font-text leading-relaxed">{children}</p>,
	ul: ({ children }) => <ul className="space-y-0.5 pl-4">{children}</ul>,
	ol: ({ children }) => <ol className="space-y-0.5 pl-4 list-decimal">{children}</ol>,
	li: ({ children }) => <li className="list-disc text-sm font-text leading-snug">{children}</li>,
	strong: ({ children }) => <strong className="font-bold">{children}</strong>,
	code: ({ children }) => (
		<code className="bg-muted rounded px-1 font-mono text-[11px]">{children}</code>
	),
};

// ─── Version chip ─────────────────────────────────────────────────────────────

function VersionChip({
	label,
	version,
	highlight = false,
}: {
	label: string;
	version: string;
	highlight?: boolean;
}) {
	return (
		<div
			className={cn(
				"flex-1 border-2 border-foreground p-3 text-center",
				highlight && `bg-primary/5 ${NB_SHADOW_SM}`,
			)}
		>
			<p className="text-[10px] uppercase tracking-widest text-muted-foreground font-display mb-1">
				{label}
			</p>
			<p className={cn("font-display text-xl tracking-wide", highlight && "text-primary")}>
				v{version}
			</p>
		</div>
	);
}

// ─── Update dialog content ────────────────────────────────────────────────────

function UpdateDialogContent({
	meta,
	isDownloading,
	progress,
	isReady,
	onDownload,
	onInstall,
}: {
	meta: UpdateMeta;
	isDownloading: boolean;
	progress: number;
	isReady: boolean;
	onDownload: () => void;
	onInstall: () => void;
}) {
	const { t } = useTranslation();

	return (
		<>
			<DialogHeader>
				<DialogTitle>{t("updater.dialogTitle", { version: meta.version })}</DialogTitle>
			</DialogHeader>

			{/* Version comparison */}
			<div className="flex items-center gap-3">
				<VersionChip label={t("updater.currentLabel")} version={meta.currentVersion} />
				<div>
					<ArrowRight className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
				</div>
				<VersionChip label={t("updater.newLabel")} version={meta.version} highlight />
			</div>

			{/* Changelog */}
			{meta.body && (
				<div className="space-y-2">
					<p className="text-xs uppercase tracking-widest text-muted-foreground font-display">
						{t("updater.changelog")}
					</p>
					<div className="border-2 border-foreground">
						<ScrollArea className="h-44 px-3 py-2">
							<Markdown components={markdownComponents}>{meta.body}</Markdown>
						</ScrollArea>
					</div>
				</div>
			)}

			{/* Download progress */}
			<Collapsible open={isDownloading || isReady}>
				<div className="space-y-2 pt-1">
					<Progress
						value={isReady ? 100 : progress}
						className="h-2.5 border border-foreground rounded-none bg-muted"
					/>
					<p className="text-xs text-center text-muted-foreground font-text">
						{isReady ? t("updater.readyToInstall") : t("updater.downloading", { progress })}
					</p>
				</div>
			</Collapsible>

			<DialogFooter className="gap-2 sm:gap-2">
				{/* Close (later) — always available unless ready to install */}
				{!isReady && (
					<DialogClose render={<NbButton variant="outline" size="sm" disabled={isDownloading} />}>
						{t("updater.later")}
					</DialogClose>
				)}

				{/* Primary action */}
				{isReady ? (
					<NbButton size="sm" onClick={onInstall}>
						<Rocket className="size-3.5" aria-hidden="true" />
						{t("updater.relaunch")}
					</NbButton>
				) : (
					<NbButton size="sm" onClick={onDownload} disabled={isDownloading}>
						{isDownloading ? (
							<Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
						) : (
							<Download className="size-3.5" aria-hidden="true" />
						)}
						{isDownloading ? t("updater.downloading", { progress }) : t("updater.downloadNow")}
					</NbButton>
				)}
			</DialogFooter>
		</>
	);
}

// ─── Component ────────────────────────────────────────────────────────────────

function AutoUpdateToggle() {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: loadSettings });
	const { mutate: setAutoUpdate, isPending } = useMutation({
		mutationFn: (autoUpdate: boolean) => patchSettings((s) => ({ ...s, autoUpdate })),
		onSuccess: (updated) => {
			void queryClient.invalidateQueries({ queryKey: ["settings"] });
			if (updated.autoUpdate && import.meta.env.PROD) void stageUpdateInBackground();
		},
		onError: () => toast.error(t("toast.settingsError")),
	});

	return (
		<div className="flex items-center gap-3">
			<NbSwitch
				id="auto-update"
				checked={settings?.autoUpdate ?? true}
				disabled={!settings || isPending}
				onCheckedChange={(checked) => setAutoUpdate(checked)}
			/>
			<div>
				<label htmlFor="auto-update" className="text-sm font-display">
					{t("updater.autoUpdate")}
				</label>
				<p className="text-xs text-muted-foreground">{t("updater.autoUpdateHint")}</p>
			</div>
		</div>
	);
}

export function UpdateChecker() {
	const { t } = useTranslation();
	const reduced = useReducedMotion() === true;
	const { state, checkForUpdates, startDownload, installAndRelaunch, restartWithStaged, reset } =
		useUpdater();
	const [dialogOpen, setDialogOpen] = useState(false);

	async function handleCheck() {
		const result = await checkForUpdates();
		if (result.found) {
			toast.success(t("updater.foundToast", { version: result.version }));
			setDialogOpen(true);
		}
	}

	function handleStartDownload() {
		if (
			state.status !== "available" &&
			state.status !== "downloading" &&
			state.status !== "ready-to-install"
		)
			return;
		void startDownload({
			version: state.version,
			currentVersion: state.currentVersion,
			body: state.body,
			date: state.date,
		});
	}

	// Extract meta for the dialog from the "rich" states
	const dialogMeta: UpdateMeta | null =
		state.status === "available" ||
		state.status === "downloading" ||
		state.status === "ready-to-install" ||
		state.status === "staged"
			? {
					version: state.version,
					currentVersion: state.currentVersion,
					body: state.body,
					date: state.date,
				}
			: null;

	return (
		<>
			<RegisterSection title={t("updater.title")} icon={RefreshCw}>
				<div className="memo-register-detail">
					<AutoUpdateToggle />
				</div>
				<div className="memo-register-detail">
					{/* ── Status row ── */}
					<AutoHeight className="-m-1.5" contentClassName="p-1.5">
						<AnimatePresence mode="popLayout" initial={false}>
							<motion.div
								key={state.status}
								initial={{ opacity: 0, y: reduced ? 0 : 6 }}
								animate={{
									opacity: 1,
									y: 0,
									transition: { duration: reduced ? DURATION.reduced : 0.16, ease: EASE_OUT },
								}}
								exit={{ opacity: 0, transition: { duration: DURATION.exit, ease: EASE_OUT } }}
								className="flex items-center gap-3 min-h-8"
							>
								{/* idle */}
								{state.status === "idle" && (
									<NbButton variant="outline" className="flex-1" onClick={() => void handleCheck()}>
										<RefreshCw className="size-3.5" aria-hidden="true" />
										{t("updater.check")}
									</NbButton>
								)}

								{/* checking */}
								{state.status === "checking" && (
									<NbButton variant="outline" className="flex-1" disabled>
										<Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
										{t("updater.checking")}
									</NbButton>
								)}

								{/* up-to-date */}
								{state.status === "up-to-date" && (
									<div className="flex flex-1 items-center justify-between gap-3">
										<span className="flex items-center gap-2 text-sm font-text text-muted-foreground">
											<CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
											{t("updater.upToDate")}
										</span>
										<Button
											variant="ghost"
											size="sm"
											className="text-xs font-display h-auto p-1 text-muted-foreground hover:text-foreground"
											onClick={() => void handleCheck()}
										>
											<RefreshCw className="size-3" aria-hidden="true" />
											{t("updater.check")}
										</Button>
									</div>
								)}

								{/* available */}
								{state.status === "available" && (
									<div className="flex flex-1 items-center justify-between gap-3">
										<span className="text-sm font-text">
											{t("updater.available", { version: state.version })}
										</span>
										<NbButton size="sm" onClick={() => setDialogOpen(true)}>
											<Download className="size-3.5" aria-hidden="true" />
											{t("updater.viewUpdate")}
										</NbButton>
									</div>
								)}

								{/* downloading */}
								{state.status === "downloading" && (
									<div className="flex flex-1 flex-col gap-2">
										<div className="flex items-center justify-between">
											<span className="text-xs font-text text-muted-foreground">
												{t("updater.downloading", { progress: state.progress })}
											</span>
											<Button
												variant="ghost"
												size="sm"
												className="text-xs font-display h-auto p-1 text-muted-foreground"
												onClick={() => setDialogOpen(true)}
											>
												{t("updater.viewProgress")}
											</Button>
										</div>
										<Progress
											value={state.progress}
											className="h-1.5 border border-foreground rounded-none"
										/>
									</div>
								)}

								{/* ready-to-install */}
								{state.status === "ready-to-install" && (
									<div className="flex flex-1 items-center justify-between gap-3">
										<span className="flex items-center gap-2 text-sm font-text">
											<CheckCircle2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
											{t("updater.readyToInstall")}
										</span>
										<NbButton size="sm" onClick={() => setDialogOpen(true)}>
											<Rocket className="size-3.5" aria-hidden="true" />
											{t("updater.relaunch")}
										</NbButton>
									</div>
								)}

								{/* staged — downloaded in the background, applied on next launch */}
								{state.status === "staged" && (
									<div className="flex flex-1 items-center justify-between gap-3">
										<span className="flex items-center gap-2 text-sm font-text">
											<CheckCircle2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
											{t("updater.staged", { version: state.version })}
										</span>
										<NbButton size="sm" variant="outline" onClick={() => setDialogOpen(true)}>
											<Rocket className="size-3.5" aria-hidden="true" />
											{t("updater.restartNow")}
										</NbButton>
									</div>
								)}

								{/* error */}
								{state.status === "error" && (
									<div className="flex flex-1 items-center justify-between gap-3">
										<span className="flex items-center gap-2 text-sm font-text text-destructive">
											<TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
											{t(`updater.errors.${state.phase}`)}
										</span>
										<NbButton
											variant="outline"
											size="sm"
											onClick={() => {
												reset();
												void handleCheck();
											}}
										>
											<RefreshCw className="size-3.5" aria-hidden="true" />
											{t("updater.retry")}
										</NbButton>
									</div>
								)}
							</motion.div>
						</AnimatePresence>
					</AutoHeight>
				</div>
			</RegisterSection>

			{/* ── Update dialog ── */}
			<Dialog
				open={dialogOpen && dialogMeta !== null}
				onOpenChange={(open) => {
					// Prevent closing while download is active
					if (!open && state.status === "downloading") return;
					setDialogOpen(open);
				}}
			>
				<DialogContent
					showCloseButton={state.status !== "downloading"}
					closeLabel={t("connection.close")}
					className="sm:max-w-xl gap-5"
				>
					{dialogMeta && (
						<UpdateDialogContent
							meta={dialogMeta}
							isDownloading={state.status === "downloading"}
							progress={state.status === "downloading" ? state.progress : 0}
							isReady={state.status === "ready-to-install" || state.status === "staged"}
							onDownload={handleStartDownload}
							onInstall={() =>
								void (state.status === "staged" ? restartWithStaged() : installAndRelaunch())
							}
						/>
					)}
				</DialogContent>
			</Dialog>
		</>
	);
}
