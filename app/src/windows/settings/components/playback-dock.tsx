import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { Button } from "@memeover/ui/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@memeover/ui/components/ui/tooltip";
import { cn } from "@memeover/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import {
	Popover,
	PopoverClose,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@ui-sdk/react/popover";
import { Toolbar, ToolbarButton, ToolbarSeparator } from "@ui-sdk/react/toolbar";
import {
	Check,
	ChevronUp,
	Film,
	Image as ImageIcon,
	Keyboard,
	ListX,
	MessageSquare,
	Monitor,
	Pause,
	Play,
	SkipForward,
	Sparkles,
	Volume2,
	X,
} from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { AnimatedNumber } from "@/components/motion/animated-number";
import {
	clearQueue,
	removeQueueItem,
	skipCurrentItem,
	toggleLocalPause,
} from "@/shared/overlay-window";
import { loadSettings } from "@/shared/settings";
import { ShortcutKbd, useOverlayShortcutHint } from "@/shared/shortcut-kbd";
import { useShortcutPressed } from "@/shared/shortcuts";
import { useAppStore } from "@/shared/store";
import { desktopPlaybackEnabled } from "@/shared/stream-destination";
import type { QueueItemSummary } from "@/shared/types";
import { ShortcutsDialog } from "@/windows/settings/components/shortcuts/shortcuts-dialog";
import { useSourceConnection } from "@/windows/settings/components/stream/use-source-connection";

function MediaKindIcon({ item, paused }: { item: QueueItemSummary | null; paused: boolean }) {
	if (paused) return <Pause className="size-3.5" aria-hidden="true" />;
	if (!item) return <Check className="size-3.5" aria-hidden="true" />;
	if (item.type === "TEXT") return <MessageSquare className="size-3.5" aria-hidden="true" />;
	switch (item.mediaType) {
		case "video":
			return <Film className="size-3.5" aria-hidden="true" />;
		case "audio":
			return <Volume2 className="size-3.5" aria-hidden="true" />;
		case "sticker":
			return <Sparkles className="size-3.5" aria-hidden="true" />;
		default:
			return <ImageIcon className="size-3.5" aria-hidden="true" />;
	}
}

function mediaTypeLabel(t: (key: string) => string, item: QueueItemSummary): string {
	if (item.type === "TEXT") return t("playback.kindText");
	switch (item.mediaType) {
		case "video":
			return t("playback.kindVideo");
		case "audio":
			return t("playback.kindAudio");
		case "gif":
			return t("playback.kindGif");
		case "sticker":
			return t("playback.kindSticker");
		default:
			return t("playback.kindImage");
	}
}

function itemAuthorLabel(t: (key: string) => string, item: QueueItemSummary): string {
	if (item.anonymous || !item.authorName) return t("playback.anonymous");
	return item.authorName;
}

const HEIGHT_VAR = "--memo-dock-height";

/** Persistent overlay playback dock available across every settings tab. */
export function PlaybackDock() {
	const { t } = useTranslation();
	const overlayAlive = useAppStore((s) => s.overlayHealth === "alive");
	const isDisplaying = useAppStore((s) => s.isDisplaying);
	const queueSize = useAppStore((s) => s.queueSize);
	const currentPlayback = useAppStore((s) => s.currentPlayback);
	const queuePreview = useAppStore((s) => s.queuePreview);
	const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: loadSettings });
	const desktopEnabled = settings ? desktopPlaybackEnabled(settings) : true;
	const localPaused = useAppStore((s) => desktopEnabled && s.localPaused);
	const shortcuts = useAppStore((s) => s.settings.shortcuts);
	const sourceRunning = useAppStore((s) => s.browserSourceRunningPort !== null);
	const source = useSourceConnection(sourceRunning);
	const refused = source === "linkRefused";
	const connected = source === "connected" || source === "soundBlocked";
	// A loaded page still polls local controls and can have media queued, even with its link refused.
	const sourceControllable = source !== "waiting";
	const [queueOpen, setQueueOpen] = useState(false);
	const [shortcutsOpen, setShortcutsOpen] = useState(false);
	const wrap = useRef<HTMLElement>(null);

	// The dock wraps in narrow windows and stops sticking in tiny ones (see settings-pages.css).
	// Toasts, the floating preview and focus scrolling all have to stay clear of it.
	useLayoutEffect(() => {
		const dock = wrap.current;
		if (!dock) return;
		const root = document.documentElement;
		function measure() {
			if (!dock) return;
			const pinned = getComputedStyle(dock).position === "sticky";
			root.style.setProperty(HEIGHT_VAR, `${pinned ? dock.offsetHeight : 0}px`);
		}
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(dock);
		window.addEventListener("resize", measure);
		return () => {
			observer.disconnect();
			window.removeEventListener("resize", measure);
			root.style.removeProperty(HEIGHT_VAR);
		};
	}, []);

	const skipHint = useOverlayShortcutHint(shortcuts.skipCurrent);
	const pauseHint = useOverlayShortcutHint(shortcuts.toggleLocalPause);
	const clearHint = useOverlayShortcutHint(shortcuts.clearQueue);

	const skipPressed = useShortcutPressed("skipCurrent");
	const pausePressed = useShortcutPressed("toggleLocalPause");
	const clearPressed = useShortcutPressed("clearQueue");

	const hasActiveMedia =
		desktopEnabled && overlayAlive && (isDisplaying || currentPlayback !== null);
	const canSkip =
		sourceControllable ||
		(desktopEnabled && overlayAlive && (hasActiveMedia || (!localPaused && queueSize > 0)));
	const canClear = sourceControllable || (desktopEnabled && queueSize > 0);

	const title = !desktopEnabled
		? t("playback.streamTitle")
		: hasActiveMedia && currentPlayback
			? `${itemAuthorLabel(t, currentPlayback)} · ${mediaTypeLabel(t, currentPlayback)}`
			: localPaused
				? t("playback.pausedTitle")
				: hasActiveMedia
					? t("playback.playingFallback")
					: t("playback.idleTitle");

	const desktopStatus = !overlayAlive
		? t("playback.overlayOffline")
		: localPaused
			? t("playback.pausedStatus")
			: hasActiveMedia
				? t("playback.liveDesktop")
				: t("playback.ready");
	const sourceStatus = t(`playback.source.${source}`);
	const ready = desktopEnabled && overlayAlive && !localPaused && !hasActiveMedia;

	async function handleClearQueue() {
		const count = queueSize;
		await clearQueue();
		setQueueOpen(false);
		toast.info(count > 0 ? t("playback.queueClearedCount", { count }) : t("playback.queueCleared"));
	}

	return (
		<aside
			ref={wrap}
			aria-label={t("playback.dockLabel")}
			className="memo-playback-dock-wrap pointer-events-none z-25 mx-auto mt-auto w-full max-w-4xl px-3 pb-2"
		>
			<div className="memo-playback-dock pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-foreground bg-card px-3 py-1.5 shadow-[4px_4px_0_var(--nb-shadow)] sm:flex-nowrap">
				<div className="flex min-w-0 flex-1 basis-40 items-center gap-2.5 sm:basis-0">
					<div
						className={cn(
							"grid size-8 shrink-0 place-items-center rounded-lg border-2",
							localPaused
								? "border-foreground bg-primary text-primary-foreground"
								: hasActiveMedia
									? "border-foreground bg-secondary-200 text-base-950 dark:bg-secondary-400 dark:text-base-950"
									: ready
										? "border-foreground bg-emerald-400 text-black"
										: "border-border bg-muted text-muted-foreground",
						)}
					>
						{!desktopEnabled ? (
							<Monitor className="size-3.5" aria-hidden="true" />
						) : (
							<MediaKindIcon item={hasActiveMedia ? currentPlayback : null} paused={localPaused} />
						)}
					</div>
					<div className="min-w-0">
						<p className="truncate font-text text-xs font-semibold text-foreground sm:text-sm">
							{title}
						</p>
						<p className="flex items-center gap-1.5 text-[11px] font-text text-muted-foreground">
							<span
								aria-hidden="true"
								className={cn(
									"size-2 shrink-0 rounded-full",
									refused
										? "bg-destructive"
										: localPaused
											? "bg-primary-500"
											: hasActiveMedia || connected || ready
												? "bg-emerald-500"
												: !desktopEnabled
													? "bg-muted-foreground/50"
													: "bg-destructive",
								)}
							/>
							<span className="truncate">
								{desktopEnabled && (
									<span
										className={cn(ready && "font-semibold text-emerald-700 dark:text-emerald-300")}
									>
										{desktopStatus}
									</span>
								)}
								{desktopEnabled && source !== "waiting" && " · "}
								{(!desktopEnabled || source !== "waiting") && sourceStatus}
							</span>
						</p>
					</div>
				</div>

				{/* Disable items on ToolbarButton: disabling only the rendered button strands the tab stop. */}
				<Toolbar
					aria-label={t("playback.toolbarLabel")}
					className="flex flex-wrap items-center gap-1 sm:gap-1.5"
				>
					<Tooltip>
						<TooltipTrigger
							render={
								<ToolbarButton
									disabled={!desktopEnabled || !overlayAlive}
									focusableWhenDisabled={false}
									render={
										<NbButton
											type="button"
											variant={localPaused ? "default" : "outline"}
											size="sm"
											aria-pressed={localPaused}
											aria-label={localPaused ? t("playback.resume") : t("playback.pause")}
											aria-keyshortcuts={pauseHint?.ariaKeyshortcuts}
											data-pressed={pausePressed ? "" : undefined}
											className="gap-1.5 disabled:transition-none data-pressed:scale-[0.97]"
											onClick={() => void toggleLocalPause()}
										/>
									}
								/>
							}
						>
							{localPaused ? (
								<Play className="size-3.5" aria-hidden="true" />
							) : (
								<Pause className="size-3.5" aria-hidden="true" />
							)}
							<span className="hidden md:inline">
								{localPaused ? t("playback.resume") : t("playback.pause")}
							</span>
						</TooltipTrigger>
						<TooltipContent side="top" className="flex items-center gap-2">
							<span>{localPaused ? t("playback.resume") : t("playback.pause")}</span>
							<ShortcutKbd shortcut={shortcuts.toggleLocalPause} size="sm" />
						</TooltipContent>
					</Tooltip>

					<ToolbarButton
						disabled={!canSkip}
						focusableWhenDisabled={false}
						render={
							<NbButton
								type="button"
								variant={canSkip ? "default" : "outline"}
								size="sm"
								aria-keyshortcuts={skipHint?.ariaKeyshortcuts}
								data-pressed={skipPressed ? "" : undefined}
								className="gap-1.5 disabled:transition-none data-pressed:scale-[0.97]"
								onClick={() => void skipCurrentItem()}
							/>
						}
					>
						<SkipForward className="size-3.5" aria-hidden="true" />
						<span className="max-[24rem]:sr-only">{t("actions.skipCurrent")}</span>
						<ShortcutKbd
							shortcut={shortcuts.skipCurrent}
							size="sm"
							className="hidden sm:inline-flex"
						/>
					</ToolbarButton>

					<Popover open={queueOpen} onOpenChange={setQueueOpen}>
						<PopoverTrigger
							render={
								<ToolbarButton
									render={
										<NbButton
											type="button"
											variant="outline"
											size="sm"
											aria-label={t("playback.openQueue", { count: queueSize })}
											className="gap-1.5 tabular-nums"
										/>
									}
								/>
							}
						>
							<span>{t("playback.queueLabel")}</span>
							<span className="inline-flex min-w-5 items-center justify-center rounded bg-muted px-1 py-0.5 font-mono text-[11px] font-bold tabular-nums">
								<AnimatedNumber value={queueSize} />
							</span>
							<ChevronUp
								aria-hidden="true"
								className={cn(
									"size-3.5 transition-transform duration-150 ease-out motion-reduce:transition-none",
									queueOpen && "rotate-180",
								)}
							/>
						</PopoverTrigger>
						<PopoverContent
							side="top"
							align="end"
							sideOffset={10}
							className="z-50 w-76 origin-(--transform-origin) rounded-xl border-2 border-foreground bg-popover p-3 text-popover-foreground shadow-[4px_5px_0_var(--nb-shadow)] transition-[opacity,transform] duration-150 ease-out data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 motion-reduce:transition-none"
						>
							<div className="mb-2 flex items-center justify-between gap-2">
								<PopoverTitle className="font-display text-sm tracking-wide tabular-nums">
									{t("playback.queueTitle", { count: queueSize })}
								</PopoverTitle>
								<PopoverClose
									aria-label={t("connection.close")}
									render={<Button variant="ghost" size="icon-xs" />}
								>
									<X className="size-3.5" aria-hidden="true" />
								</PopoverClose>
							</div>

							{queuePreview.length > 0 ? (
								<ul
									aria-label={t("playback.queueListLabel")}
									className="max-h-52 space-y-1.5 overflow-y-auto overscroll-contain pr-0.5"
								>
									{queuePreview.map((item) => {
										const author = itemAuthorLabel(t, item);
										return (
											<li
												key={item.queueId}
												className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/60 px-2.5 py-1.5"
											>
												<div className="flex min-w-0 items-center gap-2">
													<span className="grid size-6 shrink-0 place-items-center rounded border border-border bg-card text-foreground">
														<MediaKindIcon item={item} paused={false} />
													</span>
													<div className="min-w-0">
														<p className="truncate text-xs font-semibold text-foreground">
															{author}
														</p>
														<p className="truncate text-[11px] text-muted-foreground">
															{item.caption
																? `${mediaTypeLabel(t, item)} · ${item.caption}`
																: mediaTypeLabel(t, item)}
														</p>
													</div>
												</div>
												<button
													type="button"
													aria-label={t("playback.removeItem", { author })}
													onClick={() => void removeQueueItem(item.queueId)}
													className="relative grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors duration-150 ease-out after:absolute after:-inset-1.5 hover:bg-destructive/15 hover:text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.95] motion-reduce:transition-none"
												>
													<X className="size-3.5" aria-hidden="true" />
												</button>
											</li>
										);
									})}
								</ul>
							) : queueSize > 0 ? (
								<p className="py-2 text-xs text-muted-foreground tabular-nums">
									{t("playback.queueSummaryOnly", { count: queueSize })}
								</p>
							) : (
								<p className="py-2 text-xs text-muted-foreground">
									{t(desktopEnabled ? "playback.queueEmpty" : "playback.queueStreamHidden")}
								</p>
							)}
							{desktopEnabled && sourceRunning && queueSize > 0 && (
								<p className="mt-2 text-xs text-pretty text-muted-foreground">
									{t("playback.queueDesktopOnly")}
								</p>
							)}

							<div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2.5">
								<PopoverClose render={<NbButton type="button" variant="outline" size="xs" />}>
									{t("connection.close")}
								</PopoverClose>
								<NbButton
									type="button"
									variant="destructive"
									size="xs"
									disabled={!canClear}
									className="gap-1.5"
									onClick={() => void handleClearQueue()}
								>
									<ListX className="size-3.5" aria-hidden="true" />
									{t("actions.clearQueue")}
								</NbButton>
							</div>
						</PopoverContent>
					</Popover>

					<ToolbarSeparator className="mx-0.5 hidden h-5 w-px bg-border sm:block" />

					<Tooltip>
						<TooltipTrigger
							render={
								<ToolbarButton
									disabled={!canClear}
									focusableWhenDisabled={false}
									render={
										<NbButton
											type="button"
											variant={canClear ? "destructive" : "outline"}
											size="sm"
											aria-label={t("actions.clearQueue")}
											aria-keyshortcuts={clearHint?.ariaKeyshortcuts}
											data-pressed={clearPressed ? "" : undefined}
											className="gap-1.5 disabled:transition-none data-pressed:scale-[0.97]"
											onClick={() => void handleClearQueue()}
										/>
									}
								/>
							}
						>
							<ListX className="size-3.5" aria-hidden="true" />
							<span className="hidden md:inline">{t("actions.clearQueue")}</span>
						</TooltipTrigger>
						<TooltipContent side="top" className="flex items-center gap-2">
							<span>{t("actions.clearQueue")}</span>
							<ShortcutKbd shortcut={shortcuts.clearQueue} size="sm" />
						</TooltipContent>
					</Tooltip>

					<Tooltip>
						<TooltipTrigger
							render={
								<ToolbarButton
									render={
										<NbButton
											type="button"
											variant="outline"
											size="icon-sm"
											aria-label={t("shortcuts.openDialog")}
											onClick={() => setShortcutsOpen(true)}
										/>
									}
								/>
							}
						>
							<Keyboard className="size-3.5" aria-hidden="true" />
						</TooltipTrigger>
						<TooltipContent side="top">{t("shortcuts.openDialog")}</TooltipContent>
					</Tooltip>
				</Toolbar>

				{/* The dialog renders in place: directly under the aside it would ignore the mouse. */}
				<ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
			</div>
		</aside>
	);
}
