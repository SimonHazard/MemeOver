import { readFileSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, type Page, test, type WebSocketRoute } from "@playwright/test";
import { CURRENT_SCHEMA_VERSION, DEFAULT_SETTINGS } from "../../app/src/shared/types";
import { type DesktopStubWindow, installDesktopStub } from "./desktop-stub";

// What the overlay downloads, and when, while memes wait in its queue. A real server, since
// Playwright's routes hide how long a download lasts and whether the page gave it up.

const guildId = "123456789012345678";
const wsUrl = "ws://preload.test/ws";
const settings = {
	...DEFAULT_SETTINGS,
	schemaVersion: CURRENT_SCHEMA_VERSION,
	guildId,
	token: "preload-test-token",
	wsUrl,
	duration: 60,
};

const picture = readFileSync("app/src/windows/settings/assets/preview-sample.png");
const clip = readFileSync("app/src/shared/editor-samples/clip.mp4");

/** Five seconds of a quiet tone, as a stereo WAV heavy enough for a player to start on half of it. */
function tone() {
	const samples = 96_000 * 5;
	const file = Buffer.alloc(44 + samples * 4);
	file.write("RIFF", 0);
	file.writeUInt32LE(file.length - 8, 4);
	file.write("WAVEfmt ", 8);
	file.writeUInt32LE(16, 16);
	file.writeUInt16LE(1, 20);
	file.writeUInt16LE(2, 22);
	file.writeUInt32LE(96_000, 24);
	file.writeUInt32LE(96_000 * 4, 28);
	file.writeUInt16LE(4, 32);
	file.writeUInt16LE(16, 34);
	file.write("data", 36);
	file.writeUInt32LE(samples * 4, 40);
	for (let i = 0; i < samples; i++) {
		const level = Math.round(2_000 * Math.sin(i / 36));
		file.writeInt16LE(level, 44 + i * 4);
		file.writeInt16LE(level, 46 + i * 4);
	}
	return file;
}

const files = {
	image: { type: "image/png", body: picture },
	video: { type: "video/mp4", body: clip },
	audio: { type: "audio/wav", body: tone() },
};
type Kind = keyof typeof files;

/**
 * Serves `/<kind>/<name>`. Until `finish`, a name starting with `slow` stops halfway and one starting
 * with `held` gets no data at all. The first download of one starting with `lost` is never answered,
 * and the first of one starting with `cut` stops halfway for good.
 */
async function serveMedia() {
	const requests: string[] = [];
	const abandoned: string[] = [];
	const pending = new Map<string, (() => void)[]>();
	const send = (response: ServerResponse, name: string, body: Buffer) => {
		const held = name.startsWith("held");
		if (!held && !name.startsWith("slow")) return response.end(body);
		const sent = held ? 0 : body.length / 2;
		response.flushHeaders();
		if (sent) response.write(body.subarray(0, sent));
		pending.set(name, [...(pending.get(name) ?? []), () => response.end(body.subarray(sent))]);
	};
	/** Over half a second: Chrome needs a few progress reports to decide that a player has enough. */
	const sendHalf = (response: ServerResponse, half: Buffer, sent = 0) => {
		response.write(half.subarray(sent, sent + half.length / 10));
		if (sent < half.length && !response.destroyed)
			setTimeout(sendHalf, 50, response, half, sent + half.length / 10);
	};
	const server = createServer((request, response) => {
		const [, kind, name] = (request.url ?? "").split("?")[0].split("/");
		// WebKit first asks for two bytes to learn the size of a player's file.
		const range = /bytes=(\d+)-(\d*)/.exec(request.headers.range ?? "");
		const probing = range?.[2] === "1";
		if (!probing) requests.push(name);
		response.on("close", () => {
			if (!response.writableFinished) abandoned.push(name);
		});
		if (name.startsWith("missing")) return response.writeHead(404).end();
		const first = !probing && requests.filter((asked) => asked === name).length === 1;
		if (first && name.startsWith("lost")) return;
		const { type, body } = files[kind as Kind];
		const start = Number(range?.[1] ?? 0);
		const end = range?.[2] ? Number(range[2]) : body.length - 1;
		response.writeHead(range ? 206 : 200, {
			"Content-Type": type,
			"Content-Length": end - start + 1,
			"Accept-Ranges": "bytes",
			"Cache-Control": "public, max-age=31536000",
			...(range ? { "Content-Range": `bytes ${start}-${end}/${body.length}` } : {}),
		});
		if (probing) response.end(body.subarray(start, end + 1));
		else if (first && name.startsWith("cut"))
			sendHalf(response, body.subarray(start, body.length / 2));
		else send(response, name, body.subarray(start, end + 1));
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as AddressInfo;
	return {
		requests,
		abandoned,
		url: (kind: Kind, name: string) => `http://127.0.0.1:${port}/${kind}/${name}`,
		finish: (name: string) => {
			for (const end of pending.get(name) ?? []) end();
		},
		close: () => {
			server.closeAllConnections();
			server.close();
		},
	};
}

let server: Awaited<ReturnType<typeof serveMedia>>;
test.beforeEach(async () => {
	server = await serveMedia();
});
test.afterEach(() => server.close());

async function openOverlay(page: Page) {
	const joined = new Promise<WebSocketRoute>((resolve) => {
		void page.routeWebSocket(wsUrl, (ws) => {
			ws.onMessage((raw) => {
				if (JSON.parse(String(raw)).type !== "JOIN") return;
				ws.send(JSON.stringify({ type: "JOIN_ACK", guild_id: guildId, success: true }));
				resolve(ws);
			});
		});
	});
	await installDesktopStub(page, settings);
	await page.goto("/overlay.html");
	const socket = await joined;
	return (kind: Kind, name: string, author = name) =>
		socket.send(
			JSON.stringify({
				type: "MEDIA",
				guild_id: guildId,
				channel_id: "1",
				message_id: name,
				author_id: author,
				author_username: `From ${name}`,
				author_avatar_url: "",
				media_url: server.url(kind, name),
				media_type: kind,
				timestamp: 1,
			}),
		);
}

const emit = (page: Page, event: string, payload?: unknown) =>
	page.evaluate(
		([name, data]) => (window as unknown as DesktopStubWindow).desktopEmit(String(name), data),
		[event, payload],
	);

const mediaNamed = (page: Page, name: string) =>
	page.locator(`:is(img, video, audio):is([src$="/${name}"], [src$="/${name}?"])`);

const isLoaded = (page: Page, name: string) =>
	mediaNamed(page, name).evaluate((element) =>
		element instanceof HTMLMediaElement
			? element.readyState === element.HAVE_ENOUGH_DATA
			: (element as HTMLImageElement).complete,
	);

const currentTime = (page: Page, name: string) =>
	mediaNamed(page, name).evaluate((element: HTMLMediaElement) => element.currentTime);

for (const kind of ["image", "video", "audio"] as const) {
	test(`the next ${kind} loads behind the current media and appears from the same element`, async ({
		page,
	}) => {
		const send = await openOverlay(page);
		// Without a gesture, a player could not start with its sound on. Muted from the start: a
		// waiting player loads again when its sound is switched.
		await emit(page, "settings-changed", { ...settings, desktopOverlayMuted: true });
		send("image", "slow-first");
		send(kind, "second");
		send("image", "third");
		await expect(mediaNamed(page, "slow-first")).toBeVisible();
		await page.waitForTimeout(300);
		expect(server.requests).toEqual(["slow-first"]);

		server.finish("slow-first");
		const second = mediaNamed(page, "second");
		await expect(second).toHaveCount(1);
		await expect.poll(() => isLoaded(page, "second")).toBe(true);
		// It holds enough for its turn: Chrome downloads no more of a long video.
		if (kind !== "image") await expect(second).toHaveJSProperty("preload", "metadata");
		// The overlay starts by itself any slow player that has this attribute.
		await expect(second).not.toHaveAttribute("autoplay");
		await expect(page.getByText("From second")).toBeHidden();
		await expect(page.getByText("From slow-first")).toBeVisible();

		// Resuming plays the media on screen, not the one behind it.
		await emit(page, "toggle-local-pause");
		await emit(page, "toggle-local-pause");
		await page.waitForTimeout(300);
		const position = () =>
			second.evaluate((element) =>
				element instanceof HTMLMediaElement ? [element.paused, element.currentTime] : [true, 0],
			);
		expect(await position()).toEqual([true, 0]);
		const downloads = server.requests.filter((name) => name === "second").length;
		expect(server.requests).not.toContain("third");
		await second.evaluate((element) => Object.assign(element, { preloaded: true }));

		await emit(page, "skip-current");
		await expect(page.getByText("From second")).toBeVisible();
		await expect(page.getByText("From slow-first")).toHaveCount(0);
		expect(
			await second.evaluate((element) => (element as unknown as { preloaded?: true }).preloaded),
		).toBe(true);
		if (kind !== "image") {
			await expect.poll(async () => (await position())[0]).toBe(false);
			await expect.poll(async () => Number((await position())[1])).toBeGreaterThan(0);
		}
		// The turn of the third one, and no second download of the one on screen.
		await expect.poll(() => server.requests).toContain("third");
		expect(server.requests.filter((name) => name === "second")).toHaveLength(downloads);
	});
}

test("quick skips load and show only the media they leave", async ({ page }) => {
	const send = await openOverlay(page);
	for (const name of ["first", "skipped-loading", "skipped", "shown", "last"]) send("image", name);
	await expect.poll(() => isLoaded(page, "skipped-loading")).toBe(true);
	await page.evaluate(() => {
		for (let press = 0; press < 3; press++)
			(window as unknown as DesktopStubWindow).desktopEmit("skip-current");
	});
	const shown = mediaNamed(page, "shown");
	await expect(shown).toBeVisible();
	await expect.poll(() => isLoaded(page, "last")).toBe(true);
	expect(server.requests).toEqual(["first", "skipped-loading", "shown", "last"]);
});

for (const kind of ["video", "audio"] as const) {
	test(`the next ${kind} plays when a pause came while it was loading`, async ({ page }) => {
		const send = await openOverlay(page);
		send("image", "first");
		send(kind, "held");
		await expect.poll(() => server.requests).toContain("held");
		// Reaches the waiting player too: without a gesture, it could not start with its sound on.
		await emit(page, "settings-changed", { ...settings, desktopOverlayMuted: true });
		await emit(page, "toggle-local-pause");
		await page.waitForTimeout(200);
		await emit(page, "toggle-local-pause");
		await emit(page, "skip-current");
		await expect(mediaNamed(page, "first")).toHaveCount(0);
		await expect(page.locator("[data-preload]")).toHaveCount(0);
		const player = mediaNamed(page, "held");
		expect(await player.evaluate((element: HTMLMediaElement) => element.readyState)).toBe(0);

		server.finish("held");
		await expect.poll(() => currentTime(page, "held")).toBeGreaterThan(0);
	});
}

for (const [name, problem, kinds] of [
	["lost", "got no answer", ["image", "video"]],
	["cut", "stopped halfway", ["image", "audio"]],
] as const) {
	for (const kind of kinds) {
		test(`the next ${kind} loads again on its turn when its early download ${problem}`, async ({
			page,
		}) => {
			const send = await openOverlay(page);
			// Its download has been silent long enough when its turn comes.
			await emit(page, "settings-changed", { ...settings, duration: 3, desktopOverlayMuted: true });
			send("image", "first");
			send(kind, name);
			// WebKit on Mac asks for the missing part of a player's file by itself, whenever it likes.
			await expect.poll(() => server.requests).toContain(name);
			await expect(page.getByText("From first")).toHaveCount(1);
			await expect(page.getByText("From first")).toHaveCount(0);
			await expect.poll(() => isLoaded(page, name)).toBe(true);
			await expect(page.getByText(`From ${name}`)).toBeVisible();
			if (kind !== "image") await expect.poll(() => currentTime(page, name)).toBeGreaterThan(0);
			if (kind !== "audio") return expect(server.requests).toEqual(["first", name, name]);
			// Enough for its three seconds.
			const bufferedTo = (player: HTMLMediaElement) =>
				player.buffered.length && player.buffered.end(player.buffered.length - 1);
			await expect.poll(() => mediaNamed(page, name).evaluate(bufferedTo)).toBeGreaterThan(3);
		});
	}
}

test("the next video has nothing left to download on its turn after its sound is switched", async ({
	page,
}) => {
	const send = await openOverlay(page);
	send("image", "first");
	send("video", "second");
	await expect(mediaNamed(page, "second")).toHaveCount(1);
	await expect.poll(() => isLoaded(page, "second")).toBe(true);
	await emit(page, "settings-changed", { ...settings, desktopOverlayMuted: true });
	await expect(mediaNamed(page, "second")).toHaveJSProperty("muted", true);
	await expect.poll(() => isLoaded(page, "second")).toBe(true);
	const downloads = server.requests.length;
	await emit(page, "skip-current");
	await expect.poll(() => currentTime(page, "second")).toBeGreaterThan(0.5);
	expect(server.requests).toHaveLength(downloads);
});

test("a media that leaves the screen or the queue stops downloading", async ({
	page,
	browserName,
}) => {
	const send = await openOverlay(page);
	// WebKit offers no way to stop an image it has started.
	const kinds: Kind[] = browserName === "webkit" ? ["video"] : ["image", "video"];
	for (const kind of kinds) {
		const name = `slow-${kind}`;
		send(kind, name);
		await expect.poll(() => server.requests).toContain(name);
		await emit(page, "skip-current");
		await expect(mediaNamed(page, name)).toHaveCount(0);
		await expect.poll(() => server.abandoned).toContain(name);
	}

	send("image", "shown");
	send("video", "slow-muted", "muted-author");
	send("video", "slow-cleared");
	await expect.poll(() => server.requests).toContain("slow-muted");
	await emit(page, "settings-changed", {
		...settings,
		mutedAuthors: [{ id: "muted-author", username: "Muted", mutedAt: 1 }],
	});
	await expect.poll(() => server.abandoned).toContain("slow-muted");
	await expect.poll(() => server.requests).toContain("slow-cleared");
	await emit(page, "clear-queue");
	await expect.poll(() => server.abandoned).toContain("slow-cleared");
	await expect(mediaNamed(page, "shown")).toBeVisible();
	await expect(page.locator("[data-preload]")).toHaveCount(0);
});

test("a preload that fails waits for its turn, then is skipped like any broken media", async ({
	page,
}) => {
	const send = await openOverlay(page);
	send("image", "first");
	send("image", "missing");
	send("image", "last");
	await expect.poll(() => server.requests).toContain("missing");
	await expect(mediaNamed(page, "missing")).toHaveCount(0);
	await expect(mediaNamed(page, "first")).toBeVisible();
	expect(server.requests).toEqual(["first", "missing"]);
	await emit(page, "skip-current");
	await expect(mediaNamed(page, "last")).toBeVisible();
	expect(server.requests).toEqual(["first", "missing", "missing", "last"]);
});
