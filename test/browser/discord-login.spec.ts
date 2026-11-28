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

async function loginRequest(page: Page, button: string) {
	await page.getByRole("button", { name: button, exact: true }).click();
	await expect.poll(() => local(page, "test-discord-request")).not.toBeNull();
	return (await local(page, "test-discord-request")) ?? "";
}

test.use({ viewport: smallWindow });

test("with sign-in off the dashboard shows the classic form alone", async ({ page }) => {
	await page.goto("/test/browser/settings.html");
	await expect(page.getByRole("button", { name: "Save & connect", exact: true })).toBeVisible();
	await expect.poll(() => local(page, "test-discord-status-checks")).not.toBeNull();
	await expect(page.getByRole("button", { name: "Continue with Discord" })).toBeHidden();
	await expect(page.getByRole("button", { name: /Classic connection/ })).toBeHidden();
	await expect(page.locator("#connection-code")).toBeVisible();
	expect(await local(page, "discord-login-offered")).toBeNull();
});

test("the French dashboard keeps the classic draft and reconnects with a renewed server token", async ({
	page,
}) => {
	await offerDiscord(page, { lang: "fr" });
	await page.goto("/test/browser/settings.html");
	await expect(
		page.getByRole("heading", { name: "Choisissez votre serveur avec Discord" }),
	).toBeVisible();
	// A saved classic connection keeps its form open under the Discord panel.
	const classic = page.getByRole("button", { name: /Connexion classique/ });
	await expect(classic).toHaveAttribute("aria-expanded", "true");
	await page.locator("#connection-code").fill("brouillon de code");
	await page.locator("#guildId").fill("123456789012345679");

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

	await page.getByRole("button", { name: "Connecter à Ready Server", exact: true }).click();
	await expect.poll(async () => (await savedConnection(page)).guildId).toBe(readyGuild);
	await expect.poll(() => local(page, "test-overlay-reloads")).toBe("1");
	const ready = servers.getByRole("listitem").filter({ hasText: /^RSReady Server/ });
	await expect(ready.getByText("Actuel", { exact: true })).toBeVisible();
	await expect(page.locator("#connection-code")).toHaveValue("brouillon de code");
	await expect(page.locator("#guildId")).toHaveValue("123456789012345679");

	await page.evaluate(() =>
		localStorage.setItem("test-discord-guild-token", "renewed-guild-token"),
	);
	await page.getByRole("button", { name: "Reconnecter à Ready Server", exact: true }).click();
	await expect.poll(async () => (await savedConnection(page)).token).toBe("renewed-guild-token");
	await expect.poll(() => local(page, "test-overlay-reloads")).toBe("2");
	expect(Object.keys(await savedConnection(page))).not.toContain("discordSession");
	expect(JSON.stringify(await savedConnection(page))).not.toContain("discord-fixture-account");

	// Folding the classic form keeps its draft and takes its fields out of reach.
	await classic.focus();
	await page.keyboard.press("Enter");
	await expect(classic).toHaveAttribute("aria-expanded", "false");
	await expect(page.locator("#connection-code")).toBeHidden();
	await page.keyboard.press("Tab");
	await expect(page.getByRole("switch", { name: "Lancer au démarrage" })).toBeFocused();
	await classic.click();
	await expect(page.locator("#connection-code")).toHaveValue("brouillon de code");

	await page.reload();
	await expect(page.getByText("Example User", { exact: true })).toBeVisible();
	await expect(ready.getByText("Actuel", { exact: true })).toBeVisible();
	// A connection chosen from the server list opens on the list, with the classic form folded.
	await expect(classic).toHaveAttribute("aria-expanded", "false");
	await expect(page.locator("#connection-code")).toBeHidden();
});

test("the English assistant leads with Discord and finishes after choosing a server", async ({
	page,
}) => {
	await offerDiscord(page);
	await page.goto("/test/browser/settings.html?onboarding");
	await page.getByRole("button", { name: "Next", exact: true }).click();
	await expect(page.getByRole("heading", { name: "Pick your server with Discord" })).toBeVisible();
	const next = page.getByRole("button", { name: "Next", exact: true });
	const classic = page.getByRole("button", { name: /Classic connection/ });
	await expect(next).toBeHidden();
	await classic.click();
	await expect(page.getByLabel("Server ID", { exact: true })).toBeVisible();
	await expect(next).toBeVisible();
	await classic.click();
	await expect(next).toBeHidden();

	// Going back abandons a sign-in that is still waiting on the browser.
	const abandoned = await loginRequest(page, "Continue with Discord");
	await page.getByRole("button", { name: "Back", exact: true }).click();
	await expect.poll(() => local(page, "test-discord-cancelled")).toBe(abandoned);
	await page.getByRole("button", { name: "Next", exact: true }).click();
	await page.evaluate(() => localStorage.removeItem("test-discord-request"));

	const requestId = await loginRequest(page, "Continue with Discord");
	await nativeProgress(page, { requestId, stage: "returned" });
	await page.getByRole("button", { name: "Connect to Ready Server", exact: true }).click();
	await page.getByRole("button", { name: "Get started" }).click();
	await expect(
		page.getByRole("button", { name: "Reconnect to Ready Server", exact: true }),
	).toBeVisible();
	await expect(classic).toHaveAttribute("aria-expanded", "false");
	await expect.poll(async () => (await savedConnection(page)).guildId).toBe(readyGuild);
	expect(await local(page, "test-overlay-reloads")).toBe("1");
});

test("cancelling sign-in or saving the classic form discards a late native return", async ({
	page,
}) => {
	await offerDiscord(page);
	await page.goto("/test/browser/settings.html");
	await page.locator("#connection-code").fill("draft setup code");
	const first = await loginRequest(page, "Continue with Discord");
	await page.getByRole("button", { name: "Cancel sign-in" }).click();
	await expect.poll(() => local(page, "test-discord-cancelled")).toBe(first);
	await nativeProgress(page, { requestId: first, stage: "returned" });

	await page.evaluate(() => localStorage.removeItem("test-discord-request"));
	const second = await loginRequest(page, "Continue with Discord");
	await page.getByRole("button", { name: "Save & connect", exact: true }).click();
	await expect.poll(() => local(page, "test-discord-cancelled")).toBe(second);
	await nativeProgress(page, { requestId: second, stage: "returned" });

	await expect(page.locator("#connection-code")).toHaveValue("draft setup code");
	await expect(page.getByRole("button", { name: "Continue with Discord" })).toBeVisible();
	expect(await local(page, "test-discord-signed-in")).toBeNull();
	// Only the classic save reached the overlay.
	await expect.poll(() => local(page, "test-overlay-reloads")).toBe("1");
	expect((await savedConnection(page)).guildId).toBe(fixtureGuild);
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
	await expect(
		page.getByRole("alert").filter({ hasText: "Could not reach Discord sign-in" }),
	).toBeVisible();
	await expect(page.getByRole("button", { name: "Save & connect", exact: true })).toBeVisible();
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
	await page.getByRole("button", { name: "Sign out" }).click();
	await expect(page.getByRole("button", { name: "Continue with Discord" })).toBeVisible();
	expect(await local(page, "test-discord-signed-in")).toBeNull();

	await page.evaluate(() => {
		localStorage.setItem("test-discord-signed-in", "1");
		localStorage.setItem("test-discord-guilds-error", "session_expired");
	});
	await page.reload();
	await expect(page.getByRole("alert").filter({ hasText: "session has expired" })).toBeVisible();
	await expect(page.getByRole("button", { name: "Continue with Discord" })).toBeEnabled();
	expect(await local(page, "test-discord-signed-in")).toBeNull();

	// Once the bot stops offering sign-in, the panel leaves and the classic form stays.
	await page.evaluate(() => {
		localStorage.removeItem("test-discord-guilds-error");
		localStorage.setItem("test-discord-status", "disabled");
	});
	await page.reload();
	await expect(page.getByRole("button", { name: "Save & connect", exact: true })).toBeVisible();
	await expect(page.getByRole("button", { name: "Continue with Discord" })).toBeHidden();
	await expect.poll(() => local(page, "discord-login-offered")).toBeNull();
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
	const ask = page.getByRole("button", { name: "Use the official MemeOver bot with Discord" });
	await expect(ask).toBeVisible();
	await expect(page.getByRole("button", { name: "Save & connect", exact: true })).toBeVisible();
	await expect(page.getByRole("button", { name: /Classic connection/ })).toBeHidden();
	expect(await local(page, "test-discord-status-checks")).toBeNull();

	await ask.click();
	await expect(page.getByText(/Discord sign-in is currently unavailable/)).toBeVisible();
	await expect(page.getByRole("button", { name: "Save & connect", exact: true })).toBeVisible();
	await page.evaluate(() => localStorage.setItem("test-discord-signed-in", "1"));
	await page.getByRole("button", { name: "Try again" }).click();

	// The official server shares its ID with the self-hosted one and is still not the current one.
	await expect(
		page.getByRole("button", { name: "Connect to Ready Server", exact: true }),
	).toBeEnabled();
	await expect(page.getByText("Current", { exact: true })).toBeHidden();
	expect(await local(page, "test-discord-connect-request")).toBeNull();
});

test("the waiting indicator and the classic chevron hold still with reduced motion", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await offerDiscord(page);
	await page.goto("/test/browser/settings.html");
	const chevron = page.locator(".discord-classic-chevron");
	await expect(chevron).toHaveCSS("transition-property", "rotate");
	const requestId = await loginRequest(page, "Continue with Discord");
	await nativeProgress(page, { requestId, stage: "browser_opened" });
	const block = page.locator(".discord-wait > span").first();
	await expect(block).toHaveCSS("animation-name", "discord-wait");
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(block).toHaveCSS("animation-name", "none");
	await expect(chevron).toHaveCSS("transition-duration", "0s");
	await expect(page.getByText(/Approve access in your browser/)).toBeVisible();
	// The panel still changes state without motion.
	await nativeProgress(page, { requestId, stage: "returned" });
	await expect(
		page.getByRole("button", { name: "Connect to Ready Server", exact: true }),
	).toBeVisible();
});

test("saving the classic form while a server answer is in flight keeps the classic connection", async ({
	page,
}) => {
	await offerDiscord(page, {
		"test-discord-signed-in": "1",
		"test-discord-defer-connection": "1",
	});
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Connect to Ready Server", exact: true }).click();
	await expect.poll(() => local(page, "test-discord-connect-request")).toBe(readyGuild);
	await page.getByRole("button", { name: "Save & connect", exact: true }).click();
	await expect.poll(() => local(page, "test-overlay-reloads")).toBe("1");
	await page.evaluate(() =>
		(
			window as unknown as { testDiscordReleaseConnection: () => void }
		).testDiscordReleaseConnection(),
	);
	await expect(
		page.getByRole("button", { name: "Connect to Ready Server", exact: true }),
	).toBeEnabled();
	expect((await savedConnection(page)).guildId).toBe(fixtureGuild);
	expect(await local(page, "test-overlay-reloads")).toBe("1");
	expect(await local(page, "connection-method")).toBeNull();
});

test("leaving the dashboard while a server answer is in flight preserves the saved connection", async ({
	page,
}) => {
	await offerDiscord(page, {
		"test-discord-signed-in": "1",
		"test-discord-defer-connection": "1",
	});
	await page.goto("/test/browser/settings.html");
	const original = await savedConnection(page);
	await page.getByRole("button", { name: "Connect to Ready Server", exact: true }).click();
	await expect.poll(() => local(page, "test-discord-connect-request")).toBe(readyGuild);
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	// The route loads lazily: release the answer only once the dashboard has gone.
	await expect(page.locator('[data-slot="slider"]').first()).toBeVisible();
	await page.evaluate(() =>
		(
			window as unknown as { testDiscordReleaseConnection: () => void }
		).testDiscordReleaseConnection(),
	);
	await page.getByRole("button", { name: "Dashboard", exact: true }).click();
	await expect(
		page.getByRole("button", { name: "Connect to Ready Server", exact: true }),
	).toBeEnabled();
	expect(await savedConnection(page)).toEqual(original);
	expect(await local(page, "test-overlay-reloads")).toBeNull();
});
