import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { Button } from "@memeover/ui/components/ui/button";
import {
	Ban,
	CalendarClock,
	Clapperboard,
	FileAudio,
	ImageIcon,
	MessageSquare,
	Play,
	Send,
	Sticker,
	Video,
} from "lucide-react";
import { type ComponentType, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatDate, formatTime } from "@/shared/helpers";
import type { HistoryItem } from "@/shared/history";
import { ANONYMOUS_AUTHOR_ID, canMuteAuthor } from "@/shared/muted-authors";
import { InlineText } from "@/windows/overlay/components/text-bubble";
import { imageUrl } from "@/windows/overlay/media/image-url";
import memoGhost from "../../assets/memo-demo-ghost.svg";
import memoSound from "../../assets/memo-demo-sound.svg";
import { OverflowName } from "../overflow-name";
import { PersonAvatar } from "../person-avatar";
import { RestingImage } from "./resting-image";

// ─── Types ────────────────────────────────────────────────────────────────────

interface HistoryItemCardProps {
	item: HistoryItem;
	onReplay: (item: HistoryItem) => void;
	onMuteAuthor?: (item: HistoryItem) => void;
	disabled?: boolean;
	expired: boolean;
	/** Offers this item to one person, when the bot can reach them. */
	renderSend?: (item: HistoryItem, expired: boolean) => ReactNode;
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
		<span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-semibold text-foreground">
			<Icon className="size-3.5" aria-hidden="true" />
			{t(labelKey)}
		</span>
	);
}

/** `boxPx`: longest side the image is drawn at. */
export function HistoryItemImage({ item, boxPx }: { item: HistoryItem; boxPx: number }) {
	const [failedUrls, setFailedUrls] = useState<string[]>([]);
	if (item.type !== "MEDIA") return null;
	const url = [imageUrl(item, boxPx, globalThis.devicePixelRatio), item.media_url].find(
		(candidate) => !failedUrls.includes(candidate),
	);
	if (["image", "gif", "sticker"].includes(item.media_type) && url) {
		const Picture = item.media_type === "image" ? "img" : RestingImage;
		return (
			<Picture
				src={url}
				alt=""
				loading="lazy"
				data-media-type={item.media_type}
				data-anonymous={item.anonymous || undefined}
				onError={() => setFailedUrls([...failedUrls, url])}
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

function HistoryProjection({ item, expired }: { item: HistoryItem; expired: boolean }) {
	const { t } = useTranslation();
	if (expired) {
		return (
			<div className="memo-projection">
				<p className="memo-projected-text">{t("history.expired")}</p>
			</div>
		);
	}
	return (
		<div className="memo-projection">
			{item.type === "TEXT" ? (
				<p className="memo-projected-text">
					<InlineText text={item.text} />
				</p>
			) : (
				<HistoryItemImage item={item} boxPx={640} />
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
	expired,
	renderSend,
}: HistoryItemCardProps) {
	const { t, i18n } = useTranslation();
	const anonymous =
		item.author_id === ANONYMOUS_AUTHOR_ID || (item.type === "MEDIA" && item.anonymous);
	const displayName = item.author_display_name ?? item.author_username;

	return (
		<div className="memo-projected-item">
			<HistoryProjection item={item} expired={expired} />
			<div className="memo-frame-caption">
				<div className="flex min-w-0 max-w-full items-center gap-2.5">
					{anonymous ? (
						<span className="grid size-9 shrink-0 place-items-center rounded-full border-2 border-foreground/30 bg-muted text-base leading-none">
							👻
						</span>
					) : (
						<>
							<PersonAvatar name={displayName} url={item.author_avatar_url} />
							<OverflowName text={displayName} className="text-base leading-tight font-bold" />
						</>
					)}
				</div>
				<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
					<time
						className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground tabular-nums"
						dateTime={new Date(item.recordedAt).toISOString()}
					>
						<CalendarClock className="size-4 shrink-0" aria-hidden="true" />
						{formatDate(item.recordedAt, i18n.language)} ·{" "}
						{formatTime(item.recordedAt, i18n.language)}
					</time>
					<MediaTypeBadge item={item} />
					{item.direct && (
						<span className="inline-flex items-center gap-1.5 rounded-md bg-secondary-600 px-2 py-0.5 text-xs font-semibold text-white">
							<Send className="size-3.5" aria-hidden="true" />
							{t("history.direct")}
						</span>
					)}
				</div>
				<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
					<NbButton
						className="font-text font-semibold tracking-normal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
						title={t("history.replay")}
						aria-label={t("history.replay")}
						disabled={disabled || expired}
						onClick={() => onReplay(item)}
					>
						<Play className="size-4" aria-hidden="true" />
						{t("history.replay")}
					</NbButton>
					{renderSend?.(item, expired)}
					{onMuteAuthor && canMuteAuthor(item) && (
						<Button
							variant="ghost"
							className="max-w-full shrink whitespace-normal px-2 text-start text-xs text-muted-foreground hover:text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
							onClick={() => onMuteAuthor(item)}
						>
							<Ban className="size-4 shrink-0" aria-hidden="true" />
							{t("history.muteAuthor")}
						</Button>
					)}
				</div>
			</div>
		</div>
	);
}
