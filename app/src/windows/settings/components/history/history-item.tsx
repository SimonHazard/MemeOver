import { Avatar, AvatarFallback, AvatarImage } from "@memeover/ui/components/ui/avatar";
import { Button } from "@memeover/ui/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@memeover/ui/components/ui/tooltip";
import { NB_BTN_DISABLED, NB_HOVER_SHADOW_SM } from "@memeover/ui/lib/nb-classes";
import { cn } from "@memeover/ui/lib/utils";
import {
	Ban,
	Clapperboard,
	FileAudio,
	ImageIcon,
	MessageSquare,
	Play,
	Sticker,
	Video,
} from "lucide-react";
import { type ComponentType, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatDate, formatTime } from "@/shared/helpers";
import type { HistoryItem } from "@/shared/history";
import { canMuteAuthor } from "@/shared/muted-authors";
import { InlineText } from "@/windows/overlay/components/text-bubble";
import memoGhost from "../../assets/memo-demo-ghost.svg";
import memoSound from "../../assets/memo-demo-sound.svg";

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
	if (["image", "gif", "sticker"].includes(item.media_type) && failedUrl !== item.media_url) {
		return (
			<img
				src={item.media_url}
				alt=""
				loading="lazy"
				onError={() => setFailedUrl(item.media_url)}
			/>
		);
	}
	if (item.anonymous)
		return <img src={memoGhost} alt="" loading="lazy" data-memo-history-art="ghost" />;
	if (item.media_type === "audio") {
		return <img src={memoSound} alt="" loading="lazy" data-memo-history-art="sound" />;
	}
	const { icon: Icon } = getMediaConfig(item);
	return <Icon className="size-[1.4em]" aria-hidden="true" />;
}

function HistoryProjection({ item }: { item: HistoryItem }) {
	return (
		<div className="memo-projection">
			{item.type === "TEXT" ? (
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
	const displayName = item.author_display_name ?? item.author_username;
	const initials = displayName.charAt(0).toUpperCase();

	return (
		<div className="memo-projected-item">
			<HistoryProjection item={item} />
			<div className="memo-frame-caption">
				<div className="flex min-w-0 max-w-full items-center gap-2">
					<Avatar className="size-8 shrink-0 border-2 border-foreground/20">
						<AvatarImage src={item.author_avatar_url} alt={displayName} />
						<AvatarFallback className="text-xs font-display">{initials}</AvatarFallback>
					</Avatar>
					<p className="min-w-0 wrap-anywhere font-display text-sm">{displayName}</p>
					{onMuteAuthor && canMuteAuthor(item) && (
						<Tooltip>
							<TooltipTrigger
								render={
									<Button
										variant="outline"
										size="icon-sm"
										aria-label={t("history.muteAuthor")}
										onClick={() => onMuteAuthor(item)}
										className="shrink-0 border-2 border-foreground/30 hover:border-destructive hover:text-destructive"
									/>
								}
							>
								<Ban className="size-3.5" aria-hidden="true" />
							</TooltipTrigger>
							<TooltipContent>{t("history.muteAuthor")}</TooltipContent>
						</Tooltip>
					)}
				</div>
				<div className="flex flex-wrap items-center gap-1.5">
					<span className="text-[11px] text-muted-foreground">
						{formatDate(item.recordedAt)} · {formatTime(item.recordedAt)}
					</span>
					<MediaTypeBadge item={item} />
				</div>
				<Button
					variant="outline"
					size="sm"
					className={cn(
						"shrink-0 border-2 border-foreground/30 hover:border-foreground hover:bg-primary-400/10",
						NB_HOVER_SHADOW_SM,
						"active:shadow-none active:translate-x-0.5 active:translate-y-0.5 transition-[translate,box-shadow,border-color,background-color] duration-150 ease-out",
						NB_BTN_DISABLED,
					)}
					title={t("history.replay")}
					aria-label={t("history.replay")}
					disabled={disabled}
					onClick={() => onReplay(item)}
				>
					<Play className="size-3.5" aria-hidden="true" />
					{t("history.replay")}
				</Button>
			</div>
		</div>
	);
}
