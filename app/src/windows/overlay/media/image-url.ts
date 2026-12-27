import { isDiscordCdnUrl, type MediaEvent } from "@memeover/shared";

/** Few sizes, so that players with similar screens share the same file on Discord's CDN. */
const SIDES = [240, 480, 720, 1080, 1440, 2160, 2880];

/**
 * What to load to draw an image in a box of `boxPx` CSS pixels: a copy resized by Discord, or
 * `media_url` itself when the bot sent no dimensions or the original is not larger.
 *
 * Discord ignores a side given alone, refuses to enlarge, and stretches to the ratio it is given.
 */
export function imageUrl(
	{ media_url, width, height }: Pick<MediaEvent, "media_url" | "width" | "height">,
	boxPx: number,
	pixelRatio: number,
): string {
	if (!width || !height || !isDiscordCdnUrl(media_url)) return media_url;
	const longest = Math.max(width, height);
	const side = SIDES.find((candidate) => candidate >= boxPx * pixelRatio);
	const url = new URL(media_url);
	if (!side || side >= longest || !url.pathname.startsWith("/attachments/")) return media_url;
	url.hostname = "media.discordapp.net";
	url.searchParams.set("width", String(Math.ceil((width * side) / longest)));
	url.searchParams.set("height", String(Math.ceil((height * side) / longest)));
	url.searchParams.set("format", "webp");
	url.searchParams.set("animated", "true");
	return url.href;
}

/** EXIF orientations 2 to 8, in both byte orders. */
const TURNED = /12010300010000000[2-8]|0112000300000001000[2-8]/;
const PNG = "89504e47";
const ACTL = "6163544c";
const IDAT = "49444154";

/**
 * Whether a resized copy looks like the file starting with these bytes. Discord does not say that a
 * PNG is animated, and may draw a photo turned by EXIF differently.
 */
export function isPlainStill(header: Uint8Array): boolean {
	const hex = Array.from(header, (byte) => byte.toString(16).padStart(2, "0")).join("");
	if (TURNED.test(hex)) return false;
	// The chunk that animates a PNG comes before its pixels.
	return !hex.startsWith(PNG) || (hex.includes(IDAT) && !hex.includes(ACTL));
}

/** Reads the first bytes of an image. A file that cannot be checked is not considered plain. */
export async function fetchIsPlainStill(url: string, signal: AbortSignal): Promise<boolean> {
	try {
		const response = await fetch(url, { headers: { Range: "bytes=0-8191" }, signal });
		if (response.status === 206) return isPlainStill(new Uint8Array(await response.arrayBuffer()));
		await response.body?.cancel();
	} catch {}
	return false;
}

/** Counted once the original's first bytes prove that the connection works. */
const COPY_START_MS = 1_000;
const COPY_END_MS = 5_000;
/** How long originals are loaded directly after Discord failed to give a copy. */
export const COPY_PAUSE_MS = 10 * 60_000;
let copyFailedAt: number | undefined;

/** Discord failing once is enough: a pause costs what originals cost, a new failure costs seconds. */
export function copiesPaused(failedAt = copyFailedAt, now = performance.now()): boolean {
	return failedAt !== undefined && now - failedAt < COPY_PAUSE_MS;
}

/**
 * Loads a copy out of sight, ready for an `<img>`. False when the original must be drawn instead:
 * it would look different, or Discord refused the copy, did not answer or stopped halfway.
 */
export async function loadCopy(
	original: string,
	copy: string,
	signal: AbortSignal,
): Promise<boolean> {
	const image = new Image();
	const cancel = () => {
		image.src = "";
	};
	signal.addEventListener("abort", cancel);
	// Not `decode()`, which can wait for a frame that a hidden window never draws.
	const loaded = new Promise<boolean>((resolve) => {
		image.onload = () => resolve(true);
		image.onerror = () => resolve(false);
	});
	image.src = copy;
	const late = (ms: number) => new Promise<false>((resolve) => setTimeout(resolve, ms, false));
	const plain = await Promise.race([fetchIsPlainStill(original, signal), late(COPY_END_MS)]);
	const usable =
		plain &&
		(await Promise.race([
			loaded,
			late(COPY_START_MS).then(() => image.naturalHeight > 0 && loaded),
			late(COPY_END_MS),
		]));
	if (signal.aborted) return false;
	if (plain && !usable) copyFailedAt = performance.now();
	if (!usable) cancel();
	return usable;
}
