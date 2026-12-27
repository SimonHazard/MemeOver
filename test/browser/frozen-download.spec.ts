import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { CURRENT_SCHEMA_VERSION, DEFAULT_SETTINGS } from "../../app/src/shared/types";
import { FROZEN_DOWNLOAD_MS } from "../../app/src/windows/overlay/hooks/media-display-decisions";
import { type DesktopStubWindow, installDesktopStub } from "./desktop-stub";

// "Sync with media duration" with a download that stops halfway. A real server, since a routed
// response arrives whole, and the page's clock, so nobody waits for the real delay.

const guildId = "123456789012345678";
const token = "frozen-test-token";
const wsUrl = "ws://frozen.test/ws";
const clientId = "desktop-install-id";

/**
 * Six silent seconds, as a 48 kHz stereo WAV: browsers do not start half of a lighter or shorter
 * file. A `<video>` plays it as well.
 */
const body = Buffer.alloc(44 + 48_000 * 4 * 6);
body.write("RIFF", 0);
body.writeUInt32LE(body.length - 8, 4);
body.write("WAVEfmt ", 8);
body.writeUInt32LE(16, 16);
body.writeUInt16LE(1, 20);
body.writeUInt16LE(2, 22);
body.writeUInt32LE(48_000, 24);
body.writeUInt32LE(48_000 * 4, 28);
body.writeUInt16LE(4, 32);
body.writeUInt16LE(16, 34);
body.write("data", 36);
body.writeUInt32LE(body.length - 44, 40);

/** Sends half of the file, then only what the test asks for. */
async function serveHalf() {
	const open = new Set<{ response: ServerResponse; at: number; end: number }>();
	let limit = body.length / 2;
	const send = () => {
		for (const download of open) {
			const to = Math.min(download.end, limit);
			if (to > download.at) download.response.write(body.subarray(download.at, to));
			download.at = Math.max(download.at, to);
			if (download.at === download.end) {
				download.response.end();
				open.delete(download);
			}
		}
	};
	const server = createServer((request, response) => {
		const range = /bytes=(\d+)-(\d*)/.exec(request.headers.range ?? "");
		const start = Number(range?.[1] ?? 0);
		const end = range?.[2] ? Number(range[2]) + 1 : body.length;
		response.writeHead(range ? 206 : 200, {
			"Content-Type": "audio/wav",
			"Content-Length": end - start,
			"Accept-Ranges": "bytes",
			...(range ? { "Content-Range": `bytes ${start}-${end - 1}/${body.length}` } : {}),
		});
		// macOS WebKit reads the end of a WAV before it accepts to play it.
		if (start > limit) return response.end(body.subarray(start, end));
		response.flushHeaders();
		open.add({ response, at: start, end });
		send();
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return {
		url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/media`,
		sendUpTo: (share: number) => {
			limit = Math.floor(body.length * share);
			send();
		},
		close: () => {
			server.closeAllConnections();
			server.close();
		},
	};
}

let server: Awaited<ReturnType<typeof serveHalf>>;
test.afterEach(() => server.close());

/** Plays a media whose download stops halfway, until it has nothing left to play. */
async function openFrozen(
	page: Page,
	{ kind = "video", surface = "desktop", syncMediaDuration = true } = {},
) {
	server = await serveHalf();
	await page.clock.install();
	const author = {
		guild_id: guildId,
		channel_id: "1",
		author_id: "2",
		author_username: "Streamer",
		author_avatar_url: "",
		timestamp: 1,
	};
	await page.routeWebSocket(wsUrl, (ws) => {
		ws.onMessage((raw) => {
			if (JSON.parse(String(raw)).type !== "JOIN") return;
			const media = { type: "MEDIA", message_id: "1", media_url: server.url, media_type: kind };
			ws.send(JSON.stringify({ type: "JOIN_ACK", guild_id: guildId, success: true }));
			ws.send(JSON.stringify({ ...author, ...media }));
			ws.send(JSON.stringify({ ...author, type: "TEXT", message_id: "2", text: "Next meme" }));
		});
	});
	const display = { syncMediaDuration, duration: 30 };
	if (surface === "desktop") {
		const connection = { guildId, token, wsUrl, clientId, schemaVersion: CURRENT_SCHEMA_VERSION };
		await installDesktopStub(page, { ...DEFAULT_SETTINGS, ...connection, ...display });
		await page.goto("/overlay.html");
	} else {
		const profile = Buffer.from(JSON.stringify(display)).toString("base64url");
		const link = new URLSearchParams({ g: guildId, t: token, w: wsUrl, c: clientId, p: profile });
		await page.goto(`/browser-source.html#${link}`);
	}
	const player = page.locator("video, audio");
	await expect(player).toHaveCount(1);
	// Chrome's default policy waits for a gesture before playing sound, and this counts as one.
	await player.evaluate((media: HTMLMediaElement) => void media.play().catch(() => {}));
	// Out of data, and still for a second. macOS WebKit waits for the rest without playing the start.
	let position = -1;
	const ranDry = async () => {
		const [currentTime, readyState] = await player.evaluate((media: HTMLMediaElement) => [
			media.currentTime,
			media.readyState,
		]);
		const still = currentTime === position;
		position = currentTime;
		return still && readyState < 4;
	};
	await expect.poll(ranDry, { timeout: 15_000, intervals: [1_000] }).toBe(true);
	return { player, next: page.getByText("Next meme").locator("visible=true") };
}

async function wait(page: Page, seconds: number) {
	if (page.url().includes("/overlay.html")) return page.clock.runFor(seconds * 1_000);
	// The browser source stops playing once its checks have gone unanswered for three seconds.
	for (let second = 0; second < seconds; second++) {
		await page.clock.runFor(1_000);
		await page.evaluate(() => fetch(location.pathname, { method: "HEAD" }));
	}
}

/** Linux WebKit can report the last bytes late, which starts the count again: allow it twice. */
async function expectGivenUp(page: Page, next: Locator) {
	for (let waited = 0; waited < 2 * FROZEN_DOWNLOAD_MS; waited += 5_000) {
		await wait(page, 5);
		if (await next.isVisible()) break;
	}
	await expect(next).toBeVisible();
}

for (const surface of ["desktop", "browser source"])
	for (const kind of ["video", "audio"])
		test(`a synced ${kind} whose download froze leaves its place to the next meme (${surface})`, async ({
			page,
		}) => {
			const { player, next } = await openFrozen(page, { kind, surface });
			await wait(page, 20);
			await expect(player).toHaveCount(1);
			await expectGivenUp(page, next);
			await expect(player).toHaveCount(0);
		});

test("a synced video that still receives data, even slowly, plays to its end", async ({ page }) => {
	const { player, next } = await openFrozen(page);
	for (const share of [0.55, 0.6]) {
		await wait(page, 15);
		const received = player.evaluate(
			(media) => new Promise((resolve) => media.addEventListener("progress", resolve)),
		);
		server.sendUpTo(share);
		await received;
	}
	await wait(page, 15);
	await expect(player).toHaveCount(1);
	const ended = player.evaluate(
		(media) => new Promise((resolve) => media.addEventListener("ended", () => resolve(true))),
	);
	server.sendUpTo(1);
	expect(await ended).toBe(true);
	await expect(next).toBeVisible();
});

test("a local pause does not count as a frozen download", async ({ page }) => {
	const { player } = await openFrozen(page);
	const togglePause = () =>
		page.evaluate(() => (window as unknown as DesktopStubWindow).desktopEmit("toggle-local-pause"));
	await wait(page, 20);
	await togglePause();
	await wait(page, 60);
	await togglePause();
	await wait(page, 20);
	await expect(player).toHaveCount(1);
});

test("the time a computer sleeps does not count as a frozen download", async ({ page }) => {
	const { player, next } = await openFrozen(page);
	await wait(page, 20);
	// Timers that came due during the sleep fire once.
	await page.clock.fastForward(5 * 60_000);
	await expect(player).toHaveCount(1);
	await expectGivenUp(page, next);
});

test("without the setting, a frozen video keeps its display time", async ({ page }) => {
	const { player, next } = await openFrozen(page, { syncMediaDuration: false });
	await wait(page, 20);
	await expect(player).toHaveCount(1);
	await wait(page, 12);
	await expect(next).toBeVisible();
});
