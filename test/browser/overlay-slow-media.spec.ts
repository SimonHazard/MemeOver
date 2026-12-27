import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, type Page, test, type WebSocketRoute } from "@playwright/test";
import { CURRENT_SCHEMA_VERSION, DEFAULT_SETTINGS } from "../../app/src/shared/types";
import { type DesktopStubWindow, installDesktopStub } from "./desktop-stub";

// A connection too slow for a media, reduced to what the browser sees of it: the first half is there
// and the rest never comes. The speed of the machine then changes nothing.

test.skip(
	({ browserName }) => browserName === "webkit",
	"Apple's player decides by itself when it has enough, even after `play()`",
);

const guildId = "123456789012345678";
const wsUrl = "ws://slow.test/ws";
const settings = {
	...DEFAULT_SETTINGS,
	schemaVersion: CURRENT_SCHEMA_VERSION,
	guildId,
	token: "slow-test-token",
	wsUrl,
	duration: 2,
};
/** Time after which the display time runs without the media. */
const SAFETY_MS = 2_000;

/** Lasts 2.5 seconds. */
const clip = readFileSync("app/src/shared/editor-samples/clip.mp4");

const server = createServer((_, response) => {
	// No length: the browser could take the burst for a fast connection and expect the rest in time.
	response.writeHead(200, { "Content-Type": "video/mp4" });
	response.write(clip.subarray(0, clip.length / 2));
});
test.beforeAll(() => new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve)));
test.afterAll(() => {
	server.closeAllConnections();
	server.close();
});

async function openOverlay(page: Page, patch: object = {}) {
	await page.clock.install();
	const joined = new Promise<WebSocketRoute>((resolve) => {
		void page.routeWebSocket(wsUrl, (ws) => {
			ws.onMessage((raw) => {
				if (JSON.parse(String(raw)).type !== "JOIN") return;
				ws.send(JSON.stringify({ type: "JOIN_ACK", guild_id: guildId, success: true }));
				resolve(ws);
			});
		});
	});
	await installDesktopStub(page, { ...settings, ...patch });
	await page.goto("/overlay.html");
	const socket = await joined;
	const { port } = server.address() as AddressInfo;
	/** Sends a media and waits until its player could move but holds back. */
	return async (file: string, type = "video") => {
		socket.send(
			JSON.stringify({
				type: "MEDIA",
				guild_id: guildId,
				channel_id: "1",
				message_id: file,
				author_id: "2",
				author_username: "Streamer",
				author_avatar_url: "",
				media_url: `http://127.0.0.1:${port}/${file}`,
				media_type: type,
				timestamp: 1,
			}),
		);
		const player = page.locator(`[src$="/${file}"]`);
		await expect(player).toHaveJSProperty("readyState", 3);
		await expect(player).toHaveJSProperty("paused", true);
		return player;
	};
}

const position = (page: Page) =>
	page.locator("video, audio").evaluate((player: HTMLMediaElement) => player.currentTime);

const togglePause = (page: Page) =>
	page.evaluate(() =>
		(window as unknown as DesktopStubWindow).desktopEmit("toggle-local-pause", undefined),
	);

for (const type of ["video", "gif", "audio"]) {
	test(`a slow ${type} plays while its display time runs`, async ({ page }) => {
		const send = await openOverlay(page);
		const player = await send("first.mp4", type);
		await page.clock.fastForward(SAFETY_MS);
		await expect.poll(() => position(page)).toBeGreaterThan(0.1);
		// Its start leaves the display time as it was.
		await page.clock.fastForward(settings.duration * 1_000);
		await expect(player).toHaveCount(0);

		const next = await send("next.mp4", type);
		await page.clock.fastForward(SAFETY_MS);
		await expect.poll(() => position(page)).toBeGreaterThan(0.1);
		await expect(next).toHaveCount(1);
	});
}

test("a slow video that can still be seen whole waits for a smooth start", async ({ page }) => {
	const send = await openOverlay(page, { duration: 30 });
	const player = await send("clip.mp4");
	await page.clock.fastForward(SAFETY_MS);
	await page.clock.fastForward(20_000);
	await expect(player).toHaveJSProperty("paused", true);
	await page.clock.fastForward(8_000);
	await expect.poll(() => position(page)).toBeGreaterThan(0.1);
});

test("a slow video synced with its own duration waits for a smooth start", async ({ page }) => {
	const send = await openOverlay(page, { syncMediaDuration: true });
	const player = await send("clip.mp4");
	await page.clock.fastForward(SAFETY_MS);
	await page.clock.fastForward(1_000);
	await expect(player).toHaveJSProperty("paused", true);
	await page.clock.fastForward(1_000);
	await expect(player).toHaveCount(0);
});

test("a slow video stays paused with the overlay", async ({ page }) => {
	const send = await openOverlay(page);
	const player = await send("clip.mp4");
	await togglePause(page);
	await page.clock.fastForward(60_000);
	await expect(player).toHaveJSProperty("paused", true);
	expect(await position(page)).toBe(0);
	await togglePause(page);
	await expect.poll(() => position(page)).toBeGreaterThan(0.1);
	await togglePause(page);
	await page.clock.fastForward(60_000);
	await expect(player).toHaveJSProperty("paused", true);
});

test("a slow video that the browser refuses to start leaves on time", async ({ page }) => {
	const errors: Error[] = [];
	page.on("pageerror", (error) => errors.push(error));
	await page.addInitScript(() => {
		HTMLMediaElement.prototype.play = () =>
			Promise.reject(new DOMException("No gesture", "NotAllowedError"));
	});
	const send = await openOverlay(page);
	const player = await send("clip.mp4");
	await page.clock.fastForward(SAFETY_MS);
	await page.clock.fastForward(1_000);
	await expect(player).toHaveJSProperty("paused", true);
	await page.clock.fastForward(1_000);
	await expect(player).toHaveCount(0);
	expect(errors).toEqual([]);
});
