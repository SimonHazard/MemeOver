import { expect, type Page, test } from "@playwright/test";

const smallWindow = { width: 800, height: 560 };
const readyGuild = "111111111111111111";
const fixtureGuild = "123456789012345678";

function local(page: Page, key: string) {
	return page.evaluate((storageKey) => localStorage.getItem(storageKey), key);
}

function savedConnection(page: Page) {
	return page.evaluate(
		() => JSON.parse(localStorage.getItem("test-store:settings.json") ?? "{}").settings,
	);
}

// The fixture keeps Discord sign-in off, as the official bot does until it is enabled.
async function offerDiscord(page: Page, extra: Record<string, string> = {}) {
	await page.addInitScript(
		(entries) => {
			if (sessionStorage.getItem("test-discord-seeded")) return;
			sessionStorage.setItem("test-discord-seeded", "1");
			for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
		},
		{ "test-discord-status": "available", ...extra },
	);
}

async function nativeProgress(
	page: Page,
	payload: { requestId: string; stage: string; error?: string },
) {
	await page.evaluate(
		(result) =>
			(
				window as unknown as { testEmit: (name: string, payload: unknown) => Promise<void> }
			).testEmit("discord-login-progress", result),
		payload,
	);
}

function setupCode(guildId: string, token: string) {
	return `memeover://setup?guild_id=${guildId}&token=${token}&ws_url=wss%3A%2F%2Fbot.memeover.app%2Fws`;
}

async function releaseDiscordConnection(page: Page) {
	await page.evaluate(async () => {
		(
			window as unknown as { testDiscordReleaseConnection: () => void }
		).testDiscordReleaseConnection();
		// Let the IPC continuation run before inspecting the saved settings.
		await new Promise((resolve) => setTimeout(resolve, 0));
	});
}

/** The summary button reads Change while folded and Close while open. */
function editorToggle(page: Page) {
	return page.getByRole("button", { name: /^(Change|Close|Changer|Fermer)$/ });
}

/** Opens the folded connection editor on a dashboard with a saved connection. */
async function openEditor(page: Page) {
	const toggle = editorToggle(page);
	await expect(toggle).toHaveAttribute("aria-expanded", "false");
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-expanded", "true");
	return toggle;
}

async function loginRequest(page: Page, button: string) {
	await page.getByRole("button", { name: button, exact: true }).click();
	await expect.poll(() => local(page, "test-discord-request")).not.toBeNull();
	return (await local(page, "test-discord-request")) ?? "";
}

test.use({ viewport: smallWindow });

test("the French dashboard keeps the code draft and reconnects with a renewed server token", async ({
	page,
}) => {
	await offerDiscord(page, { lang: "fr" });
	await page.goto("/test/browser/settings.html");
	const toggle = await openEditor(page);
	// A saved classic connection opens on the setup code tab.
	const codeTab = page.getByRole("tab", { name: "Code de configuration" });
	const discordTab = page.getByRole("tab", { name: "Avec Discord" });
	await expect(codeTab).toHaveAttribute("aria-selected", "true");
	await page.locator("#connection-code").fill("brouillon de code");
	await expect(page.getByText(/^Code non reconnu/)).toBeVisible();

	await discordTab.click();
	await expect(
		page.getByRole("heading", { name: "L’expérience complète avec Discord" }),
	).toBeVisible();
	await page.getByRole("button", { name: "Continuer avec Discord", exact: true }).focus();
	await page.keyboard.press("Enter");
	await expect.poll(() => local(page, "test-discord-request")).not.toBeNull();
	const requestId = (await local(page, "test-discord-request")) ?? "";
	await nativeProgress(page, { requestId, stage: "browser_opened" });
	await expect(page.getByText(/Autorisez l’accès dans votre navigateur/)).toBeVisible();
	await nativeProgress(page, { requestId, stage: "returned" });

	await expect(page.getByText("Example User", { exact: true })).toBeVisible();
	const servers = page.getByRole("list", { name: "Serveurs du bot officiel" });
	await expect(servers.getByRole("listitem")).toHaveCount(4);
	const manager = servers.getByRole("listitem").filter({ hasText: "Manager Server" });
	const member = servers.getByRole("listitem").filter({ hasText: "Member Server" });
	await expect(manager.getByText(/Lancez \/memeover setup dans ce serveur/)).toBeVisible();
	await expect(manager.getByRole("button", { name: "Copier la commande" })).toBeVisible();
	await expect(member.getByText(/Demandez à une personne disposant du droit/)).toBeVisible();
	await expect(member.getByRole("button")).toHaveCount(0);
	await expect(servers.getByText("Actuel", { exact: true })).toBeHidden();
	expect(await local(page, "test-discord-connect-request")).toBeNull();

	// Choosing a server saves it and folds the editor into its summary.
	await page.getByRole("button", { name: "Connecter à Ready Server", exact: true }).click();
	await expect.poll(async () => (await savedConnection(page)).guildId).toBe(readyGuild);
	await expect.poll(() => local(page, "test-overlay-reloads")).toBe("1");
	await expect(toggle).toHaveAttribute("aria-expanded", "false");
	// Focus leaves the folded server list for the summary button instead of falling to the page.
	await expect(toggle).toBeFocused();
	await expect(page.getByText("Ready Server", { exact: true }).first()).toBeVisible();
	await expect(page.getByText("Serveur choisi avec Discord", { exact: true })).toBeVisible();

	await toggle.click();
	const ready = servers.getByRole("listitem").filter({ hasText: /^RSReady Server/ });
	await expect(ready.getByText("Actuel", { exact: true })).toBeVisible();
	await codeTab.click();
	await expect(page.locator("#connection-code")).toHaveValue("brouillon de code");
	await discordTab.click();

	await page.evaluate(() =>
		localStorage.setItem("test-discord-guild-token", "renewed-guild-token"),
	);
	await page.getByRole("button", { name: "Reconnecter à Ready Server", exact: true }).click();
	await expect.poll(async () => (await savedConnection(page)).token).toBe("renewed-guild-token");
	await expect.poll(() => local(page, "test-overlay-reloads")).toBe("2");
	expect(Object.keys(await savedConnection(page))).not.toContain("discordSession");
	expect(JSON.stringify(await savedConnection(page))).not.toContain("discord-fixture-account");

	// A folded editor takes its fields out of reach, leaving the history next.
	await toggle.focus();
	await expect(toggle).toHaveAttribute("aria-expanded", "false");
	await page.keyboard.press("Tab");
	await expect(page.getByRole("button", { name: "Réglages de l'historique" })).toBeFocused();

	await page.reload();
	await expect(page.getByText("Ready Server", { exact: true }).first()).toBeVisible();
	// A connection chosen from the server list reopens on the list.
	await openEditor(page);
	await expect(discordTab).toHaveAttribute("aria-selected", "true");
	await expect(ready.getByText("Actuel", { exact: true })).toBeVisible();
});

test("the English assistant leads with Discord and finishes after choosing a server", async ({
	page,
}) => {
	await offerDiscord(page);
	await page.goto("/test/browser/settings.html?onboarding");
	await page.getByRole("button", { name: "Next", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "The full experience, with Discord" }),
	).toBeVisible();
	const next = page.getByRole("button", { name: "Next", exact: true });
	await expect(next).toBeHidden();
	await page.getByRole("tab", { name: "Setup code" }).click();
	await expect(page.locator("#connection-code")).toBeVisible();
	await expect(next).toBeDisabled();
	await page.getByRole("switch", { name: "Expert mode", exact: true }).click();
	await expect(page.getByLabel("Server ID", { exact: true })).toBeVisible();
	await page.getByRole("tab", { name: "With Discord" }).click();
	await expect(next).toBeHidden();

	// Going back abandons a sign-in that is still waiting on the browser.
	const abandoned = await loginRequest(page, "Continue with Discord");
	await page.getByRole("button", { name: "Back", exact: true }).click();
	await expect.poll(() => local(page, "test-discord-cancelled")).toBe(abandoned);
	await page.getByRole("button", { name: "Next", exact: true }).click();
	await page.evaluate(() => localStorage.removeItem("test-discord-request"));

	const requestId = await loginRequest(page, "Continue with Discord");
	await nativeProgress(page, { requestId, stage: "returned" });
	// Wait for the server list to expand before WebKit scrolls the target into view.
	const servers = page.getByRole("list", { name: "Servers on the official bot" });
	await expect(servers.getByRole("listitem").last()).toHaveCSS("opacity", "1");
	const connect = servers.getByRole("button", { name: "Connect to Ready Server", exact: true });
	await expect(connect).toBeInViewport({ ratio: 1 });
	await connect.click();
	await expect.poll(() => local(page, "test-discord-connect-request")).toBe(readyGuild);
	await page.getByRole("button", { name: "Get started" }).click();
	await expect(page.getByText("Server picked with Discord", { exact: true })).toBeVisible();
	await openEditor(page);
	await expect(
		page.getByRole("button", { name: "Reconnect to Ready Server", exact: true }),
	).toBeVisible();
	await expect.poll(async () => (await savedConnection(page)).guildId).toBe(readyGuild);
	expect(await local(page, "test-overlay-reloads")).toBe("1");
});

test("leaving the Discord tab or saving a setup code discards a late native return", async ({
	page,
}) => {
	await offerDiscord(page);
	await page.goto("/test/browser/settings.html");
	await openEditor(page);
	const discordTab = page.getByRole("tab", { name: "With Discord" });
	const codeTab = page.getByRole("tab", { name: "Setup code" });
	await discordTab.click();
	const first = await loginRequest(page, "Continue with Discord");
	await page.getByRole("button", { name: "Cancel sign-in" }).click();
	await expect.poll(() => local(page, "test-discord-cancelled")).toBe(first);
	await nativeProgress(page, { requestId: first, stage: "returned" });

	await page.evaluate(() => localStorage.removeItem("test-discord-request"));
	const second = await loginRequest(page, "Continue with Discord");
	await codeTab.click();
	await expect.poll(() => local(page, "test-discord-cancelled")).toBe(second);
	await page.locator("#connection-code").fill(setupCode(fixtureGuild, "pasted-test-token"));
	await page.getByRole("button", { name: "Save & connect", exact: true }).click();
	await nativeProgress(page, { requestId: second, stage: "returned" });

	await expect.poll(async () => (await savedConnection(page)).token).toBe("pasted-test-token");
	expect(await local(page, "test-discord-signed-in")).toBeNull();
	// Only the classic save reached the overlay.
	await expect.poll(() => local(page, "test-overlay-reloads")).toBe("1");
	await openEditor(page);
	await discordTab.click();
	await expect(page.getByRole("button", { name: "Continue with Discord" })).toBeVisible();
});

test("the dashboard can retry outages, handles expiry, refreshes an empty list and signs out", async ({
	page,
}) => {
	// The panel was offered on an earlier visit, so an outage is reported instead of hidden.
	await offerDiscord(page, {
		"discord-login-offered": "1",
		"test-discord-status-error": "service_unavailable",
	});
	await page.goto("/test/browser/settings.html");
	await openEditor(page);
	await expect(page.locator("#connection-code")).toBeVisible();
	await page.getByRole("tab", { name: "With Discord" }).click();
	await expect(
		page.getByRole("alert").filter({ hasText: "Could not reach Discord sign-in" }),
	).toBeVisible();
	await page.evaluate(() => localStorage.removeItem("test-discord-status-error"));
	await page.getByRole("button", { name: "Try again" }).click();
	const requestId = await loginRequest(page, "Continue with Discord");
	await nativeProgress(page, { requestId, stage: "failed", error: "expired" });
	await expect(
		page.getByRole("alert").filter({ hasText: "sign-in attempt expired" }),
	).toBeVisible();

	await page.evaluate(() => {
		localStorage.removeItem("test-discord-request");
		localStorage.setItem("test-discord-empty", "1");
	});
	const retry = await loginRequest(page, "Continue with Discord");
	await nativeProgress(page, { requestId: retry, stage: "returned" });
	await expect(
		page.getByText("You have no servers in common with the official MemeOver bot."),
	).toBeVisible();
	await page.evaluate(() => localStorage.removeItem("test-discord-empty"));
	await page.getByRole("button", { name: "Refresh servers" }).click();
	const connect = page.getByRole("button", { name: "Connect to Ready Server", exact: true });
	await expect(connect).toBeEnabled();
	await page.evaluate((id) => localStorage.setItem("test-discord-absent", id), readyGuild);
	await page.getByRole("button", { name: "Refresh servers" }).click();
	await expect(connect).toBeHidden();
	await expect(
		page.getByRole("button", { name: "Connect to Second Ready Server", exact: true }),
	).toBeEnabled();
	await page.evaluate(() => localStorage.removeItem("test-discord-absent"));
	await page.getByRole("button", { name: "Refresh servers" }).click();
	await expect(connect).toBeEnabled();
	expect(await local(page, "test-discord-connect-request")).toBeNull();
	await page.getByRole("button", { name: "Unlink Discord" }).click();
	await expect(page.getByRole("button", { name: "Continue with Discord" })).toBeVisible();
	expect(await local(page, "test-discord-signed-in")).toBeNull();

	await page.evaluate(() => {
		localStorage.setItem("test-discord-signed-in", "1");
		localStorage.setItem("test-discord-guilds-error", "session_expired");
	});
	await page.reload();
	await openEditor(page);
	await page.getByRole("tab", { name: "With Discord" }).click();
	await expect(page.getByRole("alert").filter({ hasText: "session has expired" })).toBeVisible();
	await expect(page.getByRole("button", { name: "Continue with Discord" })).toBeEnabled();
	expect(await local(page, "test-discord-signed-in")).toBeNull();

	// Once the bot stops offering sign-in, the tabs leave and the setup code stays.
	await page.evaluate(() => {
		localStorage.removeItem("test-discord-guilds-error");
		localStorage.setItem("test-discord-status", "disabled");
	});
	await page.reload();
	await openEditor(page);
	await expect(page.locator("#connection-code")).toBeVisible();
	await expect(page.getByRole("tablist")).toBeHidden();
	await expect.poll(() => local(page, "discord-login-offered")).toBeNull();
});

test("the red unlink button stays in the Discord tab and keeps the saved overlay connection", async ({
	page,
}) => {
	await offerDiscord(page, {
		"test-discord-signed-in": "1",
		"connection-method": "discord",
		"test-discord-logout-error": "service_unavailable",
	});
	await page.goto("/test/browser/settings.html");
	const unlinkButton = { name: "Unlink Discord", exact: true };
	await expect(page.locator(".memo-club-poster").getByRole("button", unlinkButton)).toHaveCount(0);
	const toggle = await openEditor(page);
	await page.getByRole("tab", { name: "Setup code" }).click();
	await expect(page.getByRole("button", unlinkButton)).toBeHidden();

	await page.getByRole("tab", { name: "With Discord" }).click();
	// The outgoing form must take no space even before its exit transition ends.
	expect(
		await page
			.locator("#connection-code")
			.evaluate((input) => input.getBoundingClientRect().height),
	).toBe(0);
	const panel = page.getByRole("tabpanel", { name: "With Discord" });
	const unlink = panel.getByRole("button", unlinkButton);
	await expect(unlink).toBeEnabled();
	await expect(unlink).toHaveAttribute("data-variant", "destructive");
	const before = await savedConnection(page);

	await unlink.click();
	await expect(panel.getByRole("alert")).toBeVisible();
	expect(await local(page, "test-discord-signed-in")).toBe("1");

	await page.evaluate(() => localStorage.removeItem("test-discord-logout-error"));
	await unlink.focus();
	await page.keyboard.press("Enter");
	await expect(page.getByText(/Discord account unlinked/)).toBeVisible();
	await expect(unlink).toBeHidden();
	await expect(toggle).toHaveAttribute("aria-expanded", "true");
	await expect(page.getByRole("tab", { name: "With Discord" })).toBeFocused();
	await expect(panel.getByRole("button", { name: "Continue with Discord" })).toBeEnabled();
	expect(await local(page, "test-discord-signed-in")).toBeNull();
	expect(await savedConnection(page)).toEqual(before);
	expect(await local(page, "test-overlay-reloads")).toBeNull();
});

const connectedToReady = {
	"test-discord-signed-in": "1",
	"test-store:settings.json": JSON.stringify({
		settings: { guildId: readyGuild, token: "test-only-token" },
	}),
};

/** Leaves the dashboard and comes back while the bot holds one of its two answers. */
async function returnToDashboard(page: Page, held: "status" | "guilds") {
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
	await expect(page.locator(".memo-club-name")).toHaveCount(0);
	await page.evaluate((answer) => {
		localStorage.removeItem("test-discord-defer-status");
		localStorage.removeItem("test-discord-defer-guilds");
		localStorage.setItem(`test-discord-defer-${answer}`, "1");
	}, held);
	const asked = `test-discord-${held === "status" ? "status-checks" : "guilds-calls"}`;
	const before = Number(await local(page, asked));
	await page.getByRole("button", { name: "Dashboard", exact: true }).click();
	await expect.poll(async () => Number(await local(page, asked))).toBeGreaterThan(before);
}

async function releaseDiscordAnswer(page: Page, held: "Status" | "Guilds") {
	await page.evaluate(async (answer) => {
		(window as unknown as Record<string, () => void>)[`testDiscordRelease${answer}`]();
		// Let the IPC continuation run before inspecting the page.
		await new Promise((resolve) => setTimeout(resolve, 50));
	}, held);
}

test("the first opening shows a skeleton until the Discord server name loads", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await offerDiscord(page, { ...connectedToReady, "test-discord-defer-status": "1" });
	await page.goto("/test/browser/settings.html");
	const name = page.locator(".memo-club-name");
	const skeleton = name.locator('[data-slot="skeleton"]');
	await expect(skeleton).toBeVisible();
	await expect(skeleton).toHaveCSS("animation-name", "none");
	await releaseDiscordAnswer(page, "Status");
	await expect(skeleton).toBeHidden();
	await expect(name).toHaveText("Ready Server");
});

for (const { answer, seed, shown, next } of [
	{ answer: "is the same", seed: {}, shown: "Ready Server", next: "Ready Server" },
	{
		answer: "has a new name",
		seed: { "test-discord-ready-name": "Renamed Server" },
		shown: "Renamed Server",
		next: "Renamed Server",
	},
	{
		answer: "no longer has the server",
		seed: { "test-discord-absent": readyGuild },
		shown: "Configured server",
		next: null,
	},
	{
		answer: "is an expired session",
		seed: { "test-discord-guilds-error": "session_expired" },
		shown: "Configured server",
		next: null,
	},
	{
		answer: "is an outage",
		seed: { "test-discord-guilds-error": "service_unavailable" },
		shown: "Configured server",
		next: "Ready Server",
	},
] as const) {
	test(`returning to the dashboard keeps the server name until the list answers, when it ${answer}`, async ({
		page,
	}) => {
		await offerDiscord(page, connectedToReady);
		await page.goto("/test/browser/settings.html");
		const name = page.locator(".memo-club-name");
		const skeleton = name.locator('[data-slot="skeleton"]');
		const poster = page.locator(".memo-club-poster");
		await expect(name).toHaveText("Ready Server");

		await returnToDashboard(page, "guilds");
		await expect(name).toHaveText("Ready Server");
		await expect(skeleton).toHaveCount(0);
		await expect(page.getByText("Loading server name…")).toHaveCount(0);
		const height = (await poster.boundingBox())?.height;

		await page.evaluate((entries) => {
			for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
		}, seed);
		await releaseDiscordAnswer(page, "Guilds");
		await expect(name).toHaveText(shown);
		if (shown !== "Configured server") {
			expect((await poster.boundingBox())?.height).toBe(height);
		}

		await returnToDashboard(page, "status");
		if (next) await expect(name).toHaveText(next);
		else await expect(skeleton).toBeVisible();
	});
}

test("a saved server name never follows another connection or a sign-out", async ({ page }) => {
	await offerDiscord(page, { ...connectedToReady, "connection-method": "discord" });
	await page.goto("/test/browser/settings.html");
	const name = page.locator(".memo-club-name");
	const skeleton = name.locator('[data-slot="skeleton"]');
	await expect(name).toHaveText("Ready Server");

	// Another server picked in the list.
	await openEditor(page);
	await page.getByRole("button", { name: "Connect to Second Ready Server", exact: true }).click();
	await expect(name).toHaveText("Second Ready Server");
	await returnToDashboard(page, "status");
	await expect(name).toHaveText("Second Ready Server");
	await releaseDiscordAnswer(page, "Status");

	// A setup code for a server outside the list.
	await openEditor(page);
	await page.getByRole("tab", { name: "Setup code" }).click();
	await page.locator("#connection-code").fill(setupCode(fixtureGuild, "pasted-test-token"));
	await page.getByRole("button", { name: "Save & connect", exact: true }).click();
	await expect(name).toHaveText("Configured server");
	await returnToDashboard(page, "status");
	await expect(skeleton).toBeVisible();
	await releaseDiscordAnswer(page, "Status");

	// Back on a listed server, then signed out.
	await openEditor(page);
	await page.getByRole("tab", { name: "With Discord" }).click();
	await page.getByRole("button", { name: "Connect to Ready Server", exact: true }).click();
	await expect(name).toHaveText("Ready Server");
	await openEditor(page);
	await page.getByRole("button", { name: "Unlink Discord", exact: true }).click();
	await expect(name).toHaveText("Configured server");
	await returnToDashboard(page, "status");
	await expect(skeleton).toBeVisible();
});

test("a self-hosted bot in the same server does not take the saved name", async ({ page }) => {
	await offerDiscord(page, connectedToReady);
	await page.goto("/test/browser/settings.html");
	const name = page.locator(".memo-club-name");
	await expect(name).toHaveText("Ready Server");
	await expect.poll(() => local(page, "connected-server-name")).toContain("Ready Server");
	await page.evaluate((guildId) => {
		localStorage.setItem(
			"test-store:settings.json",
			JSON.stringify({
				settings: { guildId, wsUrl: "wss://self-hosted.example/ws", token: "test-only-token" },
			}),
		);
	}, readyGuild);
	await page.reload();
	await expect(
		page.getByText("Self-hosted bot at self-hosted.example", { exact: true }),
	).toBeVisible();
	await expect(name).toHaveText("Configured server");
});

test("a self-hosted connection reaches the official bot only when asked and preselects nothing", async ({
	page,
}) => {
	await page.addInitScript((guildId) => {
		if (sessionStorage.getItem("test-self-hosted-seeded")) return;
		sessionStorage.setItem("test-self-hosted-seeded", "1");
		localStorage.setItem(
			"test-store:settings.json",
			JSON.stringify({
				settings: { guildId, wsUrl: "wss://self-hosted.example/ws", token: "test-only-token" },
			}),
		);
		// A session and an earlier offer must not trigger a request on their own.
		localStorage.setItem("discord-login-offered", "1");
	}, readyGuild);
	await page.goto("/test/browser/settings.html");
	await expect(
		page.getByText("Self-hosted bot at self-hosted.example", { exact: true }),
	).toBeVisible();
	await openEditor(page);
	const ask = page.getByRole("tab", { name: "With Discord" });
	await expect(ask).toBeVisible();
	await expect(page.getByRole("tab", { name: "Setup code" })).toHaveAttribute(
		"aria-selected",
		"true",
	);
	expect(await local(page, "test-discord-status-checks")).toBeNull();

	await ask.click();
	await expect(page.getByText(/Discord sign-in is currently unavailable/)).toBeVisible();
	await page.evaluate(() => localStorage.setItem("test-discord-signed-in", "1"));
	await page.getByRole("button", { name: "Try again" }).click();

	// The official server shares its ID with the self-hosted one and is still not the current one.
	await expect(
		page.getByRole("button", { name: "Connect to Ready Server", exact: true }),
	).toBeEnabled();
	await expect(page.getByText("Current", { exact: true })).toBeHidden();
	expect(await local(page, "test-discord-connect-request")).toBeNull();
});

test("the waiting indicator and the editor chevron hold still with reduced motion", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await offerDiscord(page);
	await page.goto("/test/browser/settings.html");
	const chevron = page.locator(".disclosure-chevron");
	await expect(chevron).toHaveCSS("transition-property", "rotate");
	await openEditor(page);
	await page.getByRole("tab", { name: "With Discord" }).click();
	const requestId = await loginRequest(page, "Continue with Discord");
	await nativeProgress(page, { requestId, stage: "browser_opened" });
	const block = page.locator(".discord-wait > span").first();
	await expect(block).toHaveCSS("animation-name", "discord-wait");
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(block).toHaveCSS("animation-name", "none");
	await expect(chevron).toHaveCSS("transition-duration", "0s");
});

for (const exit of ["switch to setup code", "close the card"] as const) {
	test(`a late server answer is ignored after you ${exit}`, async ({ page }) => {
		await offerDiscord(page, {
			"test-discord-signed-in": "1",
			"test-discord-defer-connection": "1",
		});
		await page.goto("/test/browser/settings.html");
		await expect.poll(() => local(page, "test-discord-status-checks")).toBe("1");
		const toggle = await openEditor(page);
		const discordTab = page.getByRole("tab", { name: "With Discord" });
		const codeTab = page.getByRole("tab", { name: "Setup code" });
		const connect = page.getByRole("button", { name: "Connect to Ready Server", exact: true });
		await discordTab.click();
		await connect.click();
		await expect.poll(() => local(page, "test-discord-connect-request")).toBe(readyGuild);
		const original = await savedConnection(page);
		if (exit === "close the card") {
			await toggle.press("Enter");
			await expect(toggle).toHaveAttribute("aria-expanded", "false");
		} else {
			await codeTab.press("Enter");
			await expect(codeTab).toHaveAttribute("aria-selected", "true");
		}

		await releaseDiscordConnection(page);
		expect(await savedConnection(page)).toEqual(original);
		expect(await local(page, "connection-method")).toBeNull();
		expect(await local(page, "test-overlay-reloads")).toBeNull();

		if (exit === "close the card") {
			await openEditor(page);
			await expect(codeTab).toHaveAttribute("aria-selected", "true");
		}
		await discordTab.click();
		await expect(connect).toBeEnabled();
		expect(await local(page, "test-discord-status-checks")).toBe("1");
	});
}

test("the method tabs and card close wait for an already-started Discord settings save", async ({
	page,
}) => {
	await offerDiscord(page, { "test-discord-signed-in": "1" });
	await page.goto("/test/browser/settings.html");
	const toggle = await openEditor(page);
	const discordTab = page.getByRole("tab", { name: "With Discord" });
	const codeTab = page.getByRole("tab", { name: "Setup code" });
	await discordTab.click();
	await page.evaluate(() => localStorage.setItem("test-defer-settings-save", "1"));
	await page.getByRole("button", { name: "Connect to Ready Server", exact: true }).click();
	await expect.poll(() => local(page, "test-settings-save-pending")).toBe("1");
	await expect(toggle).toBeDisabled();
	await expect(codeTab).toBeDisabled();
	await expect(discordTab).toHaveAttribute("aria-selected", "true");
	await page.evaluate(() =>
		(window as unknown as { testSettingsReleaseSave: () => void }).testSettingsReleaseSave(),
	);
	await expect(toggle).toHaveAttribute("aria-expanded", "false");
	await expect(toggle).toBeEnabled();
	await expect(toggle).toBeFocused();
	await expect.poll(async () => (await savedConnection(page)).guildId).toBe(readyGuild);
});

test("first-run setup can retry Discord after an initial outage", async ({ page }) => {
	await offerDiscord(page, { "test-discord-status-error": "service_unavailable" });
	await page.goto("/test/browser/settings.html?onboarding");
	await page.getByRole("button", { name: "Next", exact: true }).click();
	await expect(page.locator("#connection-code")).toBeVisible();
	await page.getByRole("tab", { name: "With Discord" }).click();
	await expect(
		page.getByRole("alert").filter({ hasText: "Could not reach Discord sign-in" }),
	).toBeVisible();
	await page.evaluate(() => localStorage.removeItem("test-discord-status-error"));
	await page.getByRole("button", { name: "Try again" }).click();
	await expect(page.getByRole("button", { name: "Continue with Discord" })).toBeEnabled();
	expect(await local(page, "test-discord-status-checks")).toBe("2");
});

test("a late Discord availability check keeps the active setup code in onboarding", async ({
	page,
}) => {
	await offerDiscord(page, { "test-discord-defer-status": "1" });
	await page.goto("/test/browser/settings.html?onboarding");
	const next = page.getByRole("button", { name: "Next", exact: true });
	await next.click();
	const code = page.locator("#connection-code");
	const draft = setupCode(readyGuild, "fixture-setup-token");
	await code.fill(draft);
	await page.evaluate(() =>
		(window as unknown as { testDiscordReleaseStatus: () => void }).testDiscordReleaseStatus(),
	);
	await expect(page.getByRole("tab", { name: "Setup code" })).toHaveAttribute(
		"aria-selected",
		"true",
	);
	await expect(code).toBeFocused();
	await expect(code).toHaveValue(draft);
	await next.click();
	await expect(page.getByRole("button", { name: "Get started" })).toBeVisible();
	expect((await savedConnection(page)).guildId).toBe(readyGuild);
});

test("closing the card while Discord availability is loading keeps the probe", async ({ page }) => {
	await offerDiscord(page, { "test-discord-defer-status": "1" });
	await page.goto("/test/browser/settings.html");
	await expect.poll(() => local(page, "test-discord-status-checks")).toBe("1");
	const toggle = await openEditor(page);
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-expanded", "false");
	await page.evaluate(() =>
		(window as unknown as { testDiscordReleaseStatus: () => void }).testDiscordReleaseStatus(),
	);
	await openEditor(page);
	await expect(page.getByRole("tab", { name: "With Discord" })).toBeVisible();
	expect(await local(page, "test-discord-status-checks")).toBe("1");
});

for (const explicitAddress of [false, true]) {
	test(`a code ${explicitAddress ? "with" : "without"} an address after a Discord save`, async ({
		page,
	}) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
		const selfHosted = "wss://self-hosted.example/ws";
		const explicit = "wss://another-bot.example:8443/ws";
		const official = "wss://bot.memeover.app/ws";
		await offerDiscord(page, {
			"test-discord-signed-in": "1",
			"test-store:settings.json": JSON.stringify({
				settings: { wsUrl: selfHosted, guildId: fixtureGuild, token: "initial-test-token" },
			}),
		});
		await page.goto("/test/browser/settings.html");
		await openEditor(page);
		const expert = page.getByRole("switch", { name: "Expert mode", exact: true });
		await expert.press("Space");
		await expect(expert).not.toBeChecked();
		const code = page.locator("#connection-code");
		const draft = `memeover://setup?guild_id=${fixtureGuild}&token=self-hosted-test-token${explicitAddress ? `&ws_url=${encodeURIComponent(explicit)}` : ""}`;
		const address = page.getByText(
			`Bot address: ${explicitAddress ? "another-bot.example:8443" : "self-hosted.example"}`,
			{ exact: true },
		);
		await code.fill(draft);
		await expect(address).toBeVisible();
		await page.getByRole("tab", { name: "With Discord" }).click();
		await page.getByRole("button", { name: "Connect to Ready Server", exact: true }).click();
		await expect(page.getByText("Server picked with Discord", { exact: true })).toBeVisible();
		await openEditor(page);
		await page.getByRole("tab", { name: "Setup code" }).click();
		await expect(code).toHaveValue(draft);
		const submit = page.getByRole("button", { name: "Save & connect", exact: true });

		if (explicitAddress) {
			await expect(address).toBeVisible();
			await expect(submit).toBeEnabled();
			await code.press("Enter");
			await expect.poll(async () => (await savedConnection(page)).wsUrl).toBe(explicit);
			expect((await savedConnection(page)).token).toBe("self-hosted-test-token");
		} else {
			await expect(code).toHaveAccessibleDescription(
				"The bot address changed. Clear this field, then paste a code for bot.memeover.app.",
			);
			await expect(code).toHaveAttribute("aria-invalid", "true");
			await expect(submit).toBeDisabled();
			await code.press("Enter");
			const newCode = `memeover://setup?guild_id=${readyGuild}&token=official-renewed-test-token`;
			await code.fill(newCode);
			await expect(submit).toBeDisabled();
			await code.press("Enter");
			expect((await savedConnection(page)).token).toBe("first-guild-token");
			expect((await savedConnection(page)).wsUrl).toBe(official);
			await code.clear();
			await code.fill(newCode);
			await expect(page.getByText("Bot address: bot.memeover.app")).toBeVisible();
			await expect(submit).toBeEnabled();
			await code.press("Enter");
			await expect
				.poll(async () => (await savedConnection(page)).token)
				.toBe("official-renewed-test-token");
			expect((await savedConnection(page)).wsUrl).toBe(official);
		}
	});
}

test("leaving the dashboard while a server answer is in flight preserves the saved connection", async ({
	page,
}) => {
	await offerDiscord(page, {
		"test-discord-signed-in": "1",
		"test-discord-defer-connection": "1",
	});
	await page.goto("/test/browser/settings.html");
	const original = await savedConnection(page);
	await openEditor(page);
	await page.getByRole("tab", { name: "With Discord" }).click();
	await page.getByRole("button", { name: "Connect to Ready Server", exact: true }).click();
	await expect.poll(() => local(page, "test-discord-connect-request")).toBe(readyGuild);
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	// The route loads lazily: release the answer only once the dashboard has gone.
	await expect(page.locator('[data-overlay-section="placement"]')).toBeVisible();
	await releaseDiscordConnection(page);
	await page.getByRole("button", { name: "Dashboard", exact: true }).click();
	await openEditor(page);
	await page.getByRole("tab", { name: "With Discord" }).click();
	await expect(
		page.getByRole("button", { name: "Connect to Ready Server", exact: true }),
	).toBeEnabled();
	expect(await savedConnection(page)).toEqual(original);
	expect(await local(page, "test-overlay-reloads")).toBeNull();
});

test("the connection method pill follows clicks and keyboard activation", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await offerDiscord(page, { lang: "fr" });
	await page.goto("/test/browser/settings.html");
	await openEditor(page);

	const tablist = page.getByRole("tablist", { name: "Méthode de connexion" });
	const discordTab = tablist.getByRole("tab", { name: "Avec Discord", exact: true });
	const codeTab = tablist.getByRole("tab", { name: "Code de configuration", exact: true });
	const pill = tablist.locator(".memo-connection-method-pill");

	const expectPillAligned = () =>
		expect
			.poll(() =>
				tablist.evaluate((element) => {
					const active = element.querySelector('[aria-selected="true"]')?.getBoundingClientRect();
					const pills = element.querySelectorAll(".memo-connection-method-pill");
					if (!active || pills.length !== 1) return false;
					const rect = pills[0].getBoundingClientRect();
					return (
						Math.abs(active.x - rect.x) < 1 &&
						Math.abs(active.y - rect.y) < 1 &&
						Math.abs(active.width - rect.width) < 1 &&
						Math.abs(active.height - rect.height) < 1
					);
				}),
			)
			.toBe(true);

	await expect(codeTab).toHaveAttribute("aria-selected", "true");
	await expect(pill).toHaveCount(1);
	await expectPillAligned();

	// Manual activation: arrow keys move focus without moving the selected tab until Enter.
	await codeTab.focus();
	await page.keyboard.press("ArrowLeft");
	await expect(discordTab).toBeFocused();
	await expect(codeTab).toHaveAttribute("aria-selected", "true");
	await page.keyboard.press("Enter");
	await expect(discordTab).toHaveAttribute("aria-selected", "true");
	await expectPillAligned();

	// Rapid switches stay aligned without leaving the pill stranded.
	await codeTab.click();
	await discordTab.click();
	await codeTab.click();
	await expect(codeTab).toHaveAttribute("aria-selected", "true");
	await expectPillAligned();
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(codeTab).toHaveCSS("transition-duration", "0s");
});

for (const locale of [
	{
		lang: "en",
		notice:
			"The official bot’s address changed. Your previous Discord session is no longer used. Sign in with Discord again.",
		discordTab: "With Discord",
		continueButton: "Continue with Discord",
		unlinkButton: "Unlink Discord",
	},
] as const) {
	test(`shows a targeted ${locale.lang.toUpperCase()} notice only for a legacy official Discord session`, async ({
		page,
	}) => {
		await offerDiscord(page, {
			lang: locale.lang,
			"connection-method": "discord",
			"test-discord-status": "legacy_session",
		});
		await page.goto("/test/browser/settings.html");
		await openEditor(page);
		await expect(page.getByRole("tab", { name: locale.discordTab })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		const notice = page.getByRole("status").filter({ hasText: locale.notice });
		await expect(notice).toBeVisible();
		// Never calls the guild endpoint with an unvalidated/legacy session.
		expect(await local(page, "test-discord-guilds-calls")).toBeNull();

		const requestId = await loginRequest(page, locale.continueButton);
		await nativeProgress(page, { requestId, stage: "browser_opened" });
		await expect(notice).toBeHidden();
		await nativeProgress(page, { requestId, stage: "returned" });
		await expect(page.getByText("Example User", { exact: true })).toBeVisible();
		await expect(notice).toBeHidden();

		// Once replaced by a fresh session, unlinking does not show the legacy notice again.
		await page.getByRole("button", { name: locale.unlinkButton, exact: true }).click();
		await expect(
			page.getByRole("button", { name: locale.continueButton, exact: true }),
		).toBeVisible();
		await expect(notice).toBeHidden();
	});
}
