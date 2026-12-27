import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import { createGifVideoLookup, startsOpaque } from "./gif-video";

const GIF = "https://i.imgur.com/abc1234.gif";
const MP4 = "https://i.imgur.com/abc1234.mp4";

interface Head {
	transparent?: boolean;
	disposal?: number;
	frame?: [left: number, top: number, width: number, height: number];
	comment?: number;
}

/** First bytes of a 300 x 200 GIF with a 4-colour palette, up to its first frame. */
function gifHead({ transparent, disposal = 1, frame = [0, 0, 300, 200], comment = 0 }: Head = {}) {
	const u16 = (...values: number[]) => values.flatMap((value) => [value & 0xff, value >> 8]);
	return new Uint8Array([
		...new TextEncoder().encode("GIF89a"),
		...u16(300, 200),
		...[0x81, 0, 0],
		...Array(12).fill(0x55),
		...(comment ? [0x21, 0xfe, comment, ...Array(comment).fill(0x2c), 0] : []),
		...[0x21, 0xf9, 4, (disposal << 2) | (transparent ? 1 : 0), 5, 0, 0, 0],
		...[0x2c, ...u16(...frame), 0, 2, 0],
	]);
}

function host({
	head = gifHead(),
	gifBytes = 4_000_000,
	gif = {},
	mp4 = {},
}: {
	head?: Uint8Array<ArrayBuffer>;
	gifBytes?: number;
	gif?: { status?: number; headers?: Record<string, string> };
	mp4?: { status?: number; headers?: Record<string, string> };
} = {}) {
	const requests: { url: string; init: RequestInit }[] = [];
	const request = async (url: string, init: RequestInit) => {
		requests.push({ url, init });
		return url.endsWith(".gif")
			? new Response(head, {
					status: gif.status ?? 206,
					headers: {
						"content-range": `bytes 0-2047/${gifBytes}`,
						"content-length": String(head.length),
						...gif.headers,
					},
				})
			: new Response(null, {
					status: mp4.status ?? 200,
					headers: { "content-type": "video/mp4", "content-length": "300000", ...mp4.headers },
				});
	};
	return { requests, request };
}

afterEach(() => {
	setSystemTime();
});

test("reads opacity from the start of a GIF", () => {
	expect(startsOpaque(gifHead())).toBe(true);
	expect(startsOpaque(gifHead({ disposal: 0 }))).toBe(true);
	expect(startsOpaque(gifHead({ comment: 200 }))).toBe(true);
	expect(startsOpaque(gifHead({ transparent: true }))).toBe(false);
	// The frame is erased before the next one: what follows may show the desktop.
	expect(startsOpaque(gifHead({ disposal: 2 }))).toBe(false);
	expect(startsOpaque(gifHead({ disposal: 3 }))).toBe(false);
	expect(startsOpaque(gifHead({ frame: [1, 0, 299, 200] }))).toBe(false);
	expect(startsOpaque(gifHead({ frame: [0, 0, 300, 199] }))).toBe(false);
});

test("never guesses from a damaged or foreign file", () => {
	const head = gifHead();
	for (let length = 0; length < head.length - 2; length++) {
		expect(startsOpaque(head.subarray(0, length))).toBe(false);
	}
	expect(startsOpaque(new Uint8Array(2_048))).toBe(false);
	expect(startsOpaque(new Uint8Array(2_048).fill(0xff))).toBe(false);
	expect(startsOpaque(new TextEncoder().encode("<!doctype html><title>removed</title>"))).toBe(
		false,
	);
});

describe("lookup", () => {
	test("replaces a heavy opaque GIF, sending nothing but the address of the clip", async () => {
		const { request, requests } = host();
		const find = createGifVideoLookup({ enabled: true, request });

		expect(await find(`${GIF}?shared-by=someone`)).toBe(MP4);
		expect(requests.map(({ url }) => url).sort()).toEqual([GIF, MP4]);
		for (const { init } of requests) {
			expect(init.redirect).toBe("manual");
			expect(init.signal?.aborted).toBe(true);
			const { headers, method, redirect, signal, ...others } = init;
			expect(others).toEqual({});
			expect(headers ?? { range: "bytes=0-2047" }).toEqual({ range: "bytes=0-2047" });
		}
	});

	test("keeps GIPHY's changing path segment", async () => {
		const find = createGifVideoLookup({ enabled: true, request: host().request });
		const clip = "https://media3.giphy.com/media/v1.Y2lkPTc5MGI3NjEx/fHoqSTQTsgSbfUoiTw/giphy";
		expect(await find(`${clip}.gif?cid=1&rid=giphy.gif&ct=g`)).toBe(`${clip}.mp4`);
	});

	test.each([
		["under 1 MB", { gifBytes: 999_999 }],
		["transparent", { head: gifHead({ transparent: true }) }],
		["MP4 more than half its size", { mp4: { headers: { "content-length": "2000001" } } }],
		["MP4 of unknown size", { mp4: { headers: { "content-length": "" } } }],
		["MP4 missing", { mp4: { status: 404 } }],
		["MP4 redirected to a page", { mp4: { status: 302 } }],
		["MP4 that is a page", { mp4: { headers: { "content-type": "text/html" } } }],
		["GIF removed", { gif: { status: 302 } }],
		["range ignored", { gif: { status: 200 } }],
		["oversized answer", { gif: { headers: { "content-length": "4000000" } } }],
	])("keeps the GIF and keeps asking: %s", async (_, options) => {
		const { request, requests } = host(options);
		const find = createGifVideoLookup({ enabled: true, request });
		expect(await find(GIF)).toBe(GIF);
		expect(await find(GIF)).toBe(GIF);
		expect(requests).toHaveLength(4);
	});

	test("asks nothing about other links", () => {
		const { request, requests } = host();
		const find = createGifVideoLookup({ enabled: true, request });
		for (const url of [
			MP4,
			"https://i.imgur.com/abc1234.png",
			"https://i.imgur.com/a/abc1234.gif",
			"https://media.giphy.com/media/abc/200.gif",
			"https://i.giphy.com/abc.gif",
			"https://media.tenor.com/aAAAAC/x.gif",
			"https://static.klipy.com/ii/a/b.gif",
			"https://cdn.discordapp.com/attachments/1/2/a.gif",
			"https://i.imgur.com.evil.example/abc1234.gif",
			"not a link",
		]) {
			expect(find(url)).toBeNull();
		}
		expect(createGifVideoLookup({ enabled: false, request })(GIF)).toBeNull();
		expect(requests).toHaveLength(0);
	});

	test.each([
		["403", { gif: { status: 403 } }],
		["429 on the MP4", { mp4: { status: 429 } }],
		["503", { gif: { status: 503 } }],
	])("leaves a refusing host alone for five minutes: %s", async (_, options) => {
		const { request, requests } = host(options);
		const find = createGifVideoLookup({ enabled: true, request });
		const start = Date.now();
		setSystemTime(start);
		expect(await find(GIF)).toBe(GIF);
		expect(find(GIF)).toBeNull();
		expect(requests).toHaveLength(2);
		// The other host still answers.
		expect(find("https://media.giphy.com/media/abc/giphy.gif")).not.toBeNull();
		setSystemTime(start + 5 * 60_000);
		expect(find(GIF)).not.toBeNull();
	});

	test("gives up after half a second and does not wait for that host again", async () => {
		const find = createGifVideoLookup({
			enabled: true,
			request: (_, { signal }) =>
				new Promise((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason))),
		});
		const start = performance.now();
		expect(await find(GIF)).toBe(GIF);
		expect(performance.now() - start).toBeWithin(450, 1_000);
		expect(find(GIF)).toBeNull();
	});

	test("does not wait for the MP4 of a GIF it keeps", async () => {
		const { request } = host({ gifBytes: 200_000 });
		const find = createGifVideoLookup({
			enabled: true,
			request: (url, init) =>
				url === GIF
					? request(url, init)
					: new Promise((_, reject) =>
							init.signal?.addEventListener("abort", () => reject(init.signal?.reason)),
						),
		});
		const start = performance.now();
		expect(await find(GIF)).toBe(GIF);
		expect(performance.now() - start).toBeLessThan(200);
		expect(find(GIF)).not.toBeNull();
	});

	test("runs sixteen lookups at most, then accepts new ones", async () => {
		const { request } = host();
		const find = createGifVideoLookup({ enabled: true, request });
		const running = Array.from({ length: 16 }, () => find(GIF));
		expect(running).not.toContain(null);
		expect(find(GIF)).toBeNull();
		await Promise.all(running);
		expect(find(GIF)).not.toBeNull();
	});
});
