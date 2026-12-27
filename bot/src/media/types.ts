import type { MediaType } from "@memeover/shared";

export interface ExtractedMedia {
	url: string;
	media_type: MediaType;
	width?: number;
	height?: number;
}
