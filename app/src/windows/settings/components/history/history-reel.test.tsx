import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import i18n from "@/i18n";
import type { MediaQueueItem } from "@/shared/types";
import { HistoryReel } from "./history-reel";

const author = {
	guild_id: "guild-test",
	channel_id: "channel-test",
	message_id: "message-test",
	timestamp: 1000,
	author_id: "123",
	author_username: "Test author",
	author_avatar_url: "",
	queueId: "test-history",
	recordedAt: 1000,
};
const media: MediaQueueItem & { recordedAt: number } = {
	...author,
	type: "MEDIA",
	media_type: "image",
	media_url: "https://example.com/test.png",
};

describe("history reel", () => {
	for (const [name, item] of [
		["fresh media", media],
		["expired Discord media", { ...media, media_url: "https://cdn.discordapp.com/a?ex=1" }],
		["text", { ...author, type: "TEXT", text: "Test text" }],
		["anonymous media", { ...media, author_id: "secret", anonymous: true }],
		["anonymous audio", { ...media, media_type: "audio", author_id: "secret", anonymous: true }],
	] as const) {
		test(name, () => {
			const html = renderToStaticMarkup(
				<HistoryReel items={[item]} disabled={false} onReplay={() => {}} onMuteAuthor={() => {}} />,
			);
			if (name === "expired Discord media") {
				expect(html).toContain(i18n.t("history.expiredHint"));
				expect(html).toContain('data-expired="true"');
				const replay = html
					.match(/<button[^>]*>/g)
					?.find((tag) => tag.includes(`aria-label="${i18n.t("history.replay")}"`));
				expect(replay).toContain('disabled=""');
				expect(html).toContain(i18n.t("history.muteAuthor"));
				return;
			}
			expect(html).toContain(i18n.t("history.replay"));
			if (name.startsWith("anonymous")) {
				expect(html).not.toContain(i18n.t("history.muteAuthor"));
			} else {
				expect(html).toContain(i18n.t("history.muteAuthor"));
			}
			if (name === "anonymous media") expect(html).toContain(media.media_url);
			if (name === "anonymous audio") expect(html).toContain('data-memo-history-art="ghost"');
		});
	}
});
