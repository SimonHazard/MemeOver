import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatDate, formatTime } from "@/shared/helpers";
import type { HistoryItem } from "@/shared/history";
import { isMediaExpired } from "@/shared/history-expiry";
import { getMediaConfig, HistoryItemCard, HistoryItemImage } from "./history-item";

function frameKey(item: HistoryItem) {
	return `${item.recordedAt}-${item.message_id}`;
}

function FilmFrame({ item }: { item: HistoryItem }) {
	const { t } = useTranslation();
	const { icon: Icon, labelKey } = getMediaConfig(item);
	const expired = isMediaExpired(item, Date.now());
	const author = item.author_display_name ?? item.author_username;
	return (
		<>
			<span className="memo-film-image" data-expired={expired || undefined} aria-hidden="true">
				{expired || item.type === "TEXT" ? (
					<Icon className="size-4" />
				) : (
					<HistoryItemImage item={item} />
				)}
			</span>
			<time dateTime={new Date(item.recordedAt).toISOString()}>
				<span className="sr-only">
					{author} · {t(labelKey)} · {expired && `${t("history.expired")} · `}
					{formatDate(item.recordedAt)} ·{" "}
				</span>
				{formatTime(item.recordedAt)}
			</time>
		</>
	);
}

interface HistoryReelProps {
	items: HistoryItem[];
	disabled: boolean;
	onReplay: (item: HistoryItem) => void;
	onMuteAuthor: (item: HistoryItem) => void;
}

export function HistoryReel({ items, disabled, onReplay, onMuteAuthor }: HistoryReelProps) {
	const { t } = useTranslation();
	const [selectedKey, setSelectedKey] = useState<string>();
	const lastFocused = useRef<HTMLElement>(null);
	const current = items.find((item) => frameKey(item) === selectedKey) ?? items[0];
	const activeKey = current && frameKey(current);
	const selectedButton = useRef<HTMLButtonElement>(null);
	const emptyState = useRef<HTMLDivElement>(null);

	// Keep the same entry when a new one arrives. A removed selection advances to the latest item.
	if (selectedKey !== activeKey) setSelectedKey(activeKey);

	useLayoutEffect(() => {
		const focusedElement = lastFocused.current;
		if (
			focusedElement &&
			document.activeElement === document.body &&
			(!focusedElement.isConnected || focusedElement.matches(":disabled"))
		) {
			(selectedButton.current ?? emptyState.current)?.focus({ preventScroll: true });
		}
	});

	return (
		<div
			onFocusCapture={(event) => {
				if (event.target instanceof HTMLElement) lastFocused.current = event.target;
			}}
			onBlurCapture={(event) => {
				if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
					lastFocused.current = null;
				}
			}}
		>
			{current ? (
				<div className="memo-reel">
					<ol className="memo-filmstrip" aria-labelledby="history-title">
						{items.map((item, index) => {
							const key = frameKey(item);
							const active = key === activeKey;
							return (
								<li key={key}>
									<button
										type="button"
										className="memo-film-frame"
										aria-pressed={active}
										ref={active ? selectedButton : undefined}
										tabIndex={active ? 0 : -1}
										onClick={() => setSelectedKey(key)}
										onKeyDown={(event) => {
											if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
											const nextIndex =
												event.key === "ArrowLeft"
													? index - 1
													: event.key === "ArrowRight"
														? index + 1
														: event.key === "Home"
															? 0
															: event.key === "End"
																? items.length - 1
																: null;
											if (nextIndex === null) return;
											event.preventDefault();
											const next = items[nextIndex];
											if (!next) return;
											setSelectedKey(frameKey(next));
											event.currentTarget
												.closest("ol")
												?.querySelectorAll<HTMLButtonElement>("button")
												[nextIndex]?.focus();
										}}
									>
										<FilmFrame item={item} />
									</button>
								</li>
							);
						})}
					</ol>
					<HistoryItemCard
						item={current}
						disabled={disabled}
						onMuteAuthor={onMuteAuthor}
						onReplay={onReplay}
					/>
				</div>
			) : (
				<div
					ref={emptyState}
					tabIndex={-1}
					className="rounded-lg border-2 border-dashed border-foreground/30 px-4 py-8 text-center"
				>
					<p className="font-text text-sm">{t("history.empty")}</p>
					<p className="mt-1 font-text text-xs text-muted-foreground">{t("history.emptyHint")}</p>
				</div>
			)}
		</div>
	);
}
