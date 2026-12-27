import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, type Page, test, type WebSocketRoute } from "@playwright/test";
import { CLASSIC_LOOK, SURPRISE_LOOK } from "../../app/src/shared/built-in-profiles";
import { CURRENT_SCHEMA_VERSION, DEFAULT_SETTINGS } from "../../app/src/shared/types";
import { type DesktopStubWindow, installDesktopStub } from "./desktop-stub";
import { checkVideoStyleChange, lookOf, timedVideo } from "./video-style";

// The desktop side of the browser source feature, on the real overlay.html: what the stream's
// sound controls and failure notice do on the streamer's own screen.

const guildId = "123456789012345678";
const wsUrl = "ws://desktop.test/ws";
const videoUrl = "https://media.desktop.test/meme.mp4";

const media = {
	type: "MEDIA",
	guild_id: guildId,
	channel_id: "1",
	message_id: "1",
	author_id: "2",
	author_username: "Streamer",
	author_avatar_url: "",
	media_url: videoUrl,
	media_type: "video",
	timestamp: 1,
};

const savedSettings = (patch: object = {}) => ({
	...DEFAULT_SETTINGS,
	schemaVersion: CURRENT_SCHEMA_VERSION,
	guildId,
	token: "desktop-test-token",
	wsUrl,
	clientId: "desktop-install-id",
	duration: 30,
	...patch,
});

async function openOverlay(page: Page, patch: object = {}, message: unknown = media) {
	const sockets: WebSocketRoute[] = [];
	await page.route(`${videoUrl}*`, () => {});
	await page.routeWebSocket(wsUrl, (ws) => {
		ws.onMessage((raw) => {
			if (JSON.parse(String(raw)).type !== "JOIN") return;
			sockets.push(ws);
			ws.send(JSON.stringify({ type: "JOIN_ACK", guild_id: guildId, success: true }));
			if (message) ws.send(JSON.stringify(message));
		});
	});
	await installDesktopStub(page, savedSettings(patch));
	await page.goto("/overlay.html");
	return sockets;
}

const emit = (page: Page, event: string, payload?: unknown) =>
	page.evaluate(
		([name, data]) => (window as unknown as DesktopStubWindow).desktopEmit(String(name), data),
		[event, payload],
	);

test("the settings play both Memo samples on the desktop without storing history", async ({
	page,
	context,
}) => {
	await context.addInitScript(() => localStorage.setItem("lang", "fr"));
	const overlay = await context.newPage();
	const overlayWidth = 960;
	await overlay.setViewportSize({ width: overlayWidth, height: 800 });
	const saved = {
		...DEFAULT_SETTINGS,
		position: "top-right",
		mediaOpacity: 64,
		mediaSize: 35,
		duration: 2,
	};
	await installDesktopStub(overlay, saved);
	await overlay.goto("/overlay.html");
	await expect
		.poll(() =>
			overlay.evaluate(() =>
				(window as unknown as DesktopStubWindow).desktopInvoked.some(
					({ command }) => command === "plugin:window|show",
				),
			),
		)
		.toBe(true);

	await page.setViewportSize({ width: 390, height: 700 });
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	const trigger = page.getByRole("button", { name: /^Overlay : / });
	const samples = page.getByRole("dialog", { name: "Contrôles de l'overlay" });
	await expect(trigger).toBeVisible();
	const picked: string[] = [];
	await page.exposeFunction("playDesktopSample", async (sample: string) => {
		picked.push(sample);
		await emit(overlay, "play-overlay-sample", sample);
	});
	// Bridge the two pages' Tauri event stubs so we exercise both real entrypoints.
	await page.evaluate(() => {
		const bridge = window as unknown as {
			__TAURI_INTERNALS__: {
				invoke: (command: string, args: Record<string, unknown>, options: unknown) => unknown;
			};
			playDesktopSample: (sample: unknown) => Promise<void>;
		};
		const ipc = bridge.__TAURI_INTERNALS__;
		const invoke = ipc.invoke;
		ipc.invoke = async (command, args, options) => {
			if (command === "plugin:event|emit" && args.event === "play-overlay-sample") {
				await bridge.playDesktopSample(args.payload);
			}
			return invoke(command, args, options);
		};
	});

	const displayed = new Set<string | null>();
	const image = overlay.locator('img[draggable="false"]');
	const memoUsername = overlay.getByText("Memo", { exact: true });
	for (const [label, showUsername] of [
		["Memo fantôme", false],
		["Memo au casque", true],
	] as const) {
		await trigger.click();
		const button = samples.getByRole("button", { name: label });
		await button.click({ trial: true });
		await button.press("Enter");
		await expect(samples).toBeHidden();
		await expect(image).toBeVisible();
		if (showUsername) {
			await expect(memoUsername).toBeVisible();
		} else {
			await expect(memoUsername).toHaveCount(0);
		}
		await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(640);
		displayed.add(await image.getAttribute("src"));
		await expect(overlay.locator(".overlay-stage")).toHaveCSS("opacity", "0.64");
		const bounds = await image.boundingBox();
		expect(bounds).not.toBeNull();
		// 35 % of the 800px side, on the media's largest dimension. The entrance scales the bounds.
		expect(await image.evaluate((img: HTMLElement) => img.offsetWidth)).toBe(280);
		expect((bounds?.x ?? 0) + (bounds?.width ?? 0) / 2).toBeGreaterThan(overlayWidth / 2);
		expect(bounds?.y).toBeLessThan(180);
		await expect(image).toHaveCount(0, { timeout: 4_000 });
	}
	expect(picked).toEqual(["ghost", "headphones"]);
	expect(displayed.size).toBe(2);
	expect(
		await overlay.evaluate(() =>
			(window as unknown as DesktopStubWindow).desktopInvoked.some(
				({ command, args }) => command === "plugin:store|set" && args.key === "history",
			),
		),
	).toBe(false);
});

const textMessage = (text: string) => ({
	type: "TEXT",
	guild_id: guildId,
	channel_id: "1",
	message_id: text,
	author_id: "2",
	author_username: "Streamer",
	author_avatar_url: "",
	text,
	timestamp: 1,
});
const reactionMessage = {
	type: "REACTION",
	guild_id: guildId,
	channel_id: "1",
	message_id: "1",
	user_id: "2",
	emoji: "🔥",
	timestamp: 1,
};

test("an unparsable bot URL does not blank the overlay", async ({ page }) => {
	const errors: Error[] = [];
	page.on("pageerror", (error) => errors.push(error));
	await page.routeWebSocket(wsUrl, (ws) => {
		ws.onMessage((raw) => {
			if (JSON.parse(String(raw)).type !== "JOIN") return;
			ws.send(JSON.stringify({ type: "JOIN_ACK", guild_id: guildId, success: true }));
			ws.send(JSON.stringify(textMessage("Recovered after correcting the URL")));
		});
	});
	await installDesktopStub(page, savedSettings({ wsUrl: "ws://" }));
	await page.goto("/overlay.html");
	await expect
		.poll(() =>
			page.evaluate(() =>
				(window as unknown as DesktopStubWindow).desktopInvoked.some(
					({ command, args }) =>
						command === "plugin:event|emit" &&
						args.event === "ws-status-changed" &&
						args.payload === "error",
				),
			),
		)
		.toBe(true);
	// An idle production overlay has no text; assert its rendered shell and recovery instead.
	await expect(page.locator("#root > div")).toBeAttached();
	await emit(page, "settings-changed", savedSettings());
	await expect(
		page.getByText("Recovered after correcting the URL", { exact: true }).locator("visible=true"),
	).toBeVisible();
	expect(errors).toEqual([]);
});

test("changing the server or token on the same bot URL joins with the new credentials", async ({
	page,
}) => {
	const joins: string[] = [];
	const tokens: string[] = [];
	await page.routeWebSocket(wsUrl, (ws) => {
		ws.onMessage((raw) => {
			const message = JSON.parse(String(raw));
			if (message.type !== "JOIN") return;
			joins.push(message.guild_id);
			tokens.push(message.token);
			ws.send(JSON.stringify({ type: "JOIN_ACK", guild_id: message.guild_id, success: true }));
		});
	});
	await installDesktopStub(page, savedSettings());
	await page.goto("/overlay.html");
	await expect.poll(() => joins).toEqual([guildId]);
	const secondGuildId = "223456789012345678";
	await emit(
		page,
		"settings-changed",
		savedSettings({ guildId: secondGuildId, token: "second-test-token" }),
	);
	await expect.poll(() => joins).toEqual([guildId, secondGuildId]);
	await emit(
		page,
		"settings-changed",
		savedSettings({ guildId: secondGuildId, token: "rotated-test-token" }),
	);
	await expect.poll(() => joins).toEqual([guildId, secondGuildId, secondGuildId]);
	expect(tokens).toEqual(["desktop-test-token", "second-test-token", "rotated-test-token"]);
});

test("a stalled synced video releases the queue after the normal display duration", async ({
	page,
}) => {
	const sockets = await openOverlay(page, { syncMediaDuration: true, duration: 1 });
	await expect.poll(() => sockets.length).toBe(1);
	sockets[0]?.send(JSON.stringify(textMessage("After the stalled video")));
	await expect(
		page.getByText("After the stalled video", { exact: true }).locator("visible=true"),
	).toBeVisible({ timeout: 8_000 });
});

test("an image that fails to load is skipped", async ({ page }) => {
	const brokenUrl = "https://media.desktop.test/broken.png";
	await page.route(`${brokenUrl}*`, (route) => route.fulfill({ status: 404 }));
	const requested = page.waitForRequest(`${brokenUrl}*`);
	const sockets = await openOverlay(
		page,
		{},
		{
			...media,
			media_type: "image",
			media_url: brokenUrl,
		},
	);
	await requested;
	await expect.poll(() => sockets.length).toBe(1);
	sockets[0]?.send(JSON.stringify(textMessage("After the broken image")));
	await expect(
		page.getByText("After the broken image", { exact: true }).locator("visible=true"),
	).toBeVisible({ timeout: 8_000 });
});

test("a local pause freezes the media and its remaining time without blocking the next one", async ({
	page,
}) => {
	await page.clock.install();
	const image = (name: string) => ({
		...media,
		message_id: name,
		media_type: "image",
		media_url: `https://media.desktop.test/${name}.png`,
	});
	await page.route("https://media.desktop.test/*.png", () => {});
	const sockets = await openOverlay(page, { duration: 10 });
	const video = page.locator("video");
	await video.evaluate((player: HTMLVideoElement) => {
		player.pause = () => {
			player.dataset.state = "paused";
		};
		player.play = async () => {
			player.dataset.state = "playing";
		};
		player.dispatchEvent(new Event("play"));
	});
	await page.clock.fastForward(6_000);
	await emit(page, "toggle-local-pause");
	await expect(video).toHaveAttribute("data-state", "paused");
	// Shorter than the silence after which the overlay replaces its connection: this bot never pings.
	await page.clock.fastForward(30_000);
	await expect(video).toHaveCount(1);
	await emit(page, "toggle-local-pause");
	await expect(video).toHaveAttribute("data-state", "playing");
	await page.clock.fastForward(1_000);
	await expect(video).toHaveCount(1);
	await page.clock.fastForward(3_000);
	await expect(video).toHaveCount(0);

	// Skipped while paused, this image finishes loading during its exit animation.
	sockets[0]?.send(JSON.stringify(image("skipped")));
	const skipped = page.locator('img[src*="skipped"]');
	await expect(skipped).toHaveCount(1);
	await emit(page, "toggle-local-pause");
	await skipped.evaluate(async (element) => {
		(window as unknown as DesktopStubWindow).desktopEmit("skip-current");
		while (!element.closest(".overlay-exit")) await new Promise((next) => setTimeout(next));
		element.dispatchEvent(new Event("load"));
	});
	await expect(skipped).toHaveCount(0);
	await emit(page, "toggle-local-pause");
	sockets[0]?.send(JSON.stringify(image("next")));
	const next = page.locator('img[src*="next"]');
	await next.dispatchEvent("load");
	await page.clock.fastForward(11_000);
	await expect(next).toHaveCount(0);
});

/** One author per meme: the queue holds a limited number from each. */
const memes = (...texts: string[]) =>
	texts.map((text) => JSON.stringify({ ...textMessage(text), author_id: text }));
const onScreen = (page: Page, text: string) =>
	page.getByText(text, { exact: true }).locator("visible=true");
const skipQuickly = (page: Page, times: number) =>
	page.evaluate(async (count) => {
		for (let press = 0; press < count; press++) {
			(window as unknown as DesktopStubWindow).desktopEmit("skip-current");
			await new Promise((next) => setTimeout(next, 120));
		}
	}, times);

for (const reducedMotion of ["no-preference", "reduce"] as const) {
	test(`each quick skip removes one meme and spares later ones (motion: ${reducedMotion})`, async ({
		page,
	}) => {
		await page.emulateMedia({ reducedMotion });
		const sockets = await openOverlay(page, { exitMs: 400 }, textMessage("Meme 1"));
		await expect(onScreen(page, "Meme 1")).toBeVisible();
		for (const meme of memes("Meme 2", "Meme 3", "Meme 4", "Meme 5", "Meme 6", "Meme 7"))
			sockets[0]?.send(meme);
		await skipQuickly(page, 5);
		await expect(onScreen(page, "Meme 6")).toBeVisible();

		// Two memes are left for four skips.
		await skipQuickly(page, 4);
		await expect(onScreen(page, "Meme 7")).toHaveCount(0);
		sockets[0]?.send(memes("Meme 8")[0] ?? "");
		await expect(onScreen(page, "Meme 8")).toBeVisible();
	});
}

test("quick skips during a local pause count once playback resumes", async ({ page }) => {
	const sockets = await openOverlay(page, {}, textMessage("Meme 1"));
	await expect(onScreen(page, "Meme 1")).toBeVisible();
	for (const meme of memes("Meme 2", "Meme 3", "Meme 4", "Meme 5")) sockets[0]?.send(meme);
	await emit(page, "toggle-local-pause");
	await skipQuickly(page, 3);
	await expect(onScreen(page, "Meme 1")).toHaveCount(0);
	await emit(page, "toggle-local-pause");
	await expect(onScreen(page, "Meme 4")).toBeVisible();
});

test("a skip landing as the previous meme leaves the page removes only the next one", async ({
	page,
}) => {
	const sockets = await openOverlay(page, {}, textMessage("Meme 1"));
	await expect(onScreen(page, "Meme 1")).toBeVisible();
	for (const meme of memes("Meme 2", "Meme 3", "Meme 4")) sockets[0]?.send(meme);
	await page.evaluate(() => {
		const { desktopEmit } = window as unknown as DesktopStubWindow;
		const leaving = document.querySelector(".overlay-stage");
		// Between React removing this meme and admitting the next one.
		const observer = new MutationObserver(() => {
			if (leaving?.isConnected) return;
			observer.disconnect();
			desktopEmit("skip-current");
		});
		observer.observe(document.body, { childList: true, subtree: true });
		desktopEmit("skip-current");
	});
	await expect(onScreen(page, "Meme 3")).toBeVisible();
	await skipQuickly(page, 1);
	await expect(onScreen(page, "Meme 4")).toBeVisible();
});

test("stream-only cuts current desktop playback, drops queued and incoming content, and keeps the socket", async ({
	page,
}) => {
	const sockets = await openOverlay(page, { browserSourceEnabled: true });
	await expect(page.locator("video")).toHaveCount(1);
	await page.locator("video").evaluate((player: HTMLVideoElement) => {
		const pause = player.pause.bind(player);
		Object.assign(window, { destinationPauseCount: 0 });
		player.pause = () => {
			(window as unknown as { destinationPauseCount: number }).destinationPauseCount++;
			pause();
		};
	});
	const socket = sockets[0];
	if (!socket) throw new Error("The overlay never joined");
	socket.send(JSON.stringify(textMessage("Queued before stream-only")));
	socket.send(JSON.stringify(reactionMessage));
	await expect(page.getByText("🔥").first()).toBeVisible();
	await emit(
		page,
		"settings-changed",
		savedSettings({ browserSourceEnabled: true, streamDestination: "stream" }),
	);
	await expect(page.locator("video")).not.toBeVisible();
	await expect
		.poll(() =>
			page.evaluate(
				() => (window as unknown as { destinationPauseCount: number }).destinationPauseCount,
			),
		)
		.toBeGreaterThan(0);
	await expect(page.locator("video")).toHaveCount(0);
	await expect(page.getByText("🔥")).toHaveCount(0);
	socket.send(JSON.stringify(media));
	socket.send(JSON.stringify(textMessage("Sent while stream-only")));
	socket.send(JSON.stringify(reactionMessage));
	await emit(page, "replay-item", {
		...textMessage("Replayed while stream-only"),
		queueId: "replay",
	});
	// Native source failure cannot change the selected desktop destination.
	await emit(page, "browser-source-start-failed");
	await expect(page.getByText(/The browser source could not start/)).toBeVisible();
	await expect(page.locator("video")).toHaveCount(0);
	await expect(page.getByText("🔥")).toHaveCount(0);
	await emit(
		page,
		"settings-changed",
		savedSettings({
			browserSourceEnabled: false,
			streamDestination: "stream",
			desktopOverlayMuted: true,
		}),
	);
	socket.send(JSON.stringify({ ...media, media_url: `${videoUrl}?new` }));
	await expect(page.locator("video")).toHaveAttribute("src", `${videoUrl}?new`);
	expect(await page.locator("video").evaluate((player: HTMLVideoElement) => player.muted)).toBe(
		true,
	);
	await page.locator("video").evaluate((player) => player.dispatchEvent(new Event("error")));
	await expect(page.locator("video")).toHaveCount(0);
	await expect(
		page.getByText(/Queued before stream-only|Sent while stream-only|Replayed while stream-only/),
	).toHaveCount(0);
	expect(sockets).toHaveLength(1);
});

test("saved stream-only stays blank at launch and on reactivation, both restores playback", async ({
	page,
}) => {
	const sockets = await openOverlay(page, {
		browserSourceEnabled: true,
		streamDestination: "stream",
	});
	await expect.poll(() => sockets.length).toBe(1);
	await expect(page.locator("video")).toHaveCount(0);
	// A global shortcut while only OBS is playing must not pause future desktop media.
	await emit(page, "toggle-local-pause");
	await emit(
		page,
		"settings-changed",
		savedSettings({ browserSourceEnabled: false, streamDestination: "stream" }),
	);
	sockets[0]?.send(JSON.stringify(media));
	await expect(page.locator("video")).toHaveCount(1);
	// A pause left on before switching must not keep the desktop silent afterwards.
	await emit(page, "toggle-local-pause");
	await emit(
		page,
		"settings-changed",
		savedSettings({ browserSourceEnabled: true, streamDestination: "stream" }),
	);
	await expect(page.locator("video")).toHaveCount(0);
	await emit(
		page,
		"settings-changed",
		savedSettings({ browserSourceEnabled: true, streamDestination: "both" }),
	);
	sockets[0]?.send(JSON.stringify(textMessage("Desktop restored")));
	await expect(
		page.getByText("Desktop restored", { exact: true }).locator("visible=true"),
	).toBeVisible();
	expect(sockets).toHaveLength(1);
});

test("the desktop mute cuts and restores the sound of the playing media, live", async ({
	page,
}) => {
	await openOverlay(page);
	const video = page.locator("video");
	await expect(video).toHaveCount(1);
	const muted = () => video.evaluate((el: HTMLVideoElement) => el.muted);
	expect(await muted()).toBe(false);
	await video.evaluate((el) => Object.assign(el, { sameElement: true }));

	await emit(page, "settings-changed", savedSettings({ desktopOverlayMuted: true }));
	await expect.poll(muted).toBe(true);
	await emit(page, "settings-changed", savedSettings({ desktopOverlayMuted: false }));
	await expect.poll(muted).toBe(false);

	// Not a remount: the meme keeps playing from where it was.
	expect(
		await video.evaluate((el) => (el as unknown as { sameElement?: boolean }).sameElement),
	).toBe(true);
});

test("a source that cannot start is announced on the desktop, whatever the toast setting", async ({
	page,
}) => {
	await openOverlay(page, { connectionNotificationsEnabled: false }, null);
	const notice = page.getByText("The browser source could not start: see the Stream tab.");
	await expect(notice).toHaveCount(0);
	await expect(page.locator("#root")).toBeAttached();
	await expect
		.poll(async () => {
			await emit(page, "browser-source-start-failed");
			return notice.count();
		})
		.toBeGreaterThan(0);
	await expect(notice.first()).toBeVisible();
});

test("only the desktop overlay logs displayed memes to the history", async ({ page }) => {
	await openOverlay(page);
	await expect(page.locator("video")).toHaveCount(1);
	const historyWrites = () =>
		page.evaluate(() =>
			(window as unknown as DesktopStubWindow).desktopInvoked
				.filter((call) => call.command === "plugin:store|set" && call.args.key === "history")
				.map((call) => call.args.value as { media_url: string }[]),
		);
	await expect.poll(async () => (await historyWrites()).length).toBeGreaterThan(0);
	expect((await historyWrites())[0]?.[0]?.media_url).toBe(videoUrl);
});

test("the overlay restores tray and source controls without a settings window", async ({
	page,
}) => {
	await openOverlay(page, { browserSourceEnabled: true }, null);
	const commands = () =>
		page.evaluate(() =>
			(window as unknown as DesktopStubWindow).desktopInvoked.map(({ command }) => command),
		);
	await expect
		.poll(commands)
		.toEqual(
			expect.arrayContaining([
				"update_tray_labels",
				"set_tray_overlay_muted",
				"set_browser_source_controls",
				"start_browser_source",
			]),
		);
	await emit(page, "skip-current");
	await emit(page, "clear-queue");
	await expect
		.poll(
			async () =>
				(await commands()).filter((command) => command === "set_browser_source_controls").length,
		)
		.toBe(3);
	await page.reload();
	await expect.poll(commands).toContain("set_browser_source_controls");
	const log = await page.evaluate(() => {
		const call = (window as unknown as DesktopStubWindow).desktopInvoked.find(
			({ command }) => command === "set_browser_source_controls",
		);
		return String(call?.args.value);
	});
	expect(JSON.parse(Buffer.from(log, "base64url").toString()).q).toBe("sc");
});

test("desktop keeps the playing video and timer on style changes", async ({ page }) => {
	await page.clock.install();
	await openOverlay(page, timedVideo, { ...media, text: "Caption" });
	await checkVideoStyleChange(page, async (surprise) => {
		await emit(
			page,
			"settings-changed",
			savedSettings({
				...timedVideo,
				...lookOf(surprise),
				volume: surprise ? 20 : 80,
				bgEnabled: surprise,
				textPosition: "overlay-top",
			}),
		);
	});
});

test("surprise shows a slow image, its author and its caption before it finishes loading", async ({
	page,
}) => {
	const sample = await readFile("app/src/windows/settings/assets/preview-sample.png");
	const half = sample.length / 2;
	let finish = () => {};
	const server = createServer((_, response) => {
		response.writeHead(200, { "Content-Type": "image/png" });
		response.write(sample.subarray(0, half));
		finish = () => response.end(sample.subarray(half));
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as AddressInfo;
	await openOverlay(page, SURPRISE_LOOK, {
		...media,
		media_url: `http://127.0.0.1:${port}/`,
		media_type: "image",
		text: "Caption",
	});
	await expect(page.locator(".overlay-author-name")).toBeVisible();
	await expect(page.getByText("Caption", { exact: true })).toBeVisible();
	const image = page.locator(".overlay-media img");
	await expect(image).toBeVisible();
	const frame = page.locator(".overlay-media");
	await expect(frame).not.toHaveAttribute("data-enter");
	finish();
	await expect(frame).toHaveAttribute("data-enter");
	server.close();
});

test("surprise shows the author and caption of a video without a picture", async ({ page }) => {
	await openOverlay(page, SURPRISE_LOOK, { ...media, text: "Caption" });
	await page.locator("video").dispatchEvent("loadeddata");
	await expect(page.locator(".overlay-author-name")).toBeVisible();
	await expect(page.getByText("Caption", { exact: true })).toBeVisible();
});

const picture = {
	...media,
	media_url:
		"data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='360' height='640'></svg>",
	media_type: "image",
};

test("the media keeps the same size in the classic and surprise looks", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	for (const [width, height, mediaSize, expected] of [
		[1920, 1080, 60, [432, 243]],
		[1080, 1920, 60, [243, 432]],
		[160, 90, 60, [160, 90]],
	] as const) {
		const media_url = `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'></svg>`;
		for (const surprise of [false, true]) {
			await openOverlay(
				page,
				{ ...lookOf(surprise), mediaSize, mediaOpacity: 40 },
				{ ...picture, media_url, text: "A long caption that wraps. ".repeat(4) },
			);
			const image = page.locator('img[draggable="false"]');
			await expect(image).toBeVisible();
			// Layout size, as the entrance scales the media.
			const size = await image.evaluate((el: HTMLElement) => [el.offsetWidth, el.offsetHeight]);
			expect(Math.abs(size[0] - expected[0])).toBeLessThanOrEqual(1);
			expect(Math.abs(size[1] - expected[1])).toBeLessThanOrEqual(1);
			// The author and the caption fade with the media and the caption stays within the size.
			await expect(page.locator(".overlay-stage")).toHaveCSS("opacity", "0.4");
			await expect(image).toHaveCSS("opacity", "1");
			const caption = await page.locator(".overlay-caption").boundingBox();
			expect(caption?.width).toBeLessThanOrEqual((mediaSize / 100) * 720 + 1);
		}
	}
});

test("a classic caption stays centred within its media on any side of the screen", async ({
	page,
}) => {
	const text = "A long caption that wraps. ".repeat(12);
	for (const position of ["top-left", "center"] as const) {
		await openOverlay(page, { ...CLASSIC_LOOK, position }, { ...picture, text });
		const caption = page.locator(".overlay-caption");
		await expect(caption).toBeVisible();
		await expect(caption).toHaveCSS("-webkit-line-clamp", "3");
		const [box, media] = await Promise.all([
			caption.boundingBox(),
			page.locator(".overlay-stage").boundingBox(),
		]);
		if (!box || !media) throw Error("Missing media");
		expect(box.x + box.width / 2).toBeCloseTo(media.x + media.width / 2, 0);
		expect(box.width).toBeCloseTo(media.width * 0.92, 0);
	}
});

test("surprise wraps a long caption to the width of a portrait on the edge of the screen", async ({
	page,
}) => {
	const text = "A long caption wider than the portrait. ".repeat(3);
	for (const [position, textPosition] of [
		["left", "above"],
		["right", "below"],
	] as const) {
		const look = { ...SURPRISE_LOOK, position, textPosition };
		await openOverlay(page, look, { ...picture, text });
		const media = page.locator(".overlay-stage");
		await expect(media).toBeVisible();
		const box = await media.boundingBox();
		const caption = await page.locator(".overlay-caption").boundingBox();
		const width = page.viewportSize()?.width ?? 0;
		if (!box || !caption) throw Error("Missing media");
		expect(caption.width).toBeLessThanOrEqual(box.width + 0.5);
		expect(caption.x + caption.width / 2).toBeCloseTo(box.x + box.width / 2, 0);
		expect(position === "left" ? box.x : width - box.x - box.width).toBeCloseTo(32, 0);
	}
});

test("surprise keeps right-to-left names in one piece", async ({ page }) => {
	await openOverlay(page, SURPRISE_LOOK, { ...picture, author_display_name: "محمد عبد الله" });
	await expect(page.locator(".overlay-author-name")).toHaveText("محمد عبد الله");
	await expect(page.locator(".overlay-author-name > span")).toHaveCount(0);
});

for (const [position, positionOffsetX] of [
	["left", 20],
	["center", 0],
	["right", 0],
	["right", -20],
] as const) {
	test(`surprise shows a whole name over a portrait image (${position}, ${positionOffsetX})`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 720 });
		await openOverlay(
			page,
			{ ...SURPRISE_LOOK, position, positionOffsetX },
			{ ...picture, author_display_name: "Jean-Christophe Magnifique" },
		);
		const label = page.locator(".overlay-author-name");
		await expect(label).toBeVisible();
		await expect(page.locator(".overlay-author")).toBeInViewport({ ratio: 1 });
		expect(await label.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
	});
}

type ShortcutCall = { args: { shortcuts: string[]; handler: { onmessage: (e: unknown) => void } } };

/** Accelerators registered since the last time every shortcut was released. */
const registeredShortcuts = (page: Page) =>
	page.evaluate(() => {
		let registered: string[] = [];
		for (const call of (window as unknown as DesktopStubWindow).desktopInvoked) {
			if (call.command === "plugin:global-shortcut|unregister_all") registered = [];
			if (call.command === "plugin:global-shortcut|register")
				registered.push(...(call as unknown as ShortcutCall).args.shortcuts);
		}
		return registered;
	});

/** What the overlay last told the settings window about them; undefined until it has synced. */
const shortcutErrors = (page: Page) =>
	page.evaluate(
		() =>
			(window as unknown as DesktopStubWindow).desktopInvoked
				.filter(
					({ command, args }) =>
						command === "plugin:event|emit" && args.event === "shortcuts-errors-changed",
				)
				.pop()?.args.payload,
	);

/** Sends native key events to a registered shortcut and returns the shortcut actions they caused. */
const fireShortcut = async (page: Page, accelerator: string, states = ["Pressed", "Released"]) => {
	const calls = await page.evaluate(
		async ([shortcut, events]) => {
			const { desktopInvoked } = window as unknown as DesktopStubWindow;
			const call = desktopInvoked
				.filter(({ command }) => command === "plugin:global-shortcut|register")
				.map((registration) => registration as unknown as ShortcutCall)
				.filter(({ args }) => args.shortcuts.includes(shortcut))
				.pop();
			if (!call) throw new Error(`${shortcut} is not registered`);
			const before = desktopInvoked.length;
			for (const state of events) call.args.handler.onmessage({ shortcut, id: 1, state });
			await new Promise((resolve) => setTimeout(resolve, 50));
			return desktopInvoked
				.slice(before)
				.map(({ command, args }) => (command === "plugin:event|emit" ? args.event : command));
		},
		[accelerator, states] as const,
	);
	return calls.filter((call) => /^shortcut-triggered$|^skip-current$|_overlay/.test(String(call)));
};

test("no global shortcut is registered until the user sets one", async ({ page }) => {
	await openOverlay(page, {}, null);
	await expect.poll(() => shortcutErrors(page)).toEqual({});
	expect(await registeredShortcuts(page)).toEqual([]);
	await emit(
		page,
		"settings-changed",
		savedSettings({ shortcuts: { ...DEFAULT_SETTINGS.shortcuts, skipCurrent: "F8" } }),
	);
	await expect.poll(() => registeredShortcuts(page)).toEqual(["F8"]);
});

for (const platform of ["MacIntel", "Win32"]) {
	test(`the overlay registers and runs global shortcuts on ${platform}`, async ({ page }) => {
		await page.addInitScript((name) => {
			Object.defineProperties(navigator, {
				platform: { value: name },
				userAgent: { value: `Mozilla/5.0 (${name})` },
			});
		}, platform);
		await openOverlay(
			page,
			{
				shortcuts: {
					// AZERTY "A": macOS registers its position, Windows the letter.
					skipCurrent: "Mod+Shift+[KeyQ:A]",
					clearQueue: "Mod+[KeyC]",
					toggleLocalPause: "Mod+Shift+[KeyQ:A]",
					toggleOverlayMute: null,
					toggleOverlayVisibility: "F8",
					reloadOverlay: "F9",
				},
			},
			null,
		);
		const skip = `CommandOrControl+Shift+${platform === "MacIntel" ? "Q" : "A"}`;
		await expect.poll(() => registeredShortcuts(page)).toEqual([skip, "F8", "F9"]);
		await expect
			.poll(() => shortcutErrors(page))
			.toEqual({
				clearQueue: { code: "invalid" },
				toggleLocalPause: { code: "conflict_internal" },
			});

		expect(await fireShortcut(page, skip)).toEqual(["shortcut-triggered", "skip-current"]);

		// The settings window suspends them while it records a new combination.
		await emit(page, "shortcuts-pause-requested");
		await expect.poll(() => registeredShortcuts(page)).toEqual([]);
		await emit(page, "shortcuts-resume-requested");
		await expect.poll(() => registeredShortcuts(page)).toEqual([skip, "F8", "F9"]);

		// These two reload the page and register again: never while the key is still down.
		expect(await fireShortcut(page, "F8", ["Pressed"])).toEqual([]);
		expect(await fireShortcut(page, "F9")).toEqual(["shortcut-triggered", "reload_overlay"]);
		expect(await fireShortcut(page, "F8")).toEqual(["shortcut-triggered", "quit_overlay"]);
		await emit(page, "overlay-health-changed", "closed");
		// Reloading would bring a hidden overlay back.
		expect(await fireShortcut(page, "F9")).toEqual(["shortcut-triggered"]);
		expect(await fireShortcut(page, "F8")).toEqual([
			"shortcut-triggered",
			"ensure_overlay_visible",
		]);
	});
}
