import { describe, expect, test } from "bun:test";
import { COPY_PAUSE_MS, copiesPaused, imageUrl, isPlainStill } from "./image-url";

const signed = "https://cdn.discordapp.com/attachments/1/2/meme.png?ex=7fffffff&is=1&hm=ab&";
const wide = { media_url: signed, width: 2559, height: 1439 };

describe("the copy asked for an image", () => {
	const askedSize = (...args: Parameters<typeof imageUrl>) => {
		const { searchParams } = new URL(imageUrl(...args));
		return [Number(searchParams.get("width")), Number(searchParams.get("height"))];
	};

	test("keeps the signature and moves to the host that resizes", () => {
		const url = new URL(imageUrl(wide, 648, 1));
		expect(url.origin + url.pathname).toBe("https://media.discordapp.net/attachments/1/2/meme.png");
		expect(Object.fromEntries(url.searchParams)).toEqual({
			ex: "7fffffff",
			is: "1",
			hm: "ab",
			width: "720",
			height: "405",
			format: "webp",
			animated: "true",
		});
	});

	test("covers the box on any screen, in the ratio of the original", () => {
		expect(askedSize(wide, 648, 2)).toEqual([1440, 810]);
		expect(askedSize({ ...wide, width: 1439, height: 2559 }, 648, 1)).toEqual([405, 720]);
		expect(askedSize({ ...wide, width: 3000, height: 3000 }, 721, 1)).toEqual([1080, 1080]);
		// Discord refuses a side of 0.
		expect(askedSize({ ...wide, width: 9000, height: 3 }, 648, 1)).toEqual([720, 1]);
	});

	test("never asks for more than the original", () => {
		for (const longest of [200, 720, 1000]) {
			const item = { ...wide, width: longest, height: 100 };
			expect(imageUrl(item, 721, 1)).toBe(signed);
		}
		expect(imageUrl({ ...wide, width: 9000 }, 1441, 2)).toBe(signed);
	});

	test("leaves everything else alone", () => {
		for (const media_url of [
			"https://i.imgur.com/meme.png",
			"https://static-cdn.jtvnw.net/meme.png",
			"https://cdn.discordapp.com/ephemeral-attachments/1/2/meme.png?ex=7fffffff",
			"not a url",
		]) {
			expect(imageUrl({ ...wide, media_url }, 648, 1)).toBe(media_url);
		}
		// Older bots, /memeover secret and Twitch send no dimensions.
		expect(imageUrl({ media_url: signed }, 648, 1)).toBe(signed);
	});
});

describe("files a resized copy would change", () => {
	const bytes = (...parts: (string | number[])[]) =>
		new Uint8Array(
			parts.flatMap((part) => (typeof part === "string" ? [...Buffer.from(part, "latin1")] : part)),
		);
	const png = (...chunks: string[]) => bytes([0x89], "PNG\r\n\x1a\n", "\0\0\0\rIHDR", ...chunks);
	const jpeg = (...orientation: number[]) =>
		bytes([0xff, 0xd8, 0xff, 0xe1, 0, 34], "Exif\0\0", orientation, [0xff, 0xdb]);

	test("an animated PNG would freeze", () => {
		expect(isPlainStill(png("sRGB", "IDAT"))).toBe(true);
		expect(isPlainStill(png("acTL", "fcTL", "IDAT"))).toBe(false);
	});

	test("a PNG whose pixels start later may be animated", () => {
		expect(isPlainStill(png("iCCP"))).toBe(false);
	});

	test("a photo turned by EXIF could be stretched", () => {
		const littleEndian = (value: number) => [0x12, 1, 3, 0, 1, 0, 0, 0, value, 0, 0, 0];
		const bigEndian = (value: number) => [1, 0x12, 0, 3, 0, 0, 0, 1, 0, value, 0, 0];
		for (const order of [littleEndian, bigEndian]) {
			expect(isPlainStill(jpeg(...order(1)))).toBe(true);
			for (const turned of [2, 3, 6, 8]) expect(isPlainStill(jpeg(...order(turned)))).toBe(false);
		}
		expect(isPlainStill(jpeg())).toBe(true);
	});
});

test("one failed copy sends the next images to their originals, then copies get another chance", () => {
	expect(copiesPaused(undefined, 0)).toBe(false);
	expect(copiesPaused(0, 0)).toBe(true);
	expect(copiesPaused(5_000, 5_000 + COPY_PAUSE_MS - 1)).toBe(true);
	expect(copiesPaused(5_000, 5_000 + COPY_PAUSE_MS)).toBe(false);
});
