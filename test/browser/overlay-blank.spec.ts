import { expect, type Page, test, type WebSocketRoute } from "@playwright/test";
import { CURRENT_SCHEMA_VERSION, DEFAULT_SETTINGS } from "../../app/src/shared/types";
import { type DesktopStubWindow, installDesktopStub } from "./desktop-stub";
import { visiblePixels } from "./visible-pixels";

// On Windows the native side hides the web view while the page says that it is empty: whatever
// the page draws while saying so plays unseen.

const windows =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0";
test.skip(({ browserName }) => browserName !== "chromium", "WebView2 is a Chromium");
test.skip(process.env.BROWSER_PRODUCTION !== "1", "The DEV badge is content");
test.use({ userAgent: windows });

const guildId = "123456789012345678";
const wsUrl = "ws://desktop.test/ws";
const image =
	'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#777"/></svg>';

interface Overlay {
	page: Page;
	/** From the bot. */
	send: (message: object) => void;
	/** From the settings window or the native side. */
	emit: (event: string, payload?: unknown) => Promise<void>;
}

/** Every value the page has given to the native side. */
const reports = (page: Page) =>
	page.evaluate(() =>
		(window as unknown as DesktopStubWindow).desktopInvoked
			.filter(({ command }) => command === "set_overlay_blank")
			.map(({ args }) => (args as { blank?: boolean }).blank),
	);
const blank = async (page: Page) => (await reports(page)).pop();

async function openOverlay(page: Page, patch: object = {}): Promise<Overlay> {
	const sockets: WebSocketRoute[] = [];
	await page.route("https://media.desktop.test/*.svg", (route) =>
		route.fulfill({ contentType: "image/svg+xml", body: image }),
	);
	// These never answer: a player is on the page long before it has a picture.
	await page.route("https://media.desktop.test/*.mp*", () => {});
	await page.route("https://cdn.discordapp.com/**", (route) =>
		route.fulfill({ contentType: "image/svg+xml", body: image }),
	);
	await page.routeWebSocket(wsUrl, (ws) => {
		ws.onMessage((raw) => {
			if (JSON.parse(String(raw)).type !== "JOIN") return;
			sockets.push(ws);
			ws.send(JSON.stringify({ type: "JOIN_ACK", guild_id: guildId, success: true }));
			ws.send(JSON.stringify({ type: "MEMBER_COUNT_UPDATE", guild_id: guildId, count: 1 }));
		});
	});
	await installDesktopStub(page, {
		...DEFAULT_SETTINGS,
		schemaVersion: CURRENT_SCHEMA_VERSION,
		guildId,
		token: "desktop-test-token",
		wsUrl,
		duration: 30,
		floatingReactionDuration: 30,
		connectionNotificationDuration: 30,
		...patch,
	});
	await page.goto("/overlay.html");
	await expect.poll(() => sockets.length).toBe(1);
	return {
		page,
		send: (message) => sockets[0]?.send(JSON.stringify(message)),
		emit: (event, payload) =>
			page.evaluate(
				([event, payload]) =>
					(window as unknown as DesktopStubWindow).desktopEmit(event as string, payload),
				[event, payload] as const,
			),
	};
}

const base = {
	guild_id: guildId,
	channel_id: "1",
	message_id: "1",
	author_id: "2",
	author_username: "Streamer",
	author_avatar_url: "",
	timestamp: 1,
};
const text = { ...base, type: "TEXT", text: "Hello" };
const media = (media_type: string, file: string, patch: object = {}) => ({
	...base,
	type: "MEDIA",
	media_type,
	media_url: `https://media.desktop.test/${file}`,
	...patch,
});
const reaction = { ...base, type: "REACTION", user_id: "2", emoji: "🔥" };
/** Not left to chance: a bounce from the right edge gives a custom emoji no width to be drawn in. */
const straight = { floatingReactionPreset: "straight" };
const hiddenMedia = {
	overlayLayout: {
		...DEFAULT_SETTINGS.overlayLayout,
		media: { ...DEFAULT_SETTINGS.overlayLayout.media, hidden: true },
	},
};

interface Kind {
	name: string;
	show: (overlay: Overlay) => unknown;
	/** What proves that it is on the page. */
	selector: string;
	settings?: object;
	/** It is on the page without a picture: still loading, or a sound alone. */
	unseen?: boolean;
}

const kinds: Kind[] = [
	{ name: "a message", show: ({ send }) => send(text), selector: ".overlay-stack" },
	{ name: "an image", show: ({ send }) => send(media("image", "a.svg")), selector: "img" },
	{
		name: "an anonymous captioned sticker",
		show: ({ send }) => send(media("sticker", "a.svg", { anonymous: true, text: "Caption" })),
		selector: '[data-overlay-part="caption"]',
	},
	{
		name: "a video that loads",
		show: ({ send }) => send(media("video", "a.mp4")),
		selector: "video",
		unseen: true,
	},
	{
		name: "a GIF served as a video",
		show: ({ send }) => send(media("gif", "a.mp4")),
		selector: "video",
		unseen: true,
	},
	{ name: "a sound", show: ({ send }) => send(media("audio", "a.mp3")), selector: "audio" },
	{
		name: "a sound without its picture",
		show: ({ send }) => send(media("audio", "a.mp3", { anonymous: true })),
		selector: "audio",
		settings: hiddenMedia,
		unseen: true,
	},
	{
		name: "a reaction",
		show: ({ send }) => send(reaction),
		selector: "[style*='vmin']",
		settings: straight,
	},
	{
		name: "a reaction with a custom emoji",
		show: ({ send }) =>
			send({ ...reaction, emoji: "memo", emoji_url: "https://cdn.discordapp.com/emojis/1.png" }),
		selector: 'img[alt="memo"]',
		settings: straight,
	},
	{
		name: "an arrival",
		show: ({ send }) => send({ type: "MEMBER_COUNT_UPDATE", guild_id: guildId, count: 2 }),
		selector: "[data-sonner-toast]",
	},
	{
		name: "an arrival during a guild pause",
		show: ({ send }) => {
			send({ type: "GUILD_STATE", guild_id: guildId, paused_until: Number.MAX_SAFE_INTEGER });
			send({ type: "MEMBER_COUNT_UPDATE", guild_id: guildId, count: 2 });
		},
		selector: "[data-sonner-toast]",
	},
	{
		name: "a browser source failure",
		show: ({ emit }) => emit("browser-source-start-failed"),
		selector: "[data-sonner-toast]",
		// The desktop shows it even when the memes only play on the stream.
		settings: { browserSourceEnabled: true, streamDestination: "stream" },
	},
	{
		name: "a Twitch alert",
		show: ({ emit }) => emit("replay-item", { ...text, queueId: "twitch", origin: "twitch" }),
		selector: ".overlay-stack",
	},
	{
		name: "a Memo sample",
		show: ({ emit }) => emit("play-overlay-sample", "ghost"),
		selector: "img",
	},
	{
		name: "a screen test",
		show: ({ emit }) =>
			emit("overlay-screen-test-update", {
				sessionId: "test",
				seq: 1,
				replayKey: 0,
				profile: {},
				item: text,
			}),
		selector: '[data-screen-test="active"]',
	},
	{
		name: "an element drawn by CSS alone, unknown to this list",
		show: ({ page }) =>
			page.evaluate(() => {
				const flash = document.createElement("div");
				flash.style.cssText = "position:fixed;inset:0;background:red";
				document.querySelector("#root > div")?.append(flash);
			}),
		selector: "[style*='red']",
	},
	{
		name: "an error page",
		show: ({ page }) => page.evaluate(() => document.body.append("Something went wrong")),
		selector: "body",
	},
];

test("a page with nothing to draw is transparent and says so", async ({ page }) => {
	await openOverlay(page);
	await expect.poll(() => reports(page)).toEqual([false, true]);
	expect(await visiblePixels(page)).toBe(0);
	// Everything the empty page is made of. A new element belongs here once it draws nothing.
	expect(
		await page
			.locator("body *:not(script)")
			.evaluateAll((all) =>
				all.map((el) => `${el.tagName} ${el.hasAttribute("data-overlay-shell")}`),
			),
	).toEqual(["DIV true", "DIV true", "DIV true", "DIV true", "SECTION false"]);
});

for (const { name, show, selector, settings, unseen } of kinds) {
	test(`${name} is reported before it is drawn, for as long as it stays`, async ({ page }) => {
		await page.clock.install();
		const overlay = await openOverlay(page, settings);
		await page.clock.fastForward(1_000);
		await expect.poll(() => blank(page)).toBe(true);
		// Whether the page was still said to be empty at the first frame with this content.
		const firstFrame = page.evaluate((selector) => {
			const { desktopInvoked } = window as unknown as DesktopStubWindow;
			return new Promise<boolean | undefined>((resolve) => {
				const wait = () => {
					const there = document.querySelector(selector);
					if (!there || (selector === "body" && !there.textContent?.trim())) {
						requestAnimationFrame(wait);
						return;
					}
					const calls = desktopInvoked.filter(({ command }) => command === "set_overlay_blank");
					resolve((calls.pop()?.args as { blank?: boolean } | undefined)?.blank);
				};
				wait();
			});
		}, selector);
		await show(overlay);
		expect(await firstFrame).toBe(false);
		if (!unseen) await expect.poll(() => visiblePixels(page)).toBeGreaterThan(100);
		// Longer than the delay before an empty page goes blank.
		await page.clock.fastForward(5_000);
		await expect(page.locator(selector).first()).toBeAttached();
		expect(await blank(page)).toBe(false);
	});
}

test("the overlay goes blank again after each kind of end, never between two memes", async ({
	page,
}) => {
	const { send, emit } = await openOverlay(page, { duration: 1 });
	await expect.poll(() => reports(page)).toEqual([false, true]);
	send(text);
	send({ ...text, message_id: "2", text: "Second" });
	await expect(page.getByText("Second").first()).toBeAttached({ timeout: 4_000 });
	expect(await reports(page)).toEqual([false, true, false]);
	await expect.poll(() => reports(page)).toEqual([false, true, false, true]);
	expect(await visiblePixels(page)).toBe(0);

	// Paused, the meme stays on screen past its second.
	send(text);
	await expect(page.getByText("Hello").first()).toBeAttached();
	await emit("toggle-local-pause");
	await page.waitForTimeout(2_500);
	await expect(page.getByText("Hello").first()).toBeAttached();
	expect(await blank(page)).toBe(false);
	await emit("overlay-health-changed", "closed");
	await expect.poll(() => reports(page)).toEqual([false, true, false, true, false, true]);
});

test("the page after a reload shows the overlay the previous one had left blank", async ({
	page,
}) => {
	await openOverlay(page);
	await expect.poll(() => blank(page)).toBe(true);
	await page.reload();
	await expect.poll(() => reports(page)).toEqual([false, true]);
});

test.describe("on macOS and Linux", () => {
	test.use({ userAgent: windows.replace("Windows NT 10.0; Win64; x64", "X11; Linux x86_64") });
	test("the page never reports anything", async ({ page }) => {
		const { send } = await openOverlay(page, { duration: 1 });
		await page.waitForTimeout(1_500);
		send(text);
		await expect(page.getByText("Hello").first()).toBeAttached();
		expect(await reports(page)).toEqual([]);
	});
});
