import { tryParseUrl } from "@memeover/shared";
import { config } from "../utils/config";
import { logger } from "../utils/logger";
import { clipId } from "./extractor";

const log = logger.child({ module: "gif-video" });

const HEAD_BYTES = 2_048;
const LOOKUP_TIMEOUT_MS = 500;
/** A smaller GIF downloads about as fast as its host answers. */
const MIN_GIF_BYTES = 1_000_000;
const MAX_LOOKUPS = 16;
const HOST_PAUSE_MS = 5 * 60_000;

/** MP4 has no transparency. An opaque GIF starts with a full frame that stays on screen. */
export function startsOpaque(head: Uint8Array): boolean {
	const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
	if (head.length < 13 || String.fromCharCode(...head.subarray(0, 3)) !== "GIF") return false;
	let at = 13 + (head[10] & 0x80 ? 3 << ((head[10] & 7) + 1) : 0);
	let opaque = true;
	while (at + 9 < head.length) {
		if (head[at] === 0x2c) {
			const fromCorner = view.getUint32(at + 1) === 0;
			return opaque && fromCorner && view.getUint32(at + 5, true) === view.getUint32(6, true);
		}
		if (head[at] !== 0x21) return false;
		// Graphic control: bit 0 is a transparent colour, bits 2-4 above 1 erase the frame.
		if (head[at + 1] === 0xf9) opaque = (head[at + 3] & 1) === 0 && (head[at + 3] & 0x1c) <= 4;
		at += 2;
		while (head[at]) at += head[at] + 1;
		at++;
	}
	return false;
}

/** Size of a GIF worth replacing, or null. */
async function heavyOpaqueSize(start: Response): Promise<number | null> {
	const size = Number(start.headers.get("content-range")?.split("/")[1]);
	const received = Number(start.headers.get("content-length") ?? Number.NaN);
	if (start.status !== 206 || !(size >= MIN_GIF_BYTES) || !(received <= HEAD_BYTES)) return null;
	return startsOpaque(new Uint8Array(await start.arrayBuffer())) ? size : null;
}

/**
 * Finds the MP4 that imgur and GIPHY serve next to a GIF. The returned function answers null when
 * there is nothing to wait for. Otherwise it resolves, never rejects, to the MP4 when it is much
 * lighter and looks the same, and to the GIF in every other case.
 */
export function createGifVideoLookup({
	enabled,
	request = (url, init) => fetch(url, init),
}: {
	enabled: boolean;
	request?: (url: string, init: RequestInit) => Promise<Response>;
}): (gif: string) => Promise<string> | null {
	const pausedHosts = new Map<string, number>();
	let running = 0;

	async function lighterUrl(gif: string, { hostname, pathname }: URL): Promise<string> {
		const base = `https://${hostname}${pathname.slice(0, -".gif".length)}`;
		const abort = new AbortController();
		const deadline = setTimeout(() => abort.abort(), LOOKUP_TIMEOUT_MS);
		const init: RequestInit = { redirect: "manual", signal: abort.signal };
		const ask = async (url: string, extra: RequestInit) => {
			const response = await request(url, { ...init, ...extra });
			const { status } = response;
			if (status === 403 || status === 429 || status >= 500) throw new Error(`HTTP ${status}`);
			return response;
		};
		try {
			const video = ask(`${base}.mp4`, { method: "HEAD" });
			// The GIF alone can settle the question while this request is still running.
			video.catch(() => {});
			const gifSize = await heavyOpaqueSize(
				await ask(`${base}.gif`, { headers: { range: `bytes=0-${HEAD_BYTES - 1}` } }),
			);
			if (gifSize === null) return gif;
			const { ok, headers } = await video;
			const videoSize = Number(headers.get("content-length"));
			const lighter = videoSize > 0 && videoSize * 2 <= gifSize;
			return ok && lighter && headers.get("content-type") === "video/mp4" ? `${base}.mp4` : gif;
		} catch {
			// Refused, failed or too slow: the next memes from this host must not wait for nothing.
			pausedHosts.set(hostname, Date.now() + HOST_PAUSE_MS);
			log.info({ event: "gif_video_paused", media_host: hostname }, "GIF video lookups paused");
			return gif;
		} finally {
			clearTimeout(deadline);
			abort.abort();
		}
	}

	return (gif) => {
		const url = tryParseUrl(gif);
		if (!enabled || !url || !clipId(gif) || !/\.gif$/i.test(url.pathname)) return null;
		if (running >= MAX_LOOKUPS || (pausedHosts.get(url.hostname) ?? 0) > Date.now()) return null;
		running++;
		return lighterUrl(gif, url).finally(() => running--);
	};
}

export const findLighterGif = createGifVideoLookup({ enabled: config.gifVideoLookup });
