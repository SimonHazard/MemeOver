import { readFileSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { expect, type Page, type Route, test, type WebSocketRoute } from "@playwright/test";
import { CURRENT_SCHEMA_VERSION, DEFAULT_SETTINGS } from "../../app/src/shared/types";
import { type DesktopStubWindow, installDesktopStub } from "./desktop-stub";

// The overlay draws a copy resized by Discord instead of a heavy original. Nothing may move or
// change size because of it, and no meme may be lost or frozen.

const guildId = "123456789012345678";
const wsUrl = "ws://images.test/ws";
const original = "https://cdn.discordapp.com/attachments/1/2/meme.png?ex=7fffffff&is=1&hm=ab";
const RED = [255, 0, 0];
const BLUE = [0, 0, 255];

function chunk(type: string, data: Buffer) {
	const body = Buffer.concat([Buffer.from(type), data]);
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length);
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(body));
	return Buffer.concat([length, body, crc]);
}

/** A plain picture: red for an original, blue for a resized copy. */
function png(width: number, height: number, color: number[], ...extra: Buffer[]) {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header.set([8, 2], 8);
	const row = Buffer.from([0, ...Array(width).fill(color).flat()]);
	return Buffer.concat([
		Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
		chunk("IHDR", header),
		...extra,
		chunk("IDAT", deflateSync(Buffer.concat(Array(height).fill(row)))),
		chunk("IEND", Buffer.alloc(0)),
	]);
}
// One frame shown forever: enough to mark a PNG as animated.
const animation = chunk("acTL", Buffer.from([0, 0, 0, 1, 0, 0, 0, 0]));

type CopyAnswer = (route: Route, copy: Buffer) => Promise<void> | void;
const answerCopy: CopyAnswer = (route, body) => route.fulfill({ contentType: "image/png", body });

/** Discord's two hosts: the originals, whole or in part, and their resized copies. */
async function serveDiscord(
	page: Page,
	size: { width: number; height: number },
	{ copy = answerCopy, extra = [] as Buffer[] } = {},
) {
	const requests = { copies: [] as string[], originals: 0, headers: 0 };
	const file = png(size.width, size.height, RED, ...extra);
	await page.route("https://cdn.discordapp.com/**", (route) => {
		const headers = { "access-control-allow-origin": "*" };
		if (route.request().headers().range) {
			requests.headers++;
			return route.fulfill({ status: 206, headers, body: file.subarray(0, 8192) });
		}
		requests.originals++;
		return route.fulfill({ contentType: "image/png", headers, body: file });
	});
	await page.route("https://media.discordapp.net/**", (route) => {
		const { searchParams } = new URL(route.request().url());
		const [width, height] = ["width", "height"].map((side) => Number(searchParams.get(side)));
		requests.copies.push(`${width}x${height}`);
		return copy(route, png(width, height, BLUE));
	});
	return requests;
}

const message = (size: object, patch: object = {}) => ({
	type: "MEDIA",
	guild_id: guildId,
	channel_id: "1",
	message_id: "1",
	author_id: "2",
	author_username: "Streamer",
	author_avatar_url: "",
	timestamp: 1,
	media_url: original,
	media_type: "image",
	text: "Example caption",
	...size,
	...patch,
});

async function connectBot(page: Page) {
	const sockets: WebSocketRoute[] = [];
	await page.routeWebSocket(wsUrl, (ws) => {
		ws.onMessage((raw) => {
			if (JSON.parse(String(raw)).type !== "JOIN") return;
			ws.send(JSON.stringify({ type: "JOIN_ACK", guild_id: guildId, success: true }));
			sockets.push(ws);
		});
	});
	return async (event: object) => {
		await expect.poll(() => sockets.length).toBeGreaterThan(0);
		sockets[sockets.length - 1].send(JSON.stringify(event));
	};
}

const saved = (settings: object = {}) => ({
	...DEFAULT_SETTINGS,
	schemaVersion: CURRENT_SCHEMA_VERSION,
	guildId,
	token: "images-test-token",
	wsUrl,
	clientId: "images-install-id",
	connectionNotificationsEnabled: false,
	duration: 30,
	...settings,
});

/** Like Tauri: the app's policy, with a nonce for the inline styles. Vite's dev client breaks it. */
async function applyAppCsp(page: Page) {
	if (process.env.BROWSER_PRODUCTION !== "1") return;
	const config = join(__dirname, "../../app/src-tauri/tauri.conf.json");
	const csp: string = JSON.parse(readFileSync(config, "utf8")).app.security.csp;
	await page.route("**/overlay.html", async (route) => {
		const response = await route.fetch();
		await route.fulfill({
			response,
			body: (await response.text()).replace(/<style>/g, '<style nonce="1">'),
			headers: {
				...response.headers(),
				"content-security-policy": csp.replace("style-src ", "style-src 'nonce-1' "),
			},
		});
	});
}

async function openDesktop(page: Page, settings: object = {}) {
	const send = await connectBot(page);
	await installDesktopStub(page, saved(settings));
	await page.goto("/overlay.html");
	return send;
}

async function openSource(page: Page, settings: object, referenceSize: number) {
	const send = await connectBot(page);
	const params = new URLSearchParams({
		g: guildId,
		t: "images-test-token",
		w: wsUrl,
		p: Buffer.from(JSON.stringify({ duration: 30, ...settings })).toString("base64url"),
		r: String(referenceSize),
	});
	await page.goto(`/browser-source.html#${params}`);
	return send;
}

const image = (page: Page) => page.locator(".overlay-media img:not([data-preload] *)");

/** Which file is drawn, from the color of its pixels. */
async function drawnColor(page: Page) {
	const box = await image(page).boundingBox();
	if (!box) return null;
	const shot = await page.screenshot({
		clip: { x: box.x + box.width / 2, y: box.y + box.height / 4, width: 1, height: 1 },
	});
	return page.evaluate(async (data) => {
		const pixel = new Image();
		pixel.src = `data:image/png;base64,${data}`;
		await pixel.decode();
		const context = document.createElement("canvas").getContext("2d");
		context?.drawImage(pixel, 0, 0);
		const [red, , blue] = context?.getImageData(0, 0, 1, 1).data ?? [];
		return red === blue ? "nothing" : red > blue ? "original" : "copy";
	}, shot.toString("base64"));
}

/** Boxes of the media, author and caption once every animation is over. */
async function settledBoxes(page: Page) {
	await expect
		.poll(() => image(page).evaluate((element: HTMLImageElement) => element.complete))
		.toBe(true);
	await expect(page.locator(".overlay-stack")).toBeVisible();
	return page.evaluate(async () => {
		await document.fonts.ready;
		await new Promise((resolve) => requestAnimationFrame(resolve));
		for (const animation of document.getAnimations()) {
			if (animation.effect?.getComputedTiming().endTime === Infinity) animation.cancel();
			else animation.finish();
		}
		return [...document.querySelectorAll(".overlay-stack, .overlay-stack *")].map((element) => {
			const { x, y, width, height } = element.getBoundingClientRect();
			return [x, y, width, height];
		});
	});
}

/** Browsers round lengths to 1/64 px, which the ratio of a wide image multiplies. */
const ROUNDING_PX = 0.15;
function largestGap(before: number[][], after: number[][]) {
	expect(after.length).toBe(before.length);
	return Math.max(
		...before.flatMap((box, i) => box.map((side, j) => Math.abs(side - after[i][j]))),
	);
}

const shapes = [
	{ width: 2559, height: 1439 },
	{ width: 1439, height: 2559 },
	{ width: 1500, height: 1500 },
	{ width: 3000, height: 401 },
	// Larger than its copy, yet smaller than its box when the player scales natural sizes down.
	{ width: 1000, height: 700 },
];
const looks = [
	{},
	{ mediaSize: 30, position: "top-left" },
	{ mediaSize: 95, textPosition: "below", overlayLayout: { media: { scale: 50 } } },
	{
		mediaSize: 40,
		bgEnabled: true,
		bgPadding: 12,
		authorStyle: "badge",
		position: "right",
		overlayLayout: { media: { scale: 200 } },
	},
];
// Streams are compared at 4/3 and 2/3 of the size of the desktop they reproduce.
for (const { surface, deviceScaleFactor, reference } of [
	{ surface: "desktop overlay", deviceScaleFactor: 2 },
	{ surface: "larger stream", deviceScaleFactor: 1, reference: 540 },
	{ surface: "smaller stream", deviceScaleFactor: 1, reference: 1080 },
]) {
	test(`a resized copy takes the box of the original (${surface}, ×${deviceScaleFactor})`, async ({
		browser,
	}) => {
		test.setTimeout(90_000);
		const context = await browser.newContext({
			viewport: { width: 1280, height: 720 },
			deviceScaleFactor,
			reducedMotion: "reduce",
		});
		try {
			let resized = 0;
			for (const look of looks) {
				const page = await context.newPage();
				const send =
					reference === undefined
						? await openDesktop(page, look)
						: await openSource(page, look, reference);
				for (const size of shapes) {
					await page.unrouteAll();
					const requests = await serveDiscord(page, size);
					const boxes: number[][][] = [];
					for (const dimensions of [{}, size]) {
						await send(message(dimensions));
						await expect(image(page)).toHaveCount(1);
						boxes.push(await settledBoxes(page));
						await send({ type: "SKIP_CURRENT", guild_id: guildId, timestamp: 1 });
						await expect(image(page)).toHaveCount(0);
					}
					resized += requests.copies.length;
					expect(
						largestGap(boxes[0], boxes[1]),
						`${JSON.stringify(look)} ${size.width}×${size.height}`,
					).toBeLessThan(ROUNDING_PX);
					for (const copy of requests.copies) {
						expect(Number(copy.split("x")[0])).toBeLessThan(size.width);
					}
				}
				await page.close();
			}
			expect(resized).toBeGreaterThan(10);
		} finally {
			await context.close();
		}
	});
}

const large = { width: 2400, height: 1350 };

test("a heavy image is drawn from its copy alone", async ({ page }) => {
	const requests = await serveDiscord(page, large);
	await applyAppCsp(page);
	const send = await openDesktop(page);
	await send(message(large));
	await expect.poll(() => drawnColor(page)).toBe("copy");
	await expect.poll(() => requests.headers).toBeGreaterThan(0);
	await page.waitForTimeout(3_500);
	expect(await drawnColor(page)).toBe("copy");
	expect(requests).toMatchObject({ copies: ["480x270"], originals: 0 });
});

const refusals: Record<string, CopyAnswer> = {
	...Object.fromEntries(
		[400, 404, 415, 429, 500].map((status) => [
			status,
			(route: Route) => route.fulfill({ status }),
		]),
	),
	"a cut connection": (route) => route.abort("connectionreset"),
};
for (const [reason, copy] of Object.entries(refusals)) {
	test(`the original replaces a copy refused with ${reason}`, async ({ page }) => {
		const requests = await serveDiscord(page, large, { copy });
		const send = await openDesktop(page);
		await send(message(large));
		await expect.poll(() => drawnColor(page), { timeout: 2_000 }).toBe("original");
		expect(requests.originals).toBe(1);
	});
}

test("a media whose copy and original are both refused leaves after one try of each", async ({
	page,
}) => {
	const requests = await serveDiscord(page, large, {
		copy: (route) => route.fulfill({ status: 404 }),
	});
	await page.route("https://cdn.discordapp.com/**", (route) => {
		if (route.request().headers().range) return route.fallback();
		requests.originals++;
		return route.fulfill({ status: 404 });
	});
	const send = await openDesktop(page);
	await send(message(large));
	await expect.poll(() => requests.originals).toBe(1);
	await expect(image(page)).toHaveCount(0);
	expect(requests.copies).toHaveLength(1);
	expect(requests.originals).toBe(1);
});

test("the original replaces a copy that never comes, in the same box", async ({ page }) => {
	const requests = await serveDiscord(page, large, { copy: () => {} });
	const send = await openDesktop(page, { duration: 6 });
	await send(message(large));
	await expect(page.getByText("Example caption")).toBeVisible({ timeout: 1_500 });
	expect(requests.originals).toBe(0);
	await expect.poll(() => drawnColor(page), { timeout: 4_000 }).toBe("original");
	const fallback = await settledBoxes(page);
	await send({ type: "SKIP_CURRENT", guild_id: guildId, timestamp: 1 });
	await expect(image(page)).toHaveCount(0);
	await send(message({}));
	expect(largestGap(await settledBoxes(page), fallback)).toBeLessThan(ROUNDING_PX);
});

for (const [failure, copy] of Object.entries({
	"a refused copy": (route) => route.fulfill({ status: 429 }),
	"a copy that never comes": () => {},
} satisfies Record<string, CopyAnswer>)) {
	test(`after ${failure}, the next images load their originals at once`, async ({ page }) => {
		const requests = await serveDiscord(page, large, { copy });
		const send = await openDesktop(page);
		await send(message(large));
		await expect.poll(() => drawnColor(page), { timeout: 5_000 }).toBe("original");
		const { headers } = requests;
		for (const id of ["2", "3"]) {
			await send(message(large, { message_id: id, media_url: original.replace("meme", id) }));
			await send({ type: "SKIP_CURRENT", guild_id: guildId, timestamp: Number(id) });
			await expect(image(page)).toHaveAttribute("src", new RegExp(`/${id}\\.png`));
			await expect.poll(() => drawnColor(page), { timeout: 1_500 }).toBe("original");
		}
		expect(requests.copies).toHaveLength(1);
		expect(requests.headers).toBe(headers);
	});
}

test("a slow connection is not taken for a failing copy", async ({ page }) => {
	const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
	const requests = await serveDiscord(page, large, {
		copy: async (route, body) => {
			await later(3_400);
			await answerCopy(route, body);
		},
	});
	await page.route("https://cdn.discordapp.com/**", async (route) => {
		await later(2_800);
		await route.fallback();
	});
	const send = await openDesktop(page);
	await send(message(large));
	await expect.poll(() => drawnColor(page), { timeout: 7_000 }).toBe("copy");
	expect(requests.originals).toBe(0);
});

test("an original whose first bytes never come is still drawn", async ({ page }) => {
	await serveDiscord(page, large);
	await page.route("https://cdn.discordapp.com/**", (route) =>
		route.request().headers().range ? undefined : route.fallback(),
	);
	const send = await openDesktop(page);
	await send(message(large));
	await expect.poll(() => drawnColor(page), { timeout: 7_000 }).toBe("original");
});

test("a silent copy gives way to an original drawn as it arrives", async ({ page }) => {
	await serveDiscord(page, large, { copy: () => {} });
	await page.route("https://cdn.discordapp.com/**", (route) =>
		route.request().headers().range ? route.fallback() : undefined,
	);
	const send = await openDesktop(page);
	await send(message(large));
	await expect.poll(() => image(page).getAttribute("src"), { timeout: 7_000 }).toBe(original);
	await expect(page.getByText("Example caption")).toBeVisible();
});

for (const [name, answer] of Object.entries({
	"an animated PNG": { extra: [animation] },
	"a photo turned by EXIF": {
		extra: [
			chunk(
				"eXIf",
				Buffer.from("MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0\x06\0\0\0\0\0\0", "latin1"),
			),
		],
	},
})) {
	test(`${name} is only ever drawn from its original`, async ({ page }) => {
		const requests = await serveDiscord(page, large, {
			...answer,
			copy: async (route, body) => {
				await answerCopy(route, body);
				// The copy is ready long before the player knows what the original is.
				copied();
			},
		});
		let copied = () => {};
		const ready = new Promise<void>((resolve) => {
			copied = resolve;
		});
		await page.route("https://cdn.discordapp.com/**", async (route) => {
			if (route.request().headers().range) {
				await ready;
				await page.waitForTimeout(400);
				await expect(image(page)).toHaveCount(0);
			}
			await route.fallback();
		});
		const send = await openDesktop(page);
		await send(message(large));
		await expect(image(page)).toHaveAttribute("src", original);
		expect(requests.originals).toBe(1);
	});
}

test("a player that grows gets a sharper copy without going blank, one that shrinks keeps it", async ({
	page,
}) => {
	const requests = await serveDiscord(page, large);
	const send = await openDesktop(page, { mediaSize: 40 });
	const resize = (mediaSize: number) =>
		page.evaluate(
			(settings) =>
				(window as unknown as DesktopStubWindow).desktopEmit("settings-changed", settings),
			saved({ mediaSize }),
		);
	await send(message(large));
	await expect.poll(() => drawnColor(page)).toBe("copy");
	const width = () => image(page).evaluate((element) => element.getBoundingClientRect().width);
	await expect.poll(width).toBeCloseTo(320, 0);
	await resize(80);
	// At once, before the sharper copy arrives.
	expect(await width()).toBeCloseTo(640, 0);
	await expect
		.poll(() => image(page).evaluate((el: HTMLImageElement) => el.naturalWidth))
		.toBe(720);
	await page.setViewportSize({ width: 1600, height: 1200 });
	await expect
		.poll(() => image(page).evaluate((el: HTMLImageElement) => el.naturalWidth))
		.toBe(1080);
	expect(await width()).toBeCloseTo(960, 0);
	await resize(30);
	await expect.poll(width).toBeCloseTo(360, 0);
	await page.waitForTimeout(500);
	expect(requests.copies).toEqual(["480x270", "720x405", "1080x608"]);
	expect(requests.originals).toBe(0);
});

for (const { file, copy, drawn, originals } of [
	{ file: "copy", copy: answerCopy, drawn: "copy", originals: 0 },
	{
		file: "original, its copy being refused",
		copy: (route: Route) => route.fulfill({ status: 404 }),
		drawn: "original",
		originals: 1,
	},
]) {
	test(`the next heavy image loads its ${file}, out of sight`, async ({ page }) => {
		const requests = await serveDiscord(page, large, { copy });
		const send = await openDesktop(page);
		await send(message({}, { type: "TEXT", message_id: "0", text: "On screen" }));
		await send(message(large));
		const waiting = page.locator("[data-preload] .overlay-media img");
		await expect
			.poll(() => waiting.getAttribute("src"))
			.toContain(drawn === "copy" ? "=webp" : original);
		await expect
			.poll(() => waiting.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
			.toBe(true);
		await waiting.evaluate((element) => Object.assign(element, { preloaded: true }));
		await expect(page.getByText("On screen").last()).toBeVisible();
		await page.waitForTimeout(300);
		const loaded = { copies: ["480x270"], originals, headers: 1 };
		expect(requests).toEqual(loaded);

		await send({ type: "SKIP_CURRENT", guild_id: guildId, timestamp: 1 });
		await expect(page.getByText("Example caption")).toBeVisible();
		await expect.poll(() => drawnColor(page)).toBe(drawn);
		expect(await image(page).evaluate((element) => "preloaded" in element)).toBe(true);
		expect(requests).toEqual(loaded);
	});
}

for (const { reason, before, extra, answer } of [
	{ reason: "replaces its copy", before: "nothing", extra: [animation], answer: answerCopy },
	{
		reason: "loads because its copy is refused",
		before: "nothing",
		extra: [],
		answer: (route: Route) => route.fulfill({ status: 404 }),
	},
]) {
	test(`the next media waits for an original that ${reason}`, async ({ page }) => {
		const requests = await serveDiscord(page, large, {
			extra,
			copy: async (route, body) => {
				await expect.poll(() => requests.headers).toBe(1);
				await page.waitForTimeout(200);
				await answer(route, body);
			},
		});
		let finish = () => {};
		const slow = new Promise<void>((resolve) => {
			finish = resolve;
		});
		await page.route(original, async (route) => {
			if (!route.request().headers().range) await slow;
			await route.fallback();
		});
		const send = await openDesktop(page);
		await send(message(large));
		await send(message({}, { message_id: "2", media_url: original.replace("meme", "next") }));
		await page.waitForTimeout(1_000);
		expect(await drawnColor(page)).toBe(before);
		await expect(page.locator("[data-preload]")).toHaveCount(0);
		finish();
		await expect(image(page)).toHaveAttribute("src", original);
		await expect(page.locator("[data-preload]")).toHaveCount(1);
	});
}

test("skipping an original that replaces a refused copy stops its download", async ({
	page,
	browserName,
}) => {
	test.skip(browserName === "webkit", "WebKit offers no way to stop an image it has started.");
	await serveDiscord(page, large, { copy: (route) => route.fulfill({ status: 404 }) });
	const stopped: string[] = [];
	page.on("requestfailed", (request) => stopped.push(request.url()));
	let asked = false;
	await page.route(original, async (route) => {
		if (route.request().headers().range) return route.fallback();
		asked = true;
	});
	const send = await openDesktop(page);
	await send(message(large));
	await expect.poll(() => asked).toBe(true);
	await page.waitForTimeout(300);
	await send({ type: "SKIP_CURRENT", guild_id: guildId, timestamp: 1 });
	await expect(image(page)).toHaveCount(0);
	await expect.poll(() => stopped).toContain(original);
});

test("history thumbnails load copies, and originals when Discord refuses", async ({ page }) => {
	const requests = await serveDiscord(page, large);
	await page.addInitScript(
		(item) =>
			localStorage.setItem(
				"test-store:history.json",
				JSON.stringify({ history: [{ ...item, queueId: "1", recordedAt: Date.now() }] }),
			),
		message(large),
	);
	const thumbnail = page.locator(".memo-film-image img");
	const openHistory = async () => {
		await page.goto("/test/browser/settings.html");
		await expect
			.poll(() => thumbnail.evaluate((element: HTMLImageElement) => element.naturalWidth))
			.toBeGreaterThan(0);
	};
	await openHistory();
	await expect(thumbnail).toHaveJSProperty("naturalWidth", 240);
	await expect(page.locator(".memo-projection img")).toHaveJSProperty("naturalWidth", 720);
	expect(requests.originals).toBe(0);

	await page.unrouteAll();
	await serveDiscord(page, large, { copy: (route) => route.fulfill({ status: 404 }) });
	await openHistory();
	await expect(thumbnail).toHaveJSProperty("naturalWidth", large.width);
});
