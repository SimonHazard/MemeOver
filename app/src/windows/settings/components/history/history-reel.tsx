import { Tooltip, TooltipContent, TooltipTrigger } from "@memeover/ui/components/ui/tooltip";
import {
	type CSSProperties,
	type KeyboardEvent,
	type ReactNode,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { formatDate, formatTime } from "@/shared/helpers";
import type { HistoryItem } from "@/shared/history";
import { getMediaExpiresAt, isMediaExpired } from "@/shared/history-expiry";
import ghost from "../../assets/memo-demo-ghost.svg";
import { getMediaConfig, HistoryItemCard, HistoryItemImage } from "./history-item";

function frameKey(item: HistoryItem) {
	return `${item.recordedAt}-${item.message_id}`;
}

function FilmFrame({ item, expired }: { item: HistoryItem; expired: boolean }) {
	const { t, i18n } = useTranslation();
	const { icon: Icon, labelKey } = getMediaConfig(item);
	const author = item.author_display_name ?? item.author_username;
	return (
		<>
			<span className="memo-film-image" data-expired={expired || undefined} aria-hidden="true">
				{expired || item.type === "TEXT" ? (
					<Icon className="size-4" />
				) : (
					<HistoryItemImage item={item} boxPx={160} />
				)}
			</span>
			<time dateTime={new Date(item.recordedAt).toISOString()}>
				<span className="sr-only">
					{author} · {t(labelKey)} · {expired && `${t("history.expired")} · `}
					{formatDate(item.recordedAt, i18n.language)} ·{" "}
				</span>
				{formatTime(item.recordedAt, i18n.language)}
			</time>
		</>
	);
}

interface HistoryReelProps {
	items: HistoryItem[];
	disabled: boolean;
	onReplay: (item: HistoryItem) => void;
	onMuteAuthor: (item: HistoryItem) => void;
	renderSend?: (item: HistoryItem, expired: boolean) => ReactNode;
}

export function HistoryReel({
	items,
	disabled,
	onReplay,
	onMuteAuthor,
	renderSend,
}: HistoryReelProps) {
	const { t } = useTranslation();
	const [selectedKey, setSelectedKey] = useState<string>();
	const [focusKey, setFocusKey] = useState<string>();
	const [, refreshExpiry] = useState(0);
	const expiredHintId = useId();
	const lastFocused = useRef<HTMLElement>(null);
	const tabStopButton = useRef<HTMLButtonElement>(null);
	const emptyState = useRef<HTMLDivElement>(null);
	const now = Date.now();
	const frames = items.map((item) => {
		const expiresAt = getMediaExpiresAt(item);
		return {
			item,
			key: frameKey(item),
			expiresAt,
			expired: expiresAt !== undefined && expiresAt < now,
		};
	});
	const available = frames.filter((frame) => !frame.expired);
	const current = frames.find((frame) => frame.key === selectedKey) ?? available[0] ?? frames[0];
	const activeKey = current?.key;
	const activeIndex = frames.findIndex((frame) => frame.key === activeKey);
	const prevFrame = useRef<{ key?: string; index: number }>({
		key: activeKey,
		index: activeIndex,
	});
	const frameDirection = useRef(0);
	if (prevFrame.current.key !== activeKey) {
		if (prevFrame.current.key !== undefined && activeIndex >= 0 && prevFrame.current.index >= 0) {
			frameDirection.current = activeIndex >= prevFrame.current.index ? 1 : -1;
		} else {
			frameDirection.current = 0;
		}
	}
	// A new item shifts the selected frame without changing its key.
	prevFrame.current = { key: activeKey, index: activeIndex };
	const tabStopKey = frames.find((frame) => frame.key === focusKey)?.key ?? activeKey;
	const nextExpiry = available.reduce(
		(earliest, frame) => Math.min(earliest, frame.expiresAt ?? Infinity),
		Infinity,
	);

	// Keep the same entry when a new one arrives. A removed selection advances to the latest item.
	if (selectedKey !== activeKey) setSelectedKey(activeKey);
	if (focusKey !== undefined && !frames.some((frame) => frame.key === focusKey)) {
		setFocusKey(undefined);
	}

	useEffect(() => {
		if (!Number.isFinite(nextExpiry)) return;
		let timer: ReturnType<typeof setTimeout>;
		function updateAtExpiry() {
			// The Discord expiry helper considers the link valid through the signed timestamp.
			const delay = nextExpiry - Date.now() + 1;
			if (delay <= 0) {
				refreshExpiry((version) => version + 1);
				return;
			}
			timer = setTimeout(updateAtExpiry, Math.min(delay, 2_147_483_647));
		}
		updateAtExpiry();
		return () => clearTimeout(timer);
	}, [nextExpiry]);

	useLayoutEffect(() => {
		const focusedElement = lastFocused.current;
		if (
			focusedElement &&
			document.activeElement === document.body &&
			(!focusedElement.isConnected || focusedElement.matches(":disabled"))
		) {
			(tabStopButton.current ?? emptyState.current)?.focus({ preventScroll: true });
		}
	});

	function navigateFrames(event: KeyboardEvent<HTMLButtonElement>, index: number) {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		const nextIndex =
			event.key === "ArrowLeft"
				? index - 1
				: event.key === "ArrowRight"
					? index + 1
					: event.key === "Home"
						? 0
						: event.key === "End"
							? frames.length - 1
							: null;
		if (nextIndex === null) return;
		event.preventDefault();
		const next = frames[nextIndex];
		if (!next) return;
		setSelectedKey(next.key);
		event.currentTarget
			.closest("ol")
			?.querySelectorAll<HTMLButtonElement>("button")
			[nextIndex]?.focus();
	}

	return (
		<div
			className="memo-history-reel"
			onFocusCapture={(event) => {
				if (event.target instanceof HTMLElement) lastFocused.current = event.target;
			}}
			onBlurCapture={(event) => {
				if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
					lastFocused.current = null;
				}
			}}
		>
			{frames.length > 0 ? (
				<div className="memo-reel">
					<ol className="memo-filmstrip" aria-labelledby="history-title">
						{frames.map(({ item, key, expired }, index) => (
							<li key={key}>
								<Tooltip disabled={!expired} closeOnPress={false}>
									<TooltipTrigger
										type="button"
										className="memo-film-frame"
										aria-describedby={expired ? expiredHintId : undefined}
										aria-pressed={key === activeKey}
										ref={key === tabStopKey ? tabStopButton : undefined}
										tabIndex={key === tabStopKey ? 0 : -1}
										onFocus={() => setFocusKey(key)}
										onClick={() => setSelectedKey(key)}
										onKeyDown={(event) => navigateFrames(event, index)}
									>
										<FilmFrame item={item} expired={expired} />
									</TooltipTrigger>
									{expired && <TooltipContent>{t("history.expiredHint")}</TooltipContent>}
								</Tooltip>
							</li>
						))}
					</ol>
					{available.length < frames.length && (
						<span id={expiredHintId} hidden>
							{t("history.expiredHint")}
						</span>
					)}
					{current && (
						<div
							key={current.key}
							className={frameDirection.current !== 0 ? "memo-projected-stage" : undefined}
							style={
								frameDirection.current !== 0
									? ({ "--frame-dir": `${frameDirection.current * 6}px` } as CSSProperties)
									: undefined
							}
						>
							<HistoryItemCard
								item={current.item}
								expired={current.expired}
								disabled={disabled}
								onMuteAuthor={onMuteAuthor}
								renderSend={renderSend}
								onReplay={(item) => {
									if (!isMediaExpired(item, Date.now())) onReplay(item);
								}}
							/>
						</div>
					)}
				</div>
			) : (
				<div ref={emptyState} tabIndex={-1} className="memo-reel-empty bg-card">
					<img src={ghost} alt="" width="160" height="90" />
					<p className="font-text font-semibold">{t("history.empty")}</p>
					{!disabled && (
						<p className="mt-1 font-text text-sm text-muted-foreground">{t("history.emptyHint")}</p>
					)}
				</div>
			)}
		</div>
	);
}
