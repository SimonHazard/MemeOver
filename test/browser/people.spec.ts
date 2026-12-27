import { expect, type Page, test, type WebSocketRoute } from "@playwright/test";
import { CURRENT_SCHEMA_VERSION, DEFAULT_SETTINGS } from "../../app/src/shared/types";
import { type DesktopStubWindow, installDesktopStub } from "./desktop-stub";

const server = "123456789012345678";
// Expired items would otherwise be removed before a test can open them.
const testSettings = { ...DEFAULT_SETTINGS, historyAutoPurge: false };
const people = [
	{ id: "2", name: "Sam", avatar_url: "" },
	{ id: "1", name: "Me", avatar_url: "" },
	{ id: "3", name: "Alex", avatar_url: "" },
];
const ready = { status: "ready", selfId: "1", people, guests: 2 };
const now = Date.now();
const common = { author_id: "9", author_username: "Original author", author_avatar_url: "" };
const history = [
	{
		...common,
		type: "MEDIA",
		media_type: "gif",
		media_url: "https://media.tenor.com/a.gif",
		width: 10,
		height: 20,
		text: "caption",
		guild_id: "another-server",
		message_id: "gif",
	},
	{
		...common,
		type: "MEDIA",
		media_type: "image",
		media_url: "https://cdn.discordapp.com/attachments/1/2/a.png?ex=1&is=1&hm=1",
		message_id: "expired",
	},
	{ ...common, author_username: "Friend", type: "TEXT", text: "hi", direct: true, message_id: "d" },
].map((item) => ({ ...item, queueId: item.message_id, timestamp: now, recordedAt: now }));

function local(page: Page, key: string) {
	return page.evaluate((name) => localStorage.getItem(name), key);
}
async function mutedIds(page: Page): Promise<string[]> {
	const store = JSON.parse((await local(page, "test-store:settings.json")) ?? "{}");
	return (store.settings.mutedAuthors ?? []).map((author: { id: string }) => author.id);
}
async function emit(page: Page, event: string, payload: unknown) {
	await page.evaluate(
		([name, value]) =>
			(
				window as unknown as { testEmit: (name: unknown, value: unknown) => Promise<void> }
			).testEmit(name, value),
		[event, payload],
	);
}

/** A dashboard connected to a bot that lists people, unless `features` says otherwise. */
async function openDashboard(
	page: Page,
	state: unknown,
	{ features = ["people"], seed = {} as Record<string, string> } = {},
) {
	await page.addInitScript(
		({ items, entries, settings, server }) => {
			if (sessionStorage.getItem("test-seeded")) return;
			sessionStorage.setItem("test-seeded", "1");
			localStorage.setItem("test-store:history.json", JSON.stringify({ history: items }));
			localStorage.setItem("test-discord-status", "available");
			localStorage.setItem(
				"test-store:settings.json",
				JSON.stringify({
					settings: { ...settings, guildId: server, token: "test-only-token" },
				}),
			);
			for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
		},
		{ items: history, entries: seed, settings: testSettings, server },
	);
	await page.goto("/test/browser/settings.html");
	await expect(page.getByRole("button", { name: /^(Replay|Rejouer)$/ })).toBeVisible();
	await emit(page, "ws-features-changed", features);
	await emit(page, "people-changed", state);
	await emit(page, "ws-status-changed", "connected");
}

test.use({ viewport: { width: 960, height: 700 }, reducedMotion: "reduce" });

test("the list names everyone and hides one person for this device only", async ({ page }) => {
	await openDashboard(page, ready);
	const list = page.getByRole("list", { name: "People connected" });
	await expect(list.getByRole("listitem")).toHaveText([/Me.*You/, /Alex/, /Sam/]);
	await expect(page.getByText("+ 2 people without Discord")).toBeVisible();
	await expect(list.getByRole("button")).toHaveCount(2);

	await list.getByRole("button", { name: "Hide Sam for you only" }).click();
	await expect(list.getByText("MemeOvers hidden")).toBeVisible();
	expect(await mutedIds(page)).toEqual(["2"]);
	await page.getByRole("button", { name: "Undo" }).click();
	await expect(list.getByText("MemeOvers hidden")).toBeHidden();

	await list.getByRole("button", { name: "Hide Alex for you only" }).focus();
	await page.keyboard.press("Enter");
	await expect.poll(() => mutedIds(page)).toEqual(["3"]);
	// The same button brings the person back, so it keeps the focus.
	const show = list.getByRole("button", { name: "Show Alex again" });
	await expect(show).toBeFocused();
	await page.keyboard.press("Enter");
	await expect.poll(() => mutedIds(page)).toEqual([]);

	await emit(page, "people-changed", { ...ready, people: [people[1]], guests: 0 });
	await expect(list.getByRole("listitem")).toHaveCount(1);
	await expect(page.getByText("Nobody else is connected with Discord right now.")).toBeVisible();
	expect(await local(page, "test-discord-sends")).toBeNull();
});

test("a history item goes to the people picked, on the server connected now", async ({ page }) => {
	await openDashboard(page, ready);
	const trigger = page.getByRole("button", { name: "Send to…" });
	await trigger.focus();
	await page.keyboard.press("Enter");
	const popover = page.getByRole("dialog", { name: "Send to one person" });
	const recipients = popover.getByRole("listitem");
	await expect(recipients).toHaveText([/Alex/, /Sam/]);
	await recipients.nth(0).getByRole("button").click();
	await expect(recipients.nth(0)).toContainText("Sent");
	await expect(popover.getByRole("status")).toHaveText("Sent to Alex.");
	// A second press on someone who has it already sends nothing.
	await recipients.nth(0).getByRole("button").press("Enter");

	await page.evaluate(() => localStorage.setItem("test-discord-send-error", "recipient_offline"));
	await recipients.nth(1).getByRole("button").click();
	await expect(popover.getByRole("alert")).toHaveText("Sam is no longer online.");
	await expect(recipients.nth(1).getByRole("button")).toHaveText(/Send$/);
	await expect(recipients.nth(0)).toContainText("Sent");
	const sends = JSON.parse((await local(page, "test-discord-sends")) ?? "[]");
	expect(sends).toEqual(
		["3", "2"].map((recipient) => ({
			guildId: server,
			meme: {
				type: "MEDIA",
				recipient,
				media_url: "https://media.tenor.com/a.gif",
				media_type: "gif",
				width: 10,
				height: 20,
				text: "caption",
			},
		})),
	);

	await page.keyboard.press("Escape");
	await expect(popover).toBeHidden();
	await expect(trigger).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(recipients.nth(0).getByRole("button")).toHaveText(/Send$/);
	await expect(popover.getByRole("alert")).toBeHidden();
});

test("an expired link cannot be sent, and a private send says so in history", async ({ page }) => {
	await openDashboard(page, ready);
	const frames = page.locator(".memo-film-frame");
	await frames.nth(1).click();
	await expect(page.getByRole("button", { name: "Send to…" })).toBeDisabled();
	await expect(page.getByText("Just for you", { exact: true })).toBeHidden();
	await frames.nth(2).click();
	await expect(page.getByText("Just for you", { exact: true })).toBeVisible();
	await expect(page.getByRole("button", { name: "Send to…" })).toBeEnabled();
});

test("signing in from history opens the list without choosing the server again", async ({
	page,
}) => {
	await openDashboard(page, { status: "signed_out" });
	await expect(
		page.getByRole("heading", { name: "The full experience, with Discord" }),
	).toBeVisible();
	await page.getByRole("button", { name: "Send to…" }).click();
	const popover = page.getByRole("dialog", { name: "Send to one person" });
	await popover.getByRole("button", { name: "Continue with Discord" }).click();
	await expect(popover).toBeHidden();
	await expect(page.getByRole("button", { name: "Cancel sign-in" })).toBeVisible();
	const first = await local(page, "test-discord-request");
	await emit(page, "discord-login-progress", {
		requestId: first,
		stage: "failed",
		error: "access_denied",
	});
	await expect(
		page.getByRole("alert").filter({ hasText: /denied|declined|refused/i }),
	).toBeVisible();

	await page.getByRole("button", { name: "Continue with Discord" }).click();
	await expect.poll(() => local(page, "test-discord-request")).not.toBe(first);
	const requestId = await local(page, "test-discord-request");
	await emit(page, "discord-login-progress", { requestId, stage: "returned" });
	await expect(page.getByRole("heading", { name: "People connected" })).toBeVisible();
	await emit(page, "people-changed", ready);
	await expect(page.getByRole("list", { name: "People connected" })).toBeVisible();
	await expect(page.getByRole("button", { name: "Change", exact: true })).toHaveAttribute(
		"aria-expanded",
		"false",
	);
	expect(await local(page, "test-overlay-reloads")).toBeNull();
});

test("a session that ended elsewhere brings the sign-in back", async ({ page }) => {
	await openDashboard(page, ready, { seed: { "test-discord-signed-in": "1" } });
	await expect(page.getByRole("list", { name: "People connected" })).toBeVisible();
	await page.evaluate(() => localStorage.removeItem("test-discord-signed-in"));
	await emit(page, "people-changed", { status: "signed_out" });
	await expect(page.getByRole("button", { name: "Continue with Discord" })).toBeVisible();
});

test("a bot without the list leaves the dashboard as it was", async ({ page }) => {
	await openDashboard(page, null, { features: [] });
	await expect(page.locator(".memo-club-people")).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Send to…" })).toHaveCount(0);

	await emit(page, "ws-features-changed", ["people"]);
	await expect(page.getByRole("heading", { name: "People connected" })).toBeVisible();
	await emit(page, "people-changed", { status: "unavailable" });
	await expect(page.getByText("The list is unavailable right now.")).toBeVisible();
	await emit(page, "ws-status-changed", "disconnected");
	await expect(page.locator(".memo-club-people")).toHaveCount(0);
});

for (const width of [320, 800, 1440]) {
	test(`a crowd with long names stays inside the card at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 700 });
		const crowd = Array.from({ length: 100 }, (_, index) => ({
			id: String(index),
			name: `${"LongNameWithoutSpaces".repeat(3)} ${index}`,
			avatar_url: "",
		}));
		await openDashboard(
			page,
			{ status: "ready", selfId: "0", people: crowd, guests: 1183 },
			{ seed: { lang: "fr" } },
		);
		const list = page.getByRole("list", { name: "Personnes connectées" });
		await expect(list.getByRole("listitem")).toHaveCount(100);
		await expect(page.getByText("La liste s’arrête à 100 personnes.")).toBeVisible();
		const box = await list.boundingBox();
		expect(box?.height).toBeLessThanOrEqual(240);
		await page.getByRole("button", { name: "Envoyer à…" }).click();
		const popover = page.getByRole("dialog", { name: "Envoyer à une personne" });
		await expect(popover).toBeInViewport({ ratio: 1 });
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
		).toBeLessThanOrEqual(0);
	});
}

test("the overlay names its own connection and reports the list to Settings", async ({ page }) => {
	const sockets: WebSocketRoute[] = [];
	await page.routeWebSocket(DEFAULT_SETTINGS.wsUrl, (socket) => {
		sockets.push(socket);
		socket.onMessage((data) => {
			if (JSON.parse(String(data)).type !== "JOIN") return;
			const ack = { type: "JOIN_ACK", guild_id: server, success: true, features: ["people"] };
			socket.send(JSON.stringify({ ...ack, connection_id: `connection-${sockets.length}` }));
		});
	});
	await installDesktopStub(page, {
		...testSettings,
		schemaVersion: CURRENT_SCHEMA_VERSION,
		guildId: server,
		token: "test-only-token",
	});
	await page.addInitScript(() => {
		const native = (
			window as unknown as {
				__TAURI_INTERNALS__: { invoke: (command: string, args: unknown) => Promise<unknown> };
			}
		).__TAURI_INTERNALS__;
		const { invoke } = native;
		native.invoke = async (command, args) => {
			const result = await invoke(command, args);
			if (command !== "discord_login_presence") return result;
			if (!sessionStorage.getItem("test-session")) throw "session_expired";
			return { id: "1" };
		};
	});
	const calls = () =>
		page.evaluate(() => {
			const { desktopInvoked } = window as unknown as DesktopStubWindow;
			const presence = desktopInvoked
				.filter(({ command }) => command === "discord_login_presence")
				.map(({ args }) => args);
			const reported = desktopInvoked
				.filter(({ args }) => args?.event === "people-changed")
				.map(({ args }) => args.payload);
			return { presence, reported, people: reported[reported.length - 1] };
		});
	const socket = () => sockets[sockets.length - 1];
	await page.goto("/overlay.html");
	await expect.poll(async () => (await calls()).people).toEqual({ status: "signed_out" });
	// React's StrictMode mounts the overlay twice in development: only the live socket is named.
	const { presence } = await calls();
	expect(presence[presence.length - 1]).toEqual({
		guildId: server,
		connectionId: `connection-${sockets.length}`,
	});

	await page.evaluate(() => {
		sessionStorage.setItem("test-session", "1");
		(window as unknown as DesktopStubWindow).desktopEmit("discord-session-changed");
	});
	socket().send(JSON.stringify({ type: "PEOPLE_UPDATE", guild_id: server, people, guests: 2 }));
	await expect.poll(async () => (await calls()).people).toEqual(ready);

	// Settings asks again each time its window opens: Rust keeps no names.
	const before = (await calls()).reported.length;
	await page.evaluate(() =>
		(window as unknown as DesktopStubWindow).desktopEmit("request-queue-snapshot"),
	);
	await expect.poll(async () => (await calls()).reported.length).toBe(before + 1);
	expect((await calls()).people).toEqual(ready);

	await socket().close();
	await expect.poll(async () => (await calls()).reported).toContain(null);
});
