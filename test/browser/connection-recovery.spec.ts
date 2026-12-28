import { expect, type Page, test, type WebSocketRoute } from "@playwright/test";
import { CURRENT_SCHEMA_VERSION, DEFAULT_SETTINGS } from "../../app/src/shared/types";
import { type DesktopStubWindow, installDesktopStub } from "./desktop-stub";

// The bot connection when the network fails without closing the socket. Time is simulated: a real
// bot pings every 30 s and drops a client whose PONG is 10 s late.

const guildId = "123456789012345678";
const wsUrl = "ws://recovery.test/ws";

type Bot = {
	/** Every connection the page opened, including those left hanging. */
	attempts: number;
	joined: WebSocketRoute[];
	closed: Set<WebSocketRoute>;
	pongs: number;
	/** "hang": connections never open, as when a router or tunnel swallows them. */
	network: "up" | "refused" | "hang";
	/** Opens the connection left hanging last. */
	release: () => void;
	answerJoin: (ws: WebSocketRoute) => void;
};

const accept = (ws: WebSocketRoute) =>
	ws.send(JSON.stringify({ type: "JOIN_ACK", guild_id: guildId, success: true }));

async function mockBot(page: Page, answerJoin = accept): Promise<Bot> {
	const bot: Bot = {
		attempts: 0,
		joined: [],
		closed: new Set(),
		pongs: 0,
		network: "up",
		release: () => {},
		answerJoin,
	};
	await page.clock.install();
	await page.routeWebSocket(wsUrl, async (ws) => {
		bot.attempts++;
		if (bot.network === "hang") await new Promise<void>((open) => (bot.release = open));
		if (bot.network === "refused") return void ws.close();
		ws.onClose(() => bot.closed.add(ws));
		ws.onMessage((raw) => {
			const { type } = JSON.parse(String(raw));
			if (type === "PONG") bot.pongs++;
			if (type !== "JOIN") return;
			bot.joined.push(ws);
			bot.answerJoin(ws);
		});
	});
	return bot;
}

const savedSettings = {
	...DEFAULT_SETTINGS,
	schemaVersion: CURRENT_SCHEMA_VERSION,
	guildId,
	token: "recovery-test-token",
	wsUrl,
	clientId: "recovery-install-id",
};

async function openOverlay(page: Page, answerJoin?: Bot["answerJoin"]) {
	const bot = await mockBot(page, answerJoin);
	await installDesktopStub(page, savedSettings);
	await page.goto("/overlay.html");
	await expect.poll(() => bot.joined.length).toBe(1);
	// React StrictMode may have opened and retired a first socket.
	bot.attempts = 1;
	return bot;
}

const emit = (page: Page, event: string, payload?: unknown) =>
	page.evaluate(
		([name, data]) => (window as unknown as DesktopStubWindow).desktopEmit(String(name), data),
		[event, payload],
	);

/** Lets `seconds` pass in steps, as the page's timers would see them. */
async function pass(page: Page, seconds: number) {
	for (let elapsed = 0; elapsed < seconds; elapsed += 5) await page.clock.runFor(5_000);
}

/** Lets time pass until `done`, leaving the page a moment to handle each connection. */
const passUntil = (page: Page, done: () => boolean) =>
	expect(async () => {
		await page.clock.runFor(1_000);
		expect(done()).toBe(true);
	}).toPass({ intervals: [20], timeout: 20_000 });

async function ping(page: Page, bot: Bot, ws: WebSocketRoute) {
	const pongs = bot.pongs;
	ws.send(JSON.stringify({ type: "PING" }));
	await expect.poll(() => bot.pongs).toBe(pongs + 1);
	await pass(page, 30);
}

const text = (content: string) =>
	JSON.stringify({
		type: "TEXT",
		guild_id: guildId,
		channel_id: "1",
		message_id: content,
		author_id: "2",
		author_username: "Streamer",
		author_avatar_url: "",
		text: content,
		timestamp: 1,
	});

test("the overlay replaces a connection that went silent and plays what follows", async ({
	page,
}) => {
	const bot = await openOverlay(page);
	const [first] = bot.joined as [WebSocketRoute];
	await ping(page, bot, first);
	await ping(page, bot, first);
	expect(bot.attempts).toBe(1);

	await pass(page, 25);
	await expect.poll(() => bot.joined.length).toBe(2);
	expect(bot.closed.has(first)).toBe(true);
	bot.joined[1]?.send(text("After the silence"));
	await expect(
		page.getByText("After the silence", { exact: true }).locator("visible=true"),
	).toBeVisible();
});

test("the overlay reconnects as soon as the computer wakes up", async ({ page }) => {
	const bot = await openOverlay(page);
	await page.clock.fastForward("01:00:00");
	await pass(page, 5);
	await expect.poll(() => bot.joined.length).toBe(2);
});

test("a bot that answers the JOIN late keeps its connection", async ({ page }) => {
	const bot = await openOverlay(page, () => {});
	const [ws] = bot.joined as [WebSocketRoute];
	await pass(page, 40);
	accept(ws);
	await ping(page, bot, ws);
	expect(bot.attempts).toBe(1);
	ws.send(text("Joined late"));
	await expect(
		page.getByText("Joined late", { exact: true }).locator("visible=true"),
	).toBeVisible();
});

test("connections that never open are retried less and less often, then recover", async ({
	page,
}) => {
	const bot = await openOverlay(page);
	bot.network = "hang";
	bot.attempts = 0;
	await bot.joined[0]?.close();
	await passUntil(page, () => bot.attempts === 1);
	await pass(page, 240);
	bot.attempts = 0;
	await pass(page, 600);
	// Each attempt now gets about 45 s to open, then waits about 30 s.
	expect(bot.attempts).toBeGreaterThanOrEqual(6);
	expect(bot.attempts).toBeLessThanOrEqual(9);

	bot.network = "up";
	await passUntil(page, () => bot.joined.length === 2);
	await ping(page, bot, bot.joined[1] as WebSocketRoute);
	expect(bot.joined).toHaveLength(2);
});

test("a network that needs 40 s to open a connection still joins", async ({ page }) => {
	const bot = await openOverlay(page);
	bot.network = "hang";
	bot.attempts = 0;
	await bot.joined[0]?.close();
	await passUntil(page, () => bot.attempts === 2);
	await pass(page, 40);
	expect(bot.attempts).toBe(2);
	bot.release();
	await expect.poll(() => bot.joined.length).toBe(2);
	await ping(page, bot, bot.joined[1] as WebSocketRoute);
	expect(bot.attempts).toBe(2);
});

test("a rejected or revoked session stays idle", async ({ page }) => {
	const bot = await openOverlay(page, (ws) =>
		ws.send(
			JSON.stringify({
				type: "JOIN_ACK",
				guild_id: guildId,
				success: false,
				error: "Invalid token",
			}),
		),
	);
	const [ws] = bot.joined as [WebSocketRoute];
	// The bot leaves a rejected client connected and keeps pinging it.
	for (let i = 0; i < 6; i++) await ping(page, bot, ws);
	expect(bot.attempts).toBe(1);

	// The bot's close frame can get lost with the network: the session is revoked all the same.
	ws.send(JSON.stringify({ type: "ERROR", code: "TOKEN_ROTATED", message: "Token rotated" }));
	await pass(page, 180);
	await page.evaluate(() => window.dispatchEvent(new Event("online")));
	await pass(page, 60);
	expect(bot.attempts).toBe(1);
});

test("new credentials replace the reason of a revoked session", async ({ page }) => {
	const bot = await openOverlay(page);
	const revoked = () =>
		page.evaluate(() =>
			(window as unknown as DesktopStubWindow).desktopInvoked
				.filter(({ args }) => args.event === "ws-session-revoked" && "payload" in args)
				.map(({ args }) => args.payload),
		);
	bot.joined[0]?.send(
		JSON.stringify({ type: "ERROR", code: "GUILD_UNREGISTERED", message: "Removed" }),
	);
	await expect.poll(revoked).toEqual(["GUILD_UNREGISTERED"]);
	await emit(page, "settings-changed", { ...savedSettings, token: "another-test-token" });
	await expect.poll(revoked).toEqual(["GUILD_UNREGISTERED", null]);
	await expect.poll(() => bot.joined.length).toBe(2);
});

test("a lost bot connection leaves the browser source alert on screen", async ({ page }) => {
	const bot = await openOverlay(page);
	await emit(page, "settings-changed", { ...savedSettings, connectionNotificationDuration: 10 });
	await emit(page, "browser-source-start-failed");
	const alert = page.getByText(/The browser source could not start/);
	await expect(alert).toBeVisible();
	bot.network = "refused";
	await bot.joined[0]?.close();
	await expect.poll(() => bot.attempts).toBeGreaterThan(1);
	await expect(alert).toBeVisible();
});

test("the network coming back shortens the wait without hammering the bot", async ({ page }) => {
	const bot = await openOverlay(page);
	const online = () => page.evaluate(() => window.dispatchEvent(new Event("online")));
	bot.network = "refused";
	bot.attempts = 0;
	await bot.joined[0]?.close();
	await passUntil(page, () => bot.attempts === 7);
	bot.network = "up";
	await online();
	await page.clock.runFor(1_300);
	await expect.poll(() => bot.joined.length).toBe(2);

	// An unstable network: `online` fires five times a second and no connection holds.
	bot.network = "refused";
	bot.attempts = 0;
	await bot.joined[1]?.close();
	for (let i = 0; i < 150; i++) {
		await online();
		await page.clock.runFor(200);
	}
	expect(bot.attempts).toBeGreaterThan(5);
	expect(bot.attempts).toBeLessThanOrEqual(30);
});

test("the browser source also replaces a connection that went silent", async ({ page }) => {
	const bot = await mockBot(page);
	const link = { g: guildId, t: "recovery-test-token", w: wsUrl, c: "recovery-install-id" };
	await page.goto(`/browser-source.html#${new URLSearchParams(link)}`);
	await expect.poll(() => bot.joined.length).toBe(1);
	const [first] = bot.joined as [WebSocketRoute];
	// One jump: stepping would time out the page's checks of its local server, which also reconnect.
	await page.clock.fastForward(40_000);
	first.send(JSON.stringify({ type: "PING" }));
	await expect.poll(() => bot.pongs).toBe(1);
	expect(bot.joined).toHaveLength(1);
	await page.clock.fastForward(50_000);
	await expect.poll(() => bot.joined.length).toBe(2);
	expect(bot.closed.has(first)).toBe(true);
});
