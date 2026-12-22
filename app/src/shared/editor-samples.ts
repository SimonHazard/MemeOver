import bounceGif from "./editor-samples/bounce.gif";
import clipVideo from "./editor-samples/clip.mp4";
import landscapeImage from "./editor-samples/landscape.svg";
import memoAvatar from "./editor-samples/memo-avatar.svg";
import portraitImage from "./editor-samples/portrait.svg";
import squareImage from "./editor-samples/square.svg";
import type { DisplayQueueItem } from "./types";

export type EditorSampleAspect = "16:9" | "9:16" | "1:1";
export type EditorSampleKind = "image" | "gif" | "video";

export interface EditorSample {
	id: string;
	src: string;
	aspect: EditorSampleAspect;
	kind: EditorSampleKind;
}

export const editorSamples: readonly EditorSample[] = [
	{ id: "landscape", src: landscapeImage, aspect: "16:9", kind: "image" },
	{ id: "square", src: squareImage, aspect: "1:1", kind: "image" },
	{ id: "portrait", src: portraitImage, aspect: "9:16", kind: "image" },
	{ id: "gif", src: bounceGif, aspect: "1:1", kind: "gif" },
	{ id: "video", src: clipVideo, aspect: "16:9", kind: "video" },
];

export function editorItem(
	index: number,
	author: string,
	caption: string,
	anonymous: boolean,
): DisplayQueueItem {
	const count = editorSamples.length;
	const safeIndex = Number.isFinite(index) ? ((Math.trunc(index) % count) + count) % count : 0;
	const sample = editorSamples[safeIndex] ?? editorSamples[0];
	const sampleId = `editor-sample-${sample.id}`;

	return {
		type: "MEDIA",
		guild_id: "editor",
		channel_id: "editor",
		message_id: sampleId,
		author_id: "editor-sample",
		author_username: author,
		author_display_name: author,
		author_avatar_url: memoAvatar,
		media_url: sample.src,
		media_type: sample.kind,
		text: caption || undefined,
		timestamp: 0,
		anonymous,
		queueId: sampleId,
	};
}
