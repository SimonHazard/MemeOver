import { Avatar, AvatarFallback, AvatarImage } from "@memeover/ui/components/ui/avatar";
import { Button } from "@memeover/ui/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@memeover/ui/components/ui/tooltip";
import { NB_BTN_DISABLED, NB_HOVER_SHADOW_SM } from "@memeover/ui/lib/nb-classes";
import { cn } from "@memeover/ui/lib/utils";
import {
	Clapperboard,
	EyeOff,
	FileAudio,
	ImageIcon,
	MessageSquare,
	Play,
	Sticker,
	Video,
} from "lucide-react";
import { type ComponentType, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatDate, formatTime } from "@/shared/helpers";
import type { HistoryItem } from "@/shared/history";
import { isMediaExpired } from "@/shared/history-expiry";
import { canMuteAuthor } from "@/shared/muted-authors";
import { InlineText } from "@/windows/overlay/components/text-bubble";

// ─── Types ────────────────────────────────────────────────────────────────────

interface HistoryItemCardProps {
	item: HistoryItem;
	onReplay: (item: HistoryItem) => void;
	onMuteAuthor?: (item: HistoryItem) => void;
	disabled?: boolean;
}

// ─── Media type config ────────────────────────────────────────────────────────

type MediaIconConfig = {
	icon: ComponentType<{ className?: string }>;
	labelKey: string;
};

export function getMediaConfig(item: HistoryItem): MediaIconConfig {
	if (item.type === "TEXT") return { icon: MessageSquare, labelKey: "display.type_text" };
	switch (item.media_type) {
		case "gif":
			return { icon: Clapperboard, labelKey: "display.type_gif" };
		case "video":
			return { icon: Video, labelKey: "display.type_video" };
		case "audio":
			return { icon: FileAudio, labelKey: "display.type_audio" };
		case "sticker":
			return { icon: Sticker, labelKey: "display.type_sticker" };
		default:
			return { icon: ImageIcon, labelKey: "display.type_image" };
	}
}

// ─── MediaTypeBadge ───────────────────────────────────────────────────────────

function MediaTypeBadge({ item }: { item: HistoryItem }) {
	const { t } = useTranslation();
	const { icon: Icon, labelKey } = getMediaConfig(item);
	return (
		<span className="inline-flex items-center gap-1 border border-foreground/25 rounded px-1.5 py-0.5 text-[10px] font-display tracking-wide text-muted-foreground shrink-0">
			<Icon className="h-2.5 w-2.5" />
			{t(labelKey)}
		</span>
	);
}

export function HistoryItemImage({ item }: { item: HistoryItem }) {
	const [failedUrl, setFailedUrl] = useState<string>();
	if (item.type !== "MEDIA") return null;
	const { icon: Icon } = getMediaConfig(item);
	if (!["image", "gif", "sticker"].includes(item.media_type) || failedUrl === item.media_url) {
		return <Icon className="size-[1.4em]" aria-hidden="true" />;
	}
	return (
		<img src={item.media_url} alt="" loading="lazy" onError={() => setFailedUrl(item.media_url)} />
	);
}

function HistoryProjection({ item, expired }: { item: HistoryItem; expired: boolean }) {
	const { icon: Icon } = getMediaConfig(item);
	return (
		<div className="memo-projection" data-expired={expired || undefined}>
			{expired ? (
				<Icon className="size-9" aria-hidden="true" />
			) : item.type === "TEXT" ? (
				<p className="memo-projected-text">
					<InlineText text={item.text} />
				</p>
			) : (
				<HistoryItemImage item={item} />
			)}
		</div>
	);
}

// ─── Component ────────────────────────────────────────────────────────────────

export function HistoryItemCard({
	item,
	onReplay,
	onMuteAuthor,
	disabled = false,
}: HistoryItemCardProps) {
	const { t } = useTranslation();
	const expired = isMediaExpired(item, Date.now());
	// Base UI tooltips are visual only; screen readers get the expiry hint from here.
	const expiredHintId = useId();
	const displayName = item.author_display_name ?? item.author_username;
	const initials = displayName.charAt(0).toUpperCase();

	return (
		<div className="memo-projected-item">
			<HistoryProjection item={item} expired={expired} />
			<div className="memo-frame-caption">
				<div className="flex items-center gap-3">
					<Avatar className="size-8 shrink-0 border-2 border-foreground/20">
						<AvatarImage src={item.author_avatar_url} alt={displayName} />
						<AvatarFallback className="text-xs font-display">{initials}</AvatarFallback>
					</Avatar>
					<p className="min-w-0 wrap-anywhere font-display text-sm">{displayName}</p>
				</div>
				<div className="flex flex-wrap items-center gap-1.5">
					<span className="text-[11px] text-muted-foreground">
						{formatDate(item.recordedAt)} · {formatTime(item.recordedAt)}
					</span>
					<MediaTypeBadge item={item} />
					{expired && (
						<span className="rounded border border-destructive/40 px-1.5 py-0.5 text-[10px] font-display text-muted-foreground">
							{t("history.expired")}
						</span>
					)}
				</div>
				<div className="flex flex-wrap gap-2">
					{onMuteAuthor && canMuteAuthor(item) && (
						<Tooltip>
							<TooltipTrigger
								render={
									<Button
										variant="outline"
										size="icon"
										aria-label={t("history.muteAuthor")}
										onClick={() => onMuteAuthor(item)}
										className="shrink-0 border-2 border-foreground/30"
									/>
								}
							>
								<EyeOff className="h-3.5 w-3.5" />
							</TooltipTrigger>
							<TooltipContent>{t("history.muteAuthor")}</TooltipContent>
						</Tooltip>
					)}
					{/* ── Replay button ── */}
					<Tooltip>
						<TooltipTrigger
							render={
								<span
									tabIndex={expired ? 0 : undefined}
									aria-describedby={expired ? expiredHintId : undefined}
								/>
							}
						>
							<Button
								variant="outline"
								size="sm"
								className={cn(
									"shrink-0 border-2 border-foreground/30",
									cn("hover:border-foreground hover:bg-primary-400/10", NB_HOVER_SHADOW_SM),
									"active:shadow-none active:translate-x-0.5 active:translate-y-0.5 transition-[translate,box-shadow,border-color,background-color] duration-150 ease-out",
									NB_BTN_DISABLED,
								)}
								title={expired ? undefined : t("history.replay")}
								aria-label={t("history.replay")}
								disabled={disabled || expired}
								onClick={() => onReplay(item)}
							>
								<Play className="h-3.5 w-3.5" aria-hidden="true" />
								{t("history.replay")}
							</Button>
						</TooltipTrigger>
						{expired && <TooltipContent>{t("history.expiredHint")}</TooltipContent>}
					</Tooltip>
					{expired && (
						<span id={expiredHintId} className="sr-only">
							{t("history.expiredHint")}
						</span>
					)}
				</div>
			</div>
		</div>
	);
}
