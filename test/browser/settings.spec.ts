import { expect, type Page, test } from "@playwright/test";
import { expectSampleHeight } from "./preview";

async function overlay(page: Page) {
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	const closedSections = page.locator('[data-overlay-section][aria-expanded="false"]');
	await expect(closedSections).toHaveCount(8);
	for (let index = 0; index < 8; index++) await closedSections.first().click();
	await expect(page.locator('[data-slot="slider"]').first()).toBeVisible();
}
async function settings(page: Page) {
	return page.evaluate(
		() => JSON.parse(localStorage.getItem("test-store:settings.json") ?? "{}").settings,
	);
}
test.beforeEach(async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (e) => errors.push(e.message));
	await page.exposeFunction("assertNoUiErrors", () => expect(errors).toEqual([]));
});
test.afterEach(async ({ page }) => {
	await page.evaluate(() =>
		(window as unknown as { assertNoUiErrors: () => Promise<void> }).assertNoUiErrors(),
	);
});

test("all settings sliders support pointer, keyboard, bounds and persistence", async ({ page }) => {
	// Thirty sliders, each with some forty browser steps, outlast the default limit on a CI runner.
	test.slow();
	await overlay(page);
	// Enable the background controls and unfold their accordions.
	const switches = page.getByRole("switch");
	for (const sw of await switches.all())
		if ((await sw.getAttribute("aria-checked")) === "false") await sw.click();
	for (const trigger of await page.locator('[data-slot="accordion-trigger"]').all())
		await trigger.click();
	const sliders = page.locator('[data-slot="slider"]');
	await expect(sliders).toHaveCount(30);
	for (const slider of await sliders.all()) {
		const input = slider.locator('input[type="range"]');
		await slider.scrollIntoViewIfNeeded();
		const min = Number(await input.getAttribute("min")),
			max = Number(await input.getAttribute("max")),
			step = Number(await input.getAttribute("step"));
		await input.focus();
		await page.keyboard.press("Home");
		await expect(input).toHaveValue(String(min));
		const box = await slider.locator('[data-slot="slider-control"]').boundingBox();
		if (!box) throw new Error("Slider control has no bounding box");
		await page.mouse.click(box.x + box.width * 0.7, box.y + box.height / 2);
		const clicked = Number(await input.inputValue());
		expect(clicked).toBeGreaterThan(min);
		const thumb = await slider.locator('[data-slot="slider-thumb"]').boundingBox();
		if (!thumb) throw new Error("Slider thumb has no bounding box");
		await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2, { steps: 8 });
		await page.mouse.up();
		const dragged = Number(await input.inputValue());
		expect(dragged).toBeLessThan(clicked);
		await input.focus();
		await page.keyboard.press("ArrowRight");
		await expect(input).toHaveValue(String(Math.min(max, dragged + step)));
		await page.keyboard.press("End");
		await expect(input).toHaveValue(String(max));
	}
	await page.getByRole("button", { name: "Save", exact: true }).first().click();
	await expect.poll(async () => (await settings(page)).mediaSize).toBe(90);
	await page.reload();
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	await expect(page.locator('[data-slot="slider"] input').first()).toHaveValue("90");
});

test("switches, select, text inputs, toggles, color controls and save", async ({ page }) => {
	await overlay(page);
	for (const sw of await page.getByRole("switch").all()) {
		const old = await sw.getAttribute("aria-checked");
		await sw.click();
		await expect(sw).toHaveAttribute("aria-checked", old === "true" ? "false" : "true");
		await sw.focus();
		await page.keyboard.press("Space");
		await expect(sw).toHaveAttribute("aria-checked", old ?? "");
	}
	const select = page.locator('[data-slot="select-trigger"]').first();
	await select.click();
	const options = page.getByRole("option");
	await expect(options.first()).toBeVisible();
	const label = (await options.nth(1).textContent()) ?? "";
	await options.nth(1).click();
	await expect(select).toContainText(label.trim());
	for (const name of ["Bottom right", "On the media, middle", "Square (1:1)"]) {
		const item = page.getByRole("button", { name, exact: true }).first();
		await item.click();
		await expect(item).toHaveAttribute("aria-pressed", "true");
	}
	const sticker = page.getByRole("button", { name: "Stickers", exact: true });
	await sticker.click();
	await expect(sticker).toHaveAttribute("aria-pressed", "false");
	const textSize = page.getByRole("spinbutton", { name: "Text size", exact: true });
	await textSize.fill("32");
	await textSize.blur();
	const red = page
		.getByRole("group", { name: "Text color", exact: true })
		.getByRole("button", { name: "Red", exact: true });
	await red.click();
	await expect(red).toHaveAttribute("aria-pressed", "true");
	await page.getByRole("button", { name: "Save", exact: true }).first().click();
	await expect.poll(async () => (await settings(page)).textColor).toBe("#ef4444");
	expect((await settings(page)).textSize).toBe(32);
});

test("a size can be typed digit by digit, emptied and corrected", async ({ page }) => {
	await overlay(page);
	for (const [name, typed, tooSmall, max] of [
		["Text size", "36", "5", "96"],
		["Emoji size", "10", "1", "12"],
	]) {
		const box = page.getByRole("spinbutton", { name, exact: true });
		const slider = page.getByRole("slider", { name, exact: true });
		await box.click();
		await box.press("ControlOrMeta+a");
		await box.press("Backspace");
		await expect(box).toHaveValue("");
		await box.pressSequentially(typed);
		await expect(box).toHaveValue(typed);
		// The slider and the preview follow before leaving the box.
		await expect(slider).toHaveValue(typed);
		await box.press("ControlOrMeta+a");
		await box.pressSequentially("200");
		await expect(box).toHaveValue("200");
		await box.blur();
		await expect(box).toHaveValue(max);
		await box.fill(tooSmall);
		await box.press("Enter");
		await expect(box).toHaveValue(name === "Text size" ? "12" : "3");
		await box.fill(typed);
		await box.blur();
	}
	await page.getByRole("button", { name: "Save", exact: true }).first().click();
	await expect.poll(async () => (await settings(page)).textSize).toBe(36);
	expect((await settings(page)).floatingReactionSize).toBe(10);
});

test("unsaved dialog supports stay, escape, discard, save and failed save", async ({ page }) => {
	await overlay(page);
	const slider = page.locator('[data-slot="slider"] input').first();
	await slider.focus();
	await page.keyboard.press("ArrowLeft");
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	const dialog = page.getByRole("dialog");
	await expect(dialog).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	await dialog.getByRole("button", { name: "Keep editing" }).click();
	await expect(dialog).toBeHidden();
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	await dialog.getByRole("button", { name: /discard/i }).click();
	await expect(dialog).toBeHidden();
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	await slider.focus();
	await page.keyboard.press("ArrowLeft");
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	await page.evaluate(() => localStorage.setItem("test-fail-save", "1"));
	const save = dialog.getByRole("button", { name: "Save and continue" });
	await save.click();
	// The dialog also stays visible while the first write is still pending.
	await expect(page.getByText("Failed to save settings", { exact: true })).toBeVisible();
	await expect(dialog).toBeVisible();
	await expect(save).toBeEnabled();
	await page.evaluate(() => localStorage.removeItem("test-fail-save"));
	await save.click();
	await expect(page.getByText("Settings saved!", { exact: true })).toBeVisible();
	await expect(dialog).toBeHidden();
	await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
});

/** Simulates the native close button or tray. `isTauri` mounts the page's own close listener. */
async function closeSettings(page: Page): Promise<string[]> {
	return page.evaluate(() =>
		(window as unknown as { testCloseSettings: () => Promise<string[]> }).testCloseSettings(),
	);
}

test("closing with unsaved edits brings the confirmation to the front", async ({ page }) => {
	await page.addInitScript(() => Object.assign(window, { isTauri: true }));
	await overlay(page);
	await page.locator('[data-slot="slider"] input').first().focus();
	await page.keyboard.press("ArrowLeft");
	expect(await closeSettings(page)).toEqual(["unminimize", "show", "set_focus"]);
	await page
		.getByRole("dialog")
		.getByRole("button", { name: /discard/i })
		.click();
	await expect(page.getByRole("dialog")).toBeHidden();
	expect(await closeSettings(page)).toEqual(["destroy"]);
});

test("closing keeps the page while Twitch waits for the browser step", async ({ page }) => {
	await page.addInitScript(() => Object.assign(window, { isTauri: true }));
	await page.route("https://id.twitch.tv/oauth2/device", (route) =>
		route.fulfill({
			json: {
				device_code: "test-device",
				user_code: "TESTCODE",
				verification_uri: "https://www.twitch.tv/activate",
				expires_in: 1800,
				interval: 60,
			},
		}),
	);
	await streamTab(page);
	expect(await closeSettings(page)).toEqual(["destroy"]);
	await page.getByRole("button", { name: "Connect Twitch", exact: true }).click();
	await expect(page.getByText("TESTCODE", { exact: true })).toBeVisible();
	expect(await closeSettings(page)).toEqual(["hide"]);
	const cancel = page.getByRole("button", { name: "Cancel", exact: true });
	// The previous step fades out with its own Cancel button.
	await expect(cancel).toHaveCount(1);
	await cancel.click();
	await expect(page.getByRole("button", { name: "Connect Twitch", exact: true })).toBeVisible();
	expect(await closeSettings(page)).toEqual(["destroy"]);
});

test("Twitch keeps its code when no browser opens, and says when it asks for a new sign-in", async ({
	page,
}) => {
	await page.addInitScript(() => localStorage.setItem("test-fail-open-url", "1"));
	await page.route("https://id.twitch.tv/oauth2/device", (route) =>
		route.fulfill({
			json: {
				device_code: "test-device",
				user_code: "TESTCODE",
				verification_uri: "https://www.twitch.tv/activate?device-code=TESTCODE",
				expires_in: 1800,
				interval: 60,
			},
		}),
	);
	await streamTab(page);
	await page.getByRole("button", { name: "Connect Twitch", exact: true }).click();
	await expect(page.getByText(/Go to www\.twitch\.tv\/activate and enter the code/)).toBeVisible();
	await expect(page.getByText("TESTCODE", { exact: true })).toBeVisible();
	const cancel = page.getByRole("button", { name: "Cancel", exact: true });
	// The previous step fades out with its own Cancel button.
	await expect(cancel).toHaveCount(1);
	await cancel.click();

	await page.evaluate(() =>
		(window as unknown as { testEmit: (name: string, payload: unknown) => void }).testEmit(
			"twitch-status-changed",
			"reauth_required",
		),
	);
	await expect(page.getByText("Reconnect your Twitch account to continue.")).toBeVisible();
	await expect(page.getByRole("button", { name: "Connect Twitch", exact: true })).toBeVisible();
});

test("a failed update download is not reported as a failed check", async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem("test-update-available", "1"));
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	await page.getByRole("button", { name: "Check for updates", exact: true }).click();
	await page.getByRole("button", { name: "Download & Install", exact: true }).click();
	await expect(page.getByText("The download did not finish", { exact: true })).toBeVisible();
	await expect(page.getByText("Error while checking for updates")).toHaveCount(0);
});

test("closing keeps the page during a server action or once the wizard has input", async ({
	page,
}) => {
	await page.addInitScript(() => {
		Object.assign(window, { isTauri: true });
		localStorage.setItem("test-dedicated-server-installed", "1");
	});
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Dedicated server", exact: true }).click();
	const start = page.getByRole("button", { name: "Start", exact: true });
	await expect(start).toBeEnabled();
	// The folder is filled in from the native status here, which is not user input.
	await expect(page.locator('input[value="/test/server"]')).toBeVisible();
	expect(await closeSettings(page)).toEqual(["destroy"]);

	await start.click();
	await expect(start).toBeDisabled();
	expect(await closeSettings(page)).toEqual(["hide"]);
	await page.evaluate(() =>
		(window as unknown as { testFinishServerStart: () => void }).testFinishServerStart(),
	);
	await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeEnabled();
	await expect.poll(() => closeSettings(page)).toEqual(["destroy"]);

	await page.locator('input[type="password"]').first().fill("typed-token");
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	expect(await closeSettings(page)).toEqual(["hide"]);
});

test("closing keeps a connection being entered on the dashboard", async ({ page }) => {
	await page.addInitScript(() => Object.assign(window, { isTauri: true }));
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Change", exact: true }).click();
	const code = page.locator("#connection-code");
	await expect(code).toBeVisible();
	expect(await closeSettings(page)).toEqual(["destroy"]);
	await code.fill("half-typed");
	expect(await closeSettings(page)).toEqual(["hide"]);
	await code.fill("");
	expect(await closeSettings(page)).toEqual(["destroy"]);
});

test("closing keeps the first-run wizard once it has started", async ({ page }) => {
	await page.addInitScript(() => Object.assign(window, { isTauri: true }));
	await page.goto("/test/browser/settings.html?onboarding");
	await expect(page.getByRole("progressbar", { name: "Step 1 of 3" })).toBeVisible();
	expect(await closeSettings(page)).toEqual(["destroy"]);
	await page.getByRole("button", { name: "Next", exact: true }).click();
	await expect(page.getByRole("progressbar", { name: "Step 2 of 3" })).toBeVisible();
	expect(await closeSettings(page)).toEqual(["hide"]);
});

for (const { lang, title, notice, connect, enable } of [
	{
		lang: "en",
		title: "Twitch integration is in alpha",
		notice: "This experimental integration may change or be removed at any time.",
		connect: "Connect Twitch",
		enable: "Show Twitch events on the overlay",
	},
]) {
	test(`Twitch explains its alpha status before connection and activation (${lang})`, async ({
		page,
	}) => {
		await page.route("https://api.twitch.tv/helix/channel_points/custom_rewards?*", (route) =>
			route.fulfill({ json: { data: [] } }),
		);
		await page.addInitScript((locale) => localStorage.setItem("lang", locale), lang);
		await page.goto("/test/browser/settings.html");
		const stream = page.getByRole("button", { name: "Stream", exact: true });
		const alpha = page.getByRole("note").filter({ hasText: title });
		await stream.click();
		await expect(alpha).toBeVisible();
		await expect(page.getByRole("button", { name: connect })).toHaveAccessibleDescription(
			`${title} ${notice}`,
		);

		await page.evaluate(() => {
			const sessionId = crypto.randomUUID();
			localStorage.setItem(
				"test-store:twitch.json",
				JSON.stringify({
					sessionId,
					[`auth:${sessionId}`]: {
						login: "test_streamer",
						userId: "123",
						accessToken: "test-access",
						refreshToken: "test-refresh",
						expiresAt: Date.now() + 3_600_000,
						scopes: [],
					},
				}),
			);
		});
		await page.reload();
		await stream.click();
		await expect(alpha).toBeVisible();
		const events = page.getByRole("switch", { name: enable });
		await expect(events).not.toBeChecked();
		await expect(events).toHaveAccessibleDescription(`${title} ${notice}`);
	});
}

test("navigation, language, theme, history and dashboard controls", async ({ page }) => {
	await page.goto("/test/browser/settings.html");
	const tabs = page.getByRole("navigation").getByRole("button");
	await expect(tabs).toHaveText(["Dashboard", "Overlay", "Stream", "Dedicated server", "Settings"]);
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	await page.getByRole("button", { name: "Français", exact: true }).click();
	await expect(tabs).toHaveText([
		"Tableau de bord",
		"Overlay",
		"Stream",
		"Serveur dédié",
		"Paramètres",
	]);
	await page.getByRole("button", { name: "English", exact: true }).click();
	await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
	const theme = page.getByRole("button", { name: /theme/i }).first();
	const before = await page.locator("html").getAttribute("class");
	await theme.click();
	await expect.poll(() => page.locator("html").getAttribute("class")).not.toBe(before);
});

test("stream tab lists the known problems", async ({ page }) => {
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Stream", exact: true }).click();
	for (const heading of [
		"Memes do not appear on stream",
		"Memes do not appear on your screen",
		"Meme sound comes with all your other sounds",
		"MemeOver's sound is hard to isolate",
	]) {
		await expect(page.getByRole("heading", { name: heading })).toBeVisible();
	}
});

test("settings tabs fit the minimum window width in French", async ({ page }) => {
	await page.setViewportSize({ width: 800, height: 560 });
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	await page.getByRole("button", { name: "Français", exact: true }).click();
	const tabs = page.getByRole("button", { name: "Tableau de bord", exact: true }).locator("..");
	await expect(tabs).toBeVisible();

	const box = await tabs.boundingBox();
	expect(box?.x).toBeGreaterThanOrEqual(0);
	expect((box?.x ?? 0) + (box?.width ?? Number.POSITIVE_INFINITY)).toBeLessThanOrEqual(800);
	// The page clips sideways overflow, so only its own box still reports it.
	expect(await page.locator("main").evaluate((main) => main.scrollWidth)).toBeLessThanOrEqual(800);
});

async function streamTab(page: Page) {
	await page.goto("/test/browser/settings.html");
	await page.evaluate(() => {
		Object.defineProperty(navigator, "clipboard", {
			configurable: true,
			value: {
				writeText: async (text: string) => localStorage.setItem("test-clipboard", text),
			},
		});
	});
	await page.getByRole("button", { name: "Stream", exact: true }).click();
	await expect(page.getByText("Browser source", { exact: true })).toBeVisible();
}

test("the stream destination persists, is restored on reactivation and leaves mute unchanged", async ({
	page,
}) => {
	await streamTab(page);
	const source = page.getByRole("switch", { name: "Browser source" });
	const destination = page.getByRole("group", { name: "Show memes on", exact: true });
	await expect(destination).toHaveCount(0);
	await source.click();
	await expect(
		destination.getByRole("button", { name: "Desktop and stream", exact: true }),
	).toHaveAttribute("aria-pressed", "true");
	const streamOnly = destination.getByRole("button", { name: "Stream only", exact: true });
	await streamOnly.click();
	await expect(streamOnly).toHaveAttribute("aria-pressed", "true");
	expect((await settings(page)).streamDestination).toBe("stream");
	expect((await settings(page)).desktopOverlayMuted).toBe(false);
	await expect(
		page.getByText(/Until a source connects, memes show neither on your desktop nor on stream/),
	).toBeVisible();
	await expect(
		page.getByText("Desktop playback is hidden. This sound setting will apply when it resumes."),
	).toBeVisible();
	await expect(page.getByText(/You may hear memes twice/)).toHaveCount(0);
	// The warning is about a missing source: it goes once one plays.
	await page.evaluate(() =>
		localStorage.setItem("test-source-heartbeat", "source=1&sound=on&bot=connected"),
	);
	await expect(page.getByText(/Until a source connects/)).toHaveCount(0);
	await source.click();
	await expect(destination).toHaveCount(0);
	expect((await settings(page)).streamDestination).toBe("stream");
	await page.reload();
	await page.getByRole("button", { name: "Stream", exact: true }).click();
	await source.click();
	await expect(streamOnly).toHaveAttribute("aria-pressed", "true");
	// Keyboard selection applies the same persisted choice.
	await streamOnly.focus();
	await page.keyboard.press("ArrowLeft");
	await page.keyboard.press("Space");
	await expect(
		destination.getByRole("button", { name: "Desktop and stream", exact: true }),
	).toHaveAttribute("aria-pressed", "true");
	expect((await settings(page)).streamDestination).toBe("both");
	expect((await settings(page)).desktopOverlayMuted).toBe(false);
});

test("the browser source is opt-in and copies a link with credentials only after #", async ({
	page,
}) => {
	await streamTab(page);
	const toggle = page.getByRole("switch", { name: "Browser source" });
	await expect(toggle).toHaveAttribute("aria-checked", "false");
	await expect(page.getByLabel("Source link", { exact: true })).toHaveCount(0);
	expect(await page.evaluate(() => sessionStorage.getItem("test-source-running"))).toBeNull();

	await toggle.click();
	const link = page.getByLabel("Source link", { exact: true });
	await expect(link).toHaveValue(/\/browser-source\.html#••••••$/);
	expect((await settings(page)).browserSourceEnabled).toBe(true);
	expect(await page.evaluate(() => sessionStorage.getItem("test-source-running"))).toBe("4466");
	// The reference steps stay folded until asked for.
	await expect(page.getByText(/Keep the source running while it is hidden/)).toBeHidden();
	await page.getByRole("button", { name: "In your streaming software" }).click();
	await expect(page.getByText(/Keep the source running while it is hidden/)).toBeVisible();
	await expect(page.getByText(/Never show this link on stream/)).toBeVisible();
	// Enabled, the tab still names no third-party product.
	await expect(page.getByText(/OBS|VB-Cable|WebView2/)).toHaveCount(0);

	await page.getByRole("button", { name: "Show the source link" }).click();
	await expect(link).toHaveValue(/test-only-token/);
	await page.getByRole("button", { name: "Hide the source link" }).click();
	await expect(link).not.toHaveValue(/test-only-token/);

	await page.getByRole("button", { name: "Copy source link" }).click();
	const copied = await expect
		.poll(() => page.evaluate(() => localStorage.getItem("test-clipboard")))
		.toContain("/browser-source.html#")
		.then(() => page.evaluate(() => localStorage.getItem("test-clipboard") ?? ""));
	const url = new URL(copied);
	expect(url.search).toBe("");
	expect(`${url.origin}${url.pathname}`).not.toContain("test-only-token");
	const params = new URLSearchParams(url.hash.slice(1));
	expect(params.get("g")).toBe("123456789012345678");
	expect(params.get("t")).toBe("test-only-token");
	expect(params.get("p")).toBeTruthy();
	expect(params.get("c")).toBe("browser-test-client");
	expect(params.get("f")).toBeTruthy();
	expect(params.get("r")).toBe("1080");
	expect(params.get("l")).toBe("en");

	// The plugin cannot stop: turning it off asks for a restart.
	await toggle.click();
	await expect.poll(async () => (await settings(page)).browserSourceEnabled).toBe(false);
	await page.getByRole("button", { name: "Restart MemeOver" }).click();
	await expect.poll(() => page.evaluate(() => localStorage.getItem("test-restarted"))).toBe("1");
});

test("the first and last Stream profiles can be clicked in a scrollable menu", async ({ page }) => {
	await page.setViewportSize({ width: 680, height: 520 });
	await page.addInitScript(() => {
		const profiles = Array.from({ length: 36 }, (_, index) => ({
			id: `profile-${index}`,
			name: `Profile ${index}`,
			settings: { mediaSize: 40 },
			createdAt: index + 1,
			updatedAt: index + 1,
		}));
		localStorage.setItem("test-store:overlay-profiles.json", JSON.stringify({ profiles }));
	});
	await streamTab(page);
	await page.getByRole("switch", { name: "Browser source" }).click();

	const trigger = page.getByRole("combobox", { name: "Display profile to embed" });
	const list = page.getByRole("listbox");

	async function clickEdge(openOn: string, key: "Home" | "End", target: string) {
		await trigger.press("ArrowDown");
		await expect(list.getByRole("option", { name: openOn, exact: true })).toBeFocused();
		await page.keyboard.press(key);
		const option = list.getByRole("option", { name: target, exact: true });
		await expect(option).toBeFocused();
		// Click the label in place: locator.click() can scroll an obscured option into view.
		const box = await option.boundingBox();
		if (!box) throw new Error(`The option "${target}" has no bounding box`);
		await page.mouse.click(box.x + 18, box.y + box.height / 2);
		await expect(list).toBeHidden();
		await expect(trigger).toHaveText(target);
	}

	await clickEdge("Current settings", "End", "Default settings");
	await clickEdge("Default settings", "Home", "Current settings");
});

test("the source's profile select shows names, and the link follows it and muted authors", async ({
	page,
}) => {
	await page.addInitScript(() => {
		if (localStorage.getItem("test-store:overlay-profiles.json")) return;
		localStorage.setItem(
			"test-store:overlay-profiles.json",
			JSON.stringify({
				profiles: [
					{
						id: "7f3c9a10-saved-profile",
						name: "Evening stream",
						settings: { mediaSize: 40 },
						createdAt: 1,
						updatedAt: 1,
					},
				],
			}),
		);
	});
	await streamTab(page);
	await page.getByRole("switch", { name: "Browser source" }).click();
	const select = page.getByRole("combobox", { name: "Display profile to embed" });
	await expect(select).toHaveText("Current settings");
	await select.click();
	await page.getByRole("option", { name: "Evening stream" }).click();
	await expect(select).toHaveText("Evening stream");

	// The link reflects a mute made elsewhere as soon as the tab is shown again.
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	await expect(page.getByLabel("Source link", { exact: true })).toHaveCount(0);
	await page.evaluate(() => {
		const key = "test-store:settings.json";
		const data = JSON.parse(localStorage.getItem(key) ?? "{}");
		data.settings.mutedAuthors = [{ id: "111", username: "Troll", avatarUrl: "", mutedAt: 1 }];
		localStorage.setItem(key, JSON.stringify(data));
	});
	await page.getByRole("button", { name: "Stream", exact: true }).click();
	await page.getByRole("button", { name: "Show the source link" }).click();
	const link = page.getByLabel("Source link", { exact: true });
	await expect
		.poll(async () => {
			const value = await link.inputValue();
			const filters = new URLSearchParams(new URL(value).hash.slice(1)).get("f") ?? "";
			return Buffer.from(filters, "base64url").toString();
		})
		.toContain('"111"');
	await expect(link).not.toHaveValue(/Troll/);
});

test("copying the masked source link copies the working link", async ({ page }) => {
	await streamTab(page);
	await page.getByRole("switch", { name: "Browser source" }).click();
	const link = page.getByLabel("Source link", { exact: true });
	await expect(link).toHaveValue(/#••••••$/);
	const copied = await link.evaluate((input) => {
		const data = new DataTransfer();
		input.dispatchEvent(
			new ClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData: data }),
		);
		return data.getData("text/plain");
	});
	expect(copied).toContain("t=test-only-token");
});

test("the desktop's skip, clear and moderation actions are published for loaded sources", async ({
	page,
}) => {
	await streamTab(page);
	const published = async () => {
		const value = await page.evaluate(() => localStorage.getItem("test-source-controls"));
		return JSON.parse(Buffer.from(value ?? "", "base64url").toString() || "{}");
	};
	const send = (event: string, payload?: unknown) =>
		page.evaluate(
			([name, data]) =>
				(window as unknown as { testEmit: (e: unknown, p: unknown) => Promise<void> }).testEmit(
					name,
					data,
				),
			[event, payload],
		);
	const current = await settings(page);
	await expect.poll(published).toEqual({
		m: [],
		a: false,
		s: 0,
		c: 0,
		q: "",
		p: expect.objectContaining({ textSize: current.textSize }),
	});
	await send("skip-current");
	await expect.poll(published).toMatchObject({ s: 1, c: 0 });
	await send("clear-queue");
	await expect.poll(published).toMatchObject({ s: 1, c: 1 });
	await send("settings-changed", {
		...current,
		textSize: 36,
		mutedAuthors: [{ id: "111", username: "Troll", avatarUrl: "", mutedAt: 1 }],
		hideAnonymous: true,
	});
	await expect.poll(published).toEqual({
		m: ["111"],
		a: true,
		s: 1,
		c: 1,
		q: "sc",
		p: expect.objectContaining({ textSize: 36 }),
	});
});

test("the stream tab says what a loaded source reports", async ({ page }) => {
	await streamTab(page);
	await page.getByRole("switch", { name: "Browser source" }).click();
	await expect(page.getByText(/No source connected yet/)).toBeVisible();
	const dock = page.getByRole("complementary", { name: "Overlay playback" });
	const pause = dock.getByRole("button", { name: "Pause" });
	const skip = dock.getByRole("button", { name: "Skip" });
	const clear = dock.getByRole("button", { name: "Clear queue" });
	await page.getByRole("button", { name: "Stream only", exact: true }).click();
	await expect(pause).toBeDisabled();
	await expect(dock.getByText("Waiting for source")).toBeVisible();
	// Tab reaches the toolbar only if its single tab stop is on an enabled button.
	const tabStop = dock.locator('button[tabindex="0"]:enabled');
	await expect(tabStop).toHaveCount(1);
	const report = (query: string) =>
		page.evaluate((value) => localStorage.setItem("test-source-heartbeat", value), query);
	await report("source=1&sound=on&bot=connected");
	await expect(page.getByText("A source is connected and its sound can play.")).toBeVisible();
	await expect(dock.getByText("Source connected")).toBeVisible();
	await expect(skip).toBeEnabled();
	await report("source=1&sound=blocked&bot=connected");
	await expect(page.getByText(/its sound stays off until someone clicks/)).toBeVisible();
	await expect(dock.getByText("Source connected · Sound blocked")).toBeVisible();
	await expect(clear).toBeEnabled();
	await report("source=1&sound=on&bot=rejected");
	await expect(page.getByText(/The bot refused this source's link/)).toBeVisible();
	await expect(dock.getByText("Source link refused")).toBeVisible();
	// The source still plays what it had queued before the refusal.
	await expect(skip).toBeEnabled();
	await expect(clear).toBeEnabled();
	await expect(tabStop).toHaveCount(1);
	await report("source=1&sound=on&bot=reconnecting");
	await expect(
		page.getByText("A source is loaded but not connected to the bot yet."),
	).toBeVisible();
	await expect(dock.getByText("Source reconnecting")).toBeVisible();
	await page.getByRole("button", { name: "Desktop and stream", exact: true }).click();
	await expect(pause).toBeEnabled();
	await report("source=1&sound=on&bot=connected");
	await expect(dock.getByText("Overlay ready · Source connected")).toBeVisible();
	await page.evaluate(() =>
		(window as unknown as { testEmit: (name: string, value: boolean) => Promise<void> }).testEmit(
			"overlay-displaying-changed",
			true,
		),
	);
	await expect(dock.getByText("Playing on desktop · Source connected")).toBeVisible();
});

test("the dock says its queue only covers the desktop when a source is enabled", async ({
	page,
}) => {
	await streamTab(page);
	const dock = page.getByRole("complementary", { name: "Overlay playback" });
	const queue = dock.getByRole("button", { name: /Open queue/ });
	const setQueue = (size: number) =>
		page.evaluate(
			(value) =>
				(
					window as unknown as { testEmit: (name: string, value: number) => Promise<void> }
				).testEmit("queue-size-changed", value),
			size,
		);
	const desktopOnly = page.getByText(/This is the desktop queue/);
	await setQueue(3);
	await queue.click();
	await expect(page.getByText("3 item(s) waiting in the queue.")).toBeVisible();
	await expect(desktopOnly).toHaveCount(0);
	await page.keyboard.press("Escape");
	await page.getByRole("switch", { name: "Browser source" }).click();
	await expect(page.getByLabel("Source link", { exact: true })).toBeVisible();
	await queue.click();
	await expect(desktopOnly).toBeVisible();
	await page.keyboard.press("Escape");
	await page.getByRole("button", { name: "Stream only", exact: true }).click();
	await setQueue(0);
	await queue.click();
	await expect(page.getByText("The stream’s queue is not visible here.")).toBeVisible();
	await expect(page.getByText("No media waiting in the queue.")).toHaveCount(0);
});

test("an enabled source starts again at launch, before the Stream tab is opened", async ({
	page,
}) => {
	await streamTab(page);
	await page.getByRole("switch", { name: "Browser source" }).click();
	await expect(page.getByLabel("Source link", { exact: true })).toBeVisible();
	// A new launch: the server is gone and the desktop runtime starts before the Stream tab opens.
	await page.evaluate(() => sessionStorage.removeItem("test-source-running"));
	await page.reload();
	await expect
		.poll(() => page.evaluate(() => sessionStorage.getItem("test-source-running")))
		.toBe("4466");
});

test("a source without Discord credentials explains what to do instead of a dead link", async ({
	page,
}) => {
	await page.goto("/test/browser/settings.html");
	await expect(page.getByRole("button", { name: "Stream", exact: true })).toBeVisible();
	await page.evaluate(() => {
		const key = "test-store:settings.json";
		const data = JSON.parse(localStorage.getItem(key) ?? "{}");
		data.settings.guildId = "";
		data.settings.token = "";
		localStorage.setItem(key, JSON.stringify(data));
	});
	await page.reload();
	await page.getByRole("button", { name: "Stream", exact: true }).click();
	await page.getByRole("switch", { name: "Browser source" }).click();
	await expect(page.getByText(/Connect MemeOver to your Discord server first/)).toBeVisible();
	await expect(page.getByLabel("Source link", { exact: true })).toHaveCount(0);
});

test("changing the port of a running source asks for a restart and keeps it serving", async ({
	page,
}) => {
	await streamTab(page);
	await page.getByRole("switch", { name: "Browser source" }).click();
	await expect(page.getByLabel("Source link", { exact: true })).toBeVisible();

	const port = page.getByLabel("Local port", { exact: true });
	await port.fill("5123");
	await port.press("Enter");
	await expect(page.getByRole("button", { name: "Restart MemeOver" })).toBeVisible();
	await expect.poll(async () => (await settings(page)).browserSourcePort).toBe(5123);
	expect(await page.evaluate(() => sessionStorage.getItem("test-source-running"))).toBe("4466");
	// That old link is about to stop working: only the new port's link may be copied, after the restart.
	await expect(page.getByLabel("Source link", { exact: true })).toHaveCount(0);

	await port.fill("4466");
	await port.press("Enter");
	await expect(page.getByRole("button", { name: "Restart MemeOver" })).toHaveCount(0);
	await expect(page.getByLabel("Source link", { exact: true })).toBeVisible();
});

test("an unexpected start failure is explained without exposing the native error", async ({
	page,
}) => {
	await page.addInitScript(() =>
		localStorage.setItem("test-source-start-error", "plugin exploded"),
	);
	await streamTab(page);
	await page.getByRole("switch", { name: "Browser source" }).click();
	await expect(page.getByText(/The browser source could not start/)).toBeVisible();
	await expect(page.getByText(/plugin exploded/)).toHaveCount(0);
	await expect(page.getByLabel("Source link", { exact: true })).toHaveCount(0);
});

test("the default display profile can be embedded instead of the current settings", async ({
	page,
}) => {
	await page.goto("/test/browser/settings.html");
	await expect(page.getByRole("button", { name: "Stream", exact: true })).toBeVisible();
	await page.evaluate(() => {
		const key = "test-store:settings.json";
		const data = JSON.parse(localStorage.getItem(key) ?? "{}");
		data.settings.mediaSize = 77;
		localStorage.setItem(key, JSON.stringify(data));
	});
	await page.reload();
	await page.getByRole("button", { name: "Stream", exact: true }).click();
	await page.getByRole("switch", { name: "Browser source" }).click();
	await page.getByRole("button", { name: "Show the source link" }).click();
	const link = page.getByLabel("Source link", { exact: true });
	const embeddedSize = async () => {
		const profile = new URLSearchParams(new URL(await link.inputValue()).hash.slice(1)).get("p");
		return JSON.parse(Buffer.from(profile ?? "", "base64url").toString()).mediaSize;
	};
	await expect.poll(embeddedSize).toBe(77);
	await page.getByRole("combobox", { name: "Display profile to embed" }).click();
	await page.getByRole("option", { name: "Default settings" }).click();
	await expect.poll(embeddedSize).not.toBe(77);
});

test("a source that cannot start is announced once and retried until the port is free", async ({
	page,
}) => {
	await page.clock.install();
	await page.addInitScript(() => localStorage.setItem("test-source-busy-port", "4466"));
	await streamTab(page);
	await page.getByRole("switch", { name: "Browser source" }).click();
	await expect(page.getByText(/Port 4466 is used by another program/)).toBeVisible();
	const announced = () => page.evaluate(() => localStorage.getItem("test-source-start-failed"));
	expect(await announced()).toBeNull();

	await page.clock.fastForward(31_000);
	await expect.poll(announced).toBe("1");

	await page.evaluate(() => localStorage.removeItem("test-source-busy-port"));
	await page.clock.fastForward(31_000);
	await expect(page.getByLabel("Source link", { exact: true })).toBeVisible();
	expect(await page.evaluate(() => sessionStorage.getItem("test-source-running"))).toBe("4466");
});

test("a busy browser source port is reported and another port can be chosen", async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem("test-source-busy-port", "4466"));
	await streamTab(page);
	await page.getByRole("switch", { name: "Browser source" }).click();
	await expect(
		page.getByText("Port 4466 is used by another program — choose another."),
	).toBeVisible();
	await expect(page.getByLabel("Source link", { exact: true })).toHaveCount(0);

	const port = page.getByLabel("Local port", { exact: true });
	await port.fill("80");
	await expect(page.getByText("Choose a port between 1024 and 65535.")).toBeVisible();
	await port.fill("5123");
	await port.press("Enter");
	await expect(page.getByLabel("Source link", { exact: true })).toBeVisible();
	expect((await settings(page)).browserSourcePort).toBe(5123);
	expect(await page.evaluate(() => sessionStorage.getItem("test-source-running"))).toBe("5123");
});

test("a busy port alert does not return once the source was switched off", async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem("test-source-busy-port", "4466"));
	await streamTab(page);
	const toggle = page.getByRole("switch", { name: "Browser source" });
	const alert = page.getByText(/Port 4466 is used by another program/);
	await toggle.click();
	await expect(alert).toBeVisible();
	await toggle.click();
	await expect(alert).toHaveCount(0);
	await page.evaluate(() =>
		(window as unknown as { testReopenSettings: () => void }).testReopenSettings(),
	);
	await page.getByRole("button", { name: "Stream", exact: true }).click();
	await expect(toggle).toHaveAttribute("aria-checked", "false");
	await expect(alert).toHaveCount(0);
});

test("the desktop overlay mute follows the Stream tab and the tray", async ({ page }) => {
	await streamTab(page);
	const mute = page.getByRole("switch", { name: "Mute the desktop overlay" });
	await expect(mute).toHaveAttribute("aria-checked", "false");
	await mute.click();
	await expect(mute).toHaveAttribute("aria-checked", "true");
	await expect.poll(async () => (await settings(page)).desktopOverlayMuted).toBe(true);
	expect(await page.evaluate(() => localStorage.getItem("test-tray-muted"))).toBe("true");

	await page.evaluate(() =>
		(window as unknown as { testEmit: (event: string) => Promise<void> }).testEmit(
			"overlay-mute-toggle-requested",
		),
	);
	await expect(mute).toHaveAttribute("aria-checked", "false");
	expect((await settings(page)).desktopOverlayMuted).toBe(false);
	expect(await page.evaluate(() => localStorage.getItem("test-tray-muted"))).toBe("false");
});

test("Skip reaches a loaded browser source, not one that is only being served", async ({
	page,
}) => {
	await streamTab(page);
	await page.getByRole("switch", { name: "Browser source" }).click();
	await expect(page.getByLabel("Source link", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	const skip = page.getByRole("button", { name: "Skip", exact: true });
	// Served but no page loaded, and nothing on the desktop: nothing to skip.
	await expect(skip).toBeDisabled();
	await page.evaluate(() =>
		localStorage.setItem("test-source-heartbeat", "source=1&sound=on&bot=connected"),
	);
	await expect(skip).toBeEnabled();
});

test("stream-only history explains why nothing is recorded and disables replay", async ({
	page,
}) => {
	await page.addInitScript(() => {
		if (localStorage.getItem("test-store:history.json")) return;
		localStorage.setItem(
			"test-store:history.json",
			JSON.stringify({
				history: [
					{
						type: "TEXT",
						queueId: "stream-only-item",
						author_id: "123456789012345678",
						author_username: "Test Author",
						author_avatar_url: "",
						text: "Before stream-only",
						timestamp: Date.now(),
						recordedAt: Date.now(),
					},
				],
			}),
		);
	});
	await streamTab(page);
	await page.getByRole("switch", { name: "Browser source" }).click();
	await page.getByRole("button", { name: "Stream only", exact: true }).click();
	await page.getByRole("button", { name: "Dashboard", exact: true }).click();
	await expect(page.getByText("Before stream-only", { exact: true })).toBeVisible();
	await expect(page.getByText(/Stream only is on: history records nothing/)).toBeVisible();
	await expect(page.getByRole("button", { name: "Replay", exact: true })).toBeDisabled();

	await page.getByRole("button", { name: "Stream", exact: true }).click();
	await page.getByRole("button", { name: "Desktop and stream", exact: true }).click();
	await page.getByRole("button", { name: "Dashboard", exact: true }).click();
	await expect(page.getByText(/Stream only is on/)).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Replay", exact: true })).toBeEnabled();
});

test("profiles create, replace, apply, export, import and confirmed delete", async ({ page }) => {
	await overlay(page);
	const openProfiles = page.getByRole("button", { name: "Overlay profiles", exact: true });
	await openProfiles.click();
	await page.getByLabel("Profile name", { exact: true }).fill("Browser profile");
	await page.getByRole("button", { name: "Create", exact: true }).click();
	await expect(page.getByText("Browser profile", { exact: true })).toBeVisible();
	await page.keyboard.press("Escape");
	const input = page.getByRole("slider", { name: "Media size", exact: true });
	await input.focus();
	await page.keyboard.press("Home");
	await openProfiles.click();
	await page.getByRole("button", { name: "Replace", exact: true }).click();
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					JSON.parse(localStorage.getItem("test-store:overlay-profiles.json") ?? "{}").profiles[0]
						.settings.mediaSize,
			),
		)
		.toBe(10);
	await page.keyboard.press("Escape");
	await input.focus();
	await page.keyboard.press("End");
	await openProfiles.click();
	await page.getByRole("button", { name: "Apply", exact: true }).click();
	await expectSampleHeight(page, 0.1);
	await expect.poll(async () => (await settings(page)).mediaSize).toBe(10);
	// Applying closes the dialog to reveal the preview.
	await expect(page.getByRole("button", { name: "Export", exact: true })).toBeHidden();
	await openProfiles.click();
	const download = page.waitForEvent("download");
	await page.getByRole("button", { name: "Export", exact: true }).click();
	expect((await download).suggestedFilename()).toBe("memeover-profile-browser-profile.json");
	await page.locator('input[type="file"]').setInputFiles({
		name: "profile.json",
		mimeType: "application/json",
		buffer: Buffer.from(JSON.stringify({ name: "Imported profile", settings: { mediaSize: 55 } })),
	});
	await expect(page.getByText("Imported profile", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Delete profile Imported profile", exact: true }).click();
	const dialog = page.getByRole("alertdialog", { name: "Delete this profile?" });
	await expect(dialog).toContainText("“Imported profile” will be removed");
	await dialog.getByRole("button", { name: "Delete", exact: true }).click();
	await expect(page.getByText("Imported profile", { exact: true })).toBeHidden();
});

test("history replay, author mute/unmute, switches and confirmed clear", async ({ page }) => {
	await page.addInitScript(() =>
		localStorage.setItem(
			"test-store:history.json",
			JSON.stringify({
				history: [
					{
						type: "TEXT",
						queueId: "browser-item",
						text: "Test history message",
						author_id: "123456789012345678",
						author_username: "Test Author",
						author_avatar_url: "",
						timestamp: Date.now(),
						recordedAt: Date.now(),
					},
				],
			}),
		),
	);
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Dashboard", exact: true }).click();
	await expect(page.getByText("Test history message", { exact: true })).toBeVisible();
	const replay = page.getByRole("button", { name: "Replay", exact: true });
	const mute = page.getByRole("button", { name: "Hide this author", exact: true });
	await expect(
		mute.locator("..").getByRole("button", { name: "Replay", exact: true }),
	).toBeVisible();
	await expect(mute).toHaveText("Hide this author");
	expect((await mute.boundingBox())?.height).toEqual((await replay.boundingBox())?.height);
	await replay.click();
	await expect(page.getByText("Media added to queue").first()).toBeVisible();
	await mute.click();
	await expect.poll(async () => (await settings(page)).mutedAuthors.length).toBe(1);
	await page.getByRole("button", { name: "Undo", exact: true }).click();
	await expect.poll(async () => (await settings(page)).mutedAuthors.length).toBe(0);
	await mute.click();
	await expect.poll(async () => (await settings(page)).mutedAuthors.length).toBe(1);
	// Retention and moderation choices live in Settings, one click from the history.
	await page.getByRole("button", { name: "History settings", exact: true }).click();
	await page.getByRole("button", { name: "Show again", exact: true }).click();
	await expect.poll(async () => (await settings(page)).mutedAuthors.length).toBe(0);
	await expect(page.getByText(/^No hidden authors/)).toBeVisible();
	const purge = page.getByRole("switch", { name: "Remove expired media automatically" });
	await purge.click();
	await expect.poll(async () => (await settings(page)).historyAutoPurge).toBe(false);
	await page.getByRole("button", { name: "Clear local history", exact: true }).click();
	const dialog = page.getByRole("alertdialog", { name: "Clear local history?" });
	await dialog.getByRole("button", { name: "Clear local history", exact: true }).click();
	await page.getByRole("button", { name: "Dashboard", exact: true }).click();
	await expect(page.getByText("No media received yet.", { exact: true })).toBeVisible();
	await expect(page.getByText("Test history message", { exact: true })).toBeHidden();
});

test("small window, dark theme and reduced motion keep controls and dialogs usable", async ({
	page,
}) => {
	await page.setViewportSize({ width: 800, height: 600 });
	await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
	await overlay(page);
	await expect(page.locator("html")).toHaveClass(/dark/);
	await page.getByRole("slider", { name: "Media size", exact: true }).focus();
	await page.keyboard.press("ArrowLeft");
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	const dialog = page.getByRole("dialog");
	await expect(dialog).toBeVisible();
	const box = await dialog.boundingBox();
	if (!box) throw new Error("Dialog has no bounding box");
	expect(box.x).toBeGreaterThanOrEqual(0);
	expect(box.x + box.width).toBeLessThanOrEqual(800);
	await dialog.getByRole("button", { name: "Keep editing" }).click();
	await page.getByRole("button", { name: "Save", exact: true }).first().click();
});

test("invalid profile import and failed creation show errors without crashing", async ({
	page,
}) => {
	await overlay(page);
	await page.locator('input[type="file"]').setInputFiles({
		name: "invalid.json",
		mimeType: "application/json",
		buffer: Buffer.from("{invalid"),
	});
	await expect(
		page.getByText("Import failed. Check that the file is a valid MemeOver profile.", {
			exact: true,
		}),
	).toBeVisible();
	await page.evaluate(() => localStorage.setItem("test-fail-save", "1"));
	await page.getByRole("button", { name: "Overlay profiles", exact: true }).click();
	await page.getByLabel("Profile name", { exact: true }).fill("Failed profile");
	await page.getByRole("button", { name: "Create", exact: true }).click();
	await expect(page.getByText("Could not create this profile", { exact: true })).toBeVisible();
});

test("dashboard setup code, expert mode validation and autostart", async ({ page }) => {
	await page.goto("/test/browser/settings.html");
	const change = page.getByRole("button", { name: /^(Change|Close)$/ });
	await expect(page.getByText("Configured server", { exact: true })).toBeVisible();
	await expect(page.locator("#connection-code")).toBeHidden();
	await change.click();
	await expect(change).toHaveAttribute("aria-expanded", "true");
	// Sign-in is off in the fixture, so the setup code stands alone without method tabs.
	await expect(page.getByRole("tablist")).toBeHidden();
	const save = page.getByRole("button", { name: "Save & connect", exact: true });
	await expect(save).toBeDisabled();
	const code = page.locator("#connection-code");
	await code.fill("not a setup code");
	await expect(page.getByText(/^Code not recognised/)).toBeVisible();
	await expect(save).toBeDisabled();
	await code.fill(
		"memeover://setup?guild_id=123456789012345679&token=pasted-test-token&ws_url=wss%3A%2F%2Fbot-memeover.simonhazard.com%2Fws",
	);
	await expect(page.getByText("Code recognised for server 123456789012345679.")).toBeVisible();
	await expect(page.getByText("Bot address: bot.memeover.app")).toBeVisible();
	await code.press("Enter");
	await expect.poll(async () => (await settings(page)).token).toBe("pasted-test-token");
	expect((await settings(page)).guildId).toBe("123456789012345679");
	expect((await settings(page)).wsUrl).toBe("wss://bot.memeover.app/ws");
	await expect(page.getByText("Configured server", { exact: true })).toBeVisible();
	await expect(code).toBeHidden();

	// Expert mode trades the code for the address, server ID and token fields.
	await change.click();
	await expect(code).toHaveValue("");
	await expect(code).toBeInViewport({ ratio: 1 });
	const expert = page.getByRole("switch", { name: "Expert mode", exact: true });
	const expertTop = await expert.evaluate(
		(el) => el.getBoundingClientRect().top - (el.closest("form")?.getBoundingClientRect().top ?? 0),
	);
	expect(await save.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThan(
		await code.evaluate((el) => el.getBoundingClientRect().bottom),
	);
	await expert.press("Space");
	await expect(expert).toBeFocused();
	await expect(code).toBeHidden();
	await expect(page.getByLabel("Server ID", { exact: true })).toHaveValue("123456789012345679");
	const expertUrl = page.getByLabel("WebSocket server URL", { exact: true });
	await expect(expertUrl).toBeVisible();
	expect(
		await expert.evaluate(
			(el) =>
				el.getBoundingClientRect().top - (el.closest("form")?.getBoundingClientRect().top ?? 0),
		),
	).toBe(expertTop);
	const expertToken = page.getByLabel("Token", { exact: true });
	expect(await save.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThan(
		await expertToken.evaluate((el) => el.getBoundingClientRect().bottom),
	);
	await expert.press("Space");
	await expert.press("Space");
	await expect(expert).toBeFocused();
	await expect(expertUrl).toBeVisible();
	await expect(code).toBeHidden();
	await page.getByLabel("WebSocket server URL", { exact: true }).fill("invalid-url");
	await page.getByLabel("WebSocket server URL", { exact: true }).blur();
	await page.getByRole("button", { name: "Save & connect", exact: true }).click();
	expect((await settings(page)).wsUrl).not.toBe("invalid-url");
	const invalidUrl = page.getByText("Must start with ws:// or wss://", { exact: true });
	await expect(invalidUrl).toBeVisible();
	await page.getByLabel("WebSocket server URL", { exact: true }).fill("ws://127.0.0.1:3001/ws");
	// The error must clear while typing: clearing it on blur would move the button mid-click.
	await expect(invalidUrl).toBeHidden();
	await page.getByRole("button", { name: "Save & connect", exact: true }).click();
	await expect.poll(async () => (await settings(page)).wsUrl).toBe("ws://127.0.0.1:3001/ws");
	expect((await settings(page)).expertMode).toBe(true);
	await expect(page.getByText("Self-hosted bot at 127.0.0.1:3001", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	await page.getByRole("switch", { name: "Launch at startup", exact: true }).click();
	await expect.poll(() => page.evaluate(() => localStorage.getItem("test-autostart"))).toBe("true");
});

test("monitor selection and failed connection saves stay usable", async ({ page }) => {
	await overlay(page);
	await page.evaluate(() => localStorage.setItem("test-fail-save", "1"));
	await page.getByRole("button", { name: /Second display/ }).click();
	await expect(
		page.getByText("Failed to move overlay to this screen", { exact: true }),
	).toBeVisible();
	await page.evaluate(() => localStorage.removeItem("test-fail-save"));
	await page.getByRole("button", { name: /Second display/ }).click();
	await expect(page.getByText("Overlay moved to Second display", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: /Test display/ }).click();
	await expect.poll(async () => (await settings(page)).overlayMonitor?.x).toBe(0);
	await page.getByRole("button", { name: "Dashboard", exact: true }).click();
	await page.getByRole("button", { name: "Change", exact: true }).click();
	await page.getByRole("switch", { name: "Expert mode", exact: true }).click();
	await page.evaluate(() => localStorage.setItem("test-fail-save", "1"));
	await page.getByRole("button", { name: "Save & connect", exact: true }).click();
	await expect(page.getByText("Failed to save settings", { exact: true })).toBeVisible();
});

test("the overlay screen gives the pixel sizes, and the primary one can replace an unplugged one", async ({
	page,
}) => {
	const screen = (size: string) => page.getByText(`screen ${size}`);
	await overlay(page);
	await expect(screen("1920×1080")).toBeVisible();
	await page.getByRole("button", { name: /Second display/ }).click();
	await expect(screen("2560×1440")).toBeVisible();

	await page.evaluate(() => {
		const key = "test-store:settings.json";
		const store = JSON.parse(localStorage.getItem(key) ?? "{}");
		store.settings.overlayMonitor = { x: -1280, y: 0 };
		localStorage.setItem(key, JSON.stringify(store));
	});
	await overlay(page);
	await expect(screen("1920×1080")).toBeVisible();
	const unplugged = page.getByText(/Previously selected screen is no longer connected/);
	await expect(unplugged).toBeVisible();
	await page.getByRole("button", { name: /Test display/ }).click();
	await expect(unplugged).toHaveCount(0);
	expect((await settings(page)).overlayMonitor).toEqual({ x: 0, y: 0 });
});

test("classic connection keeps keyboard focus and the draft after a delayed save fails", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Change", exact: true }).click();
	const code = page.locator("#connection-code");
	const expert = page.getByRole("switch", { name: "Expert mode", exact: true });
	const draft = "memeover://setup?guild_id=123456789012345679&token=test-only-token";
	await code.fill(draft);
	await page.evaluate(() => localStorage.setItem("test-defer-settings-save", "1"));
	await code.press("Enter");
	await expect
		.poll(() => page.evaluate(() => localStorage.getItem("test-settings-save-pending")))
		.toBe("1");
	await expect(code).toBeFocused();
	await expect(code).not.toBeEditable();
	await page.keyboard.type("x");
	await expect(code).toHaveValue(draft);
	await expect(expert).toBeDisabled();
	for (const field of ["WebSocket server URL", "Server ID", "Token"]) {
		await expect(page.getByLabel(field, { exact: true })).toHaveJSProperty("readOnly", true);
	}
	await page.evaluate(() => {
		localStorage.removeItem("test-defer-settings-save");
		localStorage.setItem("test-fail-save", "1");
		(window as unknown as { testSettingsReleaseSave: () => void }).testSettingsReleaseSave();
	});
	await expect(page.getByText("Failed to save settings", { exact: true })).toBeVisible();
	await expect(code).toBeFocused();
	await expect(code).toBeEditable();
	await expect(expert).toBeEnabled();
	await expect(code).toHaveValue(draft);
	await code.fill(draft.replace("test-only-token", "retry-test-token"));
	await page.evaluate(() => localStorage.removeItem("test-fail-save"));
	await page.keyboard.press("Tab");
	const save = page.getByRole("button", { name: "Save & connect", exact: true });
	await expect(save).toBeFocused();
	await page.keyboard.press("Enter");
	await expect.poll(async () => (await settings(page)).token).toBe("retry-test-token");
});

test("onboarding advances, handles save errors, returns and finishes", async ({ page }) => {
	await page.goto("/test/browser/settings.html?onboarding");
	await expect(page.getByRole("heading", { name: "Welcome to MemeOver" })).toBeVisible();
	await page.getByRole("button", { name: "Next", exact: true }).click();
	const next = page.getByRole("button", { name: "Next", exact: true });
	const back = page.getByRole("button", { name: "Back", exact: true });
	const code = page.locator("#connection-code");
	await expect(page.getByRole("progressbar", { name: "Step 2 of 3" })).toBeVisible();
	await expect(next).toBeDisabled();
	await code.fill("unfinished setup code");
	await expect(code).toHaveAttribute("aria-invalid", "true");
	await back.click();
	await expect(page.getByRole("heading", { name: "Welcome to MemeOver" })).toBeVisible();
	await next.click();
	await expect(code).toHaveValue("unfinished setup code");
	await expect(page.getByText(/^Code not recognised/)).toBeVisible();
	await expect(next).toBeDisabled();
	const draft = "memeover://setup?guild_id=123456789012345678&token=test-only-token";
	await code.fill(draft);
	await expect(page.getByText("Bot address: bot.memeover.app")).toBeVisible();
	await page.evaluate(() => localStorage.setItem("test-fail-save", "1"));
	await next.click();
	await expect(page.getByText("Failed to save settings", { exact: true })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Connect to your server" })).toBeVisible();
	await page.evaluate(() => localStorage.removeItem("test-fail-save"));
	await back.click();
	await expect(page.getByRole("heading", { name: "Welcome to MemeOver" })).toBeVisible();
	await next.click();
	await expect(code).toHaveValue(draft);
	await expect(code).toHaveAttribute("aria-invalid", "false");
	await expect(next).toBeEnabled();
	await code.press("Enter");
	await expect(page.getByRole("heading", { name: "Try sending a GIF" })).toBeVisible();
	await page.getByRole("button", { name: "Get started", exact: true }).click();
	expect((await settings(page)).wsUrl).toBe("wss://bot.memeover.app/ws");
	await expect(page.getByText("Configured server", { exact: true })).toBeVisible();
	await expect(page.getByRole("button", { name: "Change", exact: true })).toBeVisible();
});

test("an addressless code renews the saved self-hosted connection independently of expert edits", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	const selfHosted = "wss://self-hosted.example:8443/ws?test-credential=private";
	await page.addInitScript((wsUrl) => {
		localStorage.setItem(
			"test-store:settings.json",
			JSON.stringify({
				settings: { wsUrl, guildId: "123456789012345678", token: "initial-test-token" },
			}),
		);
	}, selfHosted);
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Change", exact: true }).click();
	const code = page.getByLabel("Code from the bot", { exact: true });
	const expert = page.getByRole("switch", { name: "Expert mode", exact: true });
	// Loading an older custom address starts in expert mode.
	await expect(expert).toBeChecked();
	await expert.press("Space");
	await expect(expert).not.toBeChecked();
	const codeA = "memeover://setup?guild_id=123456789012345679&token=code-a-test-token";
	await code.fill(codeA);
	const address = page.getByText("Bot address: self-hosted.example:8443", { exact: true });
	await expect(address).toBeVisible();

	await expert.press("Space");
	await expect(expert).toBeChecked();
	const expertUrl = page.getByLabel("WebSocket server URL", { exact: true });
	const expertGuild = page.getByLabel("Server ID", { exact: true });
	const expertToken = page.getByLabel("Token", { exact: true });
	await expect(expertUrl).toHaveValue(selfHosted);
	await expertUrl.fill("https://invalid-other-bot.example");
	await expertGuild.fill("123456789012345680");
	await expertToken.fill("expert-b-test-token");
	await expect(page.getByText("Must start with ws:// or wss://", { exact: true })).toBeVisible();
	await expert.press("Space");
	await expect(expert).not.toBeChecked();
	await expect(code).toHaveValue(codeA);
	await expect(address).toBeVisible();
	await expert.press("Space");
	await expect(expert).toBeChecked();
	await expect(expertToken).toHaveValue("expert-b-test-token");
	await expert.press("Space");
	await expect(expert).not.toBeChecked();

	await expect(page.getByRole("button", { name: "Save & connect", exact: true })).toBeEnabled();
	await code.press("Enter");
	await expect.poll(async () => (await settings(page)).token).toBe("code-a-test-token");
	expect(await settings(page)).toMatchObject({
		wsUrl: selfHosted,
		guildId: "123456789012345679",
		expertMode: false,
	});
});

test("a recognised code with an invalid address or token stays blocked", async ({ page }) => {
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Change", exact: true }).click();
	const submit = page.getByRole("button", { name: "Save & connect", exact: true });
	const code = page.locator("#connection-code");
	for (const wsUrl of ["ws://", "wss://example.invalid/ws#room"]) {
		await code.fill(
			JSON.stringify({ guildId: "123456789012345679", token: "test-only-token", wsUrl }),
		);
		await expect(code).toHaveAccessibleDescription(
			"The bot address is invalid. Paste a code with a valid ws:// or wss:// address.",
		);
		await expect(code).toHaveAttribute("aria-invalid", "true");
		await expect(submit).toBeDisabled();
		await code.press("Enter");
		expect((await settings(page)).guildId).toBe("123456789012345678");
	}
	await code.fill('{"guildId":"123456789012345679","token":"   "}');
	await expect(code).toHaveAccessibleDescription(
		"The code is missing a token. Copy a new code from /memeover setup or /memeover token.",
	);
	await expect(submit).toBeDisabled();
	await code.fill('{"guildId":"123456789012345679","token":"Valid-test-token"}');
	await expect(code).toHaveAttribute("aria-invalid", "false");
	await expect(submit).toBeEnabled();
});

test("settings compatibility dialog and update check", async ({ page }) => {
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	const trigger = page.getByRole("button", { name: "Learn more", exact: true });
	await trigger.click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await page.getByRole("button", { name: "Got it, dismiss", exact: true }).click();
	await expect(page.getByRole("dialog")).toBeHidden();
	await expect(trigger).toBeFocused();
	await page.getByRole("button", { name: "Check for updates", exact: true }).click();
	await expect(page.getByText("You have the latest version", { exact: true })).toBeVisible();
});

test("toggle groups keep focus on the pressed option and support vertical arrows", async ({
	page,
}) => {
	await overlay(page);
	const grid = page
		.getByRole("group")
		.filter({ has: page.getByLabel("Top left", { exact: true }) });
	await expect(grid.getByLabel("Center", { exact: true })).toHaveAttribute("aria-pressed", "true");
	// Enter the grid from the element before it: focus lands on the saved position.
	await grid.getByLabel("Top left", { exact: true }).focus();
	await page.keyboard.press("Shift+Tab");
	await page.keyboard.press("Tab");
	await expect(grid.getByLabel("Center", { exact: true })).toBeFocused();
	// Space on the entry tab stop must not change the saved position.
	await page.keyboard.press("Space");
	await expect(grid.getByLabel("Center", { exact: true })).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("ArrowDown");
	await expect(grid.getByLabel("Middle right", { exact: true })).toBeFocused();
	// Horizontal navigation continues from the item focused by ArrowDown.
	await page.keyboard.press("ArrowRight");
	await expect(grid.getByLabel("Bottom left", { exact: true })).toBeFocused();
	await page.keyboard.press("ArrowUp");
	await page.keyboard.press("ArrowUp");
	await expect(grid.getByLabel("Center", { exact: true })).toBeFocused();
	// Wraps like the horizontal arrows.
	await page.keyboard.press("End");
	await page.keyboard.press("ArrowDown");
	await expect(grid.getByLabel("Top left", { exact: true })).toBeFocused();
});

test("tray labels follow the interface language from startup", async ({ page }) => {
	await page.goto("/test/browser/settings.html");
	const tray = () =>
		page.evaluate(() => JSON.parse(localStorage.getItem("test-tray-labels") ?? "null"));
	await expect.poll(tray).toEqual({
		showLabel: "Show settings",
		hideLabel: "Hide settings",
		skipLabel: "Skip current media",
		clearQueueLabel: "Clear queue",
		muteLabel: "Mute overlay",
		quitLabel: "Quit",
	});
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	await page.getByRole("button", { name: "Français" }).click();
	await expect.poll(tray).toEqual({
		showLabel: "Afficher les paramètres",
		hideLabel: "Masquer les paramètres",
		skipLabel: "Passer le média en cours",
		clearQueueLabel: "Vider la file",
		muteLabel: "Couper le son de l'overlay",
		quitLabel: "Quitter",
	});
});

test("custom text color is announced with its value", async ({ page }) => {
	await overlay(page);
	await page.locator('input[type="color"]').last().fill("#123abc");
	const custom = page.getByRole("button", { name: "Custom color #123ABC", exact: true });
	await expect(custom).toHaveAttribute("aria-pressed", "true");
});

test("an expired item can still hide its author but cannot be replayed", async ({ page }) => {
	// Seed before the app starts: the startup purge is asynchronous and would race a later
	// write. Missing settings fields are filled by normalizeSettings, like an older file.
	await page.addInitScript(() => {
		localStorage.setItem(
			"test-store:settings.json",
			JSON.stringify({
				settings: {
					clientId: "browser-test-client",
					guildId: "123456789012345678",
					token: "test-only-token",
					historyAutoPurge: false,
				},
			}),
		);
		localStorage.setItem(
			"test-store:history.json",
			JSON.stringify({
				history: [
					{
						type: "MEDIA",
						queueId: "expired-item",
						guild_id: "123456789012345678",
						channel_id: "1",
						message_id: "1",
						author_id: "123456789012345678",
						author_username: "Test Author",
						author_avatar_url: "",
						media_type: "image",
						// `ex` is the Discord signature expiry (hex seconds): long past.
						media_url: "https://cdn.discordapp.com/attachments/1/2/old.png?ex=00000001&is=0&hm=0",
						timestamp: Date.now(),
						recordedAt: Date.now(),
					},
				],
			}),
		);
	});
	await page.goto("/test/browser/settings.html");
	const expired = page.getByRole("button", { name: /^Test Author.*Expired/ });
	await expect(expired).toHaveAttribute("aria-pressed", "true");
	await expect(expired).toHaveAttribute("tabindex", "0");
	await expect(expired).toHaveAccessibleDescription(
		"This Discord link has expired. Discord media links last about 24 hours.",
	);
	await expect(page.getByRole("button", { name: "Replay", exact: true })).toBeDisabled();
	await page.getByRole("button", { name: "Hide this author", exact: true }).click();
	await expect.poll(async () => (await settings(page)).mutedAuthors.length).toBe(1);
});

test("member count badge exposes its state to assistive technology", async ({ page }) => {
	await page.goto("/test/browser/settings.html");
	// The visible badge parts are aria-hidden; the state is read from screen-reader text.
	await expect(page.getByText("Not connected to the bot", { exact: true })).toHaveCount(1);
	await expect(page.getByText("offline", { exact: true })).toHaveAttribute("aria-hidden", "true");
});

test("multiple-choice toggle groups keep the toolbar tab stop", async ({ page }) => {
	await overlay(page);
	const images = page.getByRole("button", { name: "Images", exact: true });
	const gifs = page.getByRole("button", { name: "GIFs", exact: true });
	await images.click();
	await expect(images).toHaveAttribute("aria-pressed", "false");
	await expect(gifs).toHaveAttribute("aria-pressed", "true");
	// Leave the group from the item just used, then come back with the keyboard: the tab
	// stop stays on that item (APG toolbar) instead of jumping to the first pressed one.
	await page.keyboard.press("Shift+Tab");
	await page.keyboard.press("Tab");
	await expect(images).toBeFocused();
});

test("toggle groups wrapped in tooltips keep the same keyboard model", async ({ page }) => {
	await overlay(page);
	const current = page.getByRole("button", { name: "Across the bottom edge", exact: true });
	const previous = page.getByRole("button", { name: "On the media, bottom", exact: true });
	await expect(current).toHaveAttribute("aria-pressed", "true");
	// Enter the text position group from the element before it.
	await page.getByRole("button", { name: "Above", exact: true }).focus();
	await page.keyboard.press("Shift+Tab");
	await page.keyboard.press("Tab");
	await expect(current).toBeFocused();
	await page.keyboard.press("ArrowUp");
	await expect(previous).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(current).toBeFocused();
});

test("Enter on a slider does not submit the overlay form", async ({ page }) => {
	await overlay(page);
	const slider = page.locator('[data-slot="slider"] input[type="range"]').first();
	await slider.focus();
	await page.keyboard.press("ArrowRight");
	const save = page.getByRole("button", { name: "Save", exact: true }).first();
	await expect(save).toBeEnabled();
	await page.keyboard.press("Enter");
	await expect(save).toBeEnabled();
	expect((await settings(page)).mediaSize).toBe(60);
	await save.click();
	await expect.poll(async () => (await settings(page)).mediaSize).toBe(61);
});

for (const accept of [true, false]) {
	test(`surprise upgrade keeps a classic profile and remembers the choice (${accept})`, async ({
		page,
	}) => {
		await page.goto("/test/browser/settings.html");
		await page.getByRole("button", { name: "Overlay", exact: true }).click();
		await expect(page.locator(".overlay-caption")).toBeVisible();
		await page.evaluate(() => {
			const key = "test-store:settings.json";
			const store = JSON.parse(localStorage.getItem(key) ?? "{}");
			// Saved by a version older than the look settings.
			store.settings = {
				guildId: store.settings.guildId,
				token: store.settings.token,
				wsUrl: store.settings.wsUrl,
				clientId: store.settings.clientId,
				schemaVersion: 16,
				mediaSize: 52,
				volume: 42,
				bgEnabled: true,
			};
			localStorage.setItem(key, JSON.stringify(store));
		});
		await page.reload();
		await page.getByRole("button", { name: "Overlay", exact: true }).click();
		const offer = page.getByRole("button", { name: "Give it a try" });
		await expect(offer).toBeVisible();

		// The look can still change between the update and the answer.
		await page.locator('[data-slot="slider"] input[type="range"]').first().press("ArrowRight");
		await expect(offer).toHaveCount(0);
		await page.getByRole("button", { name: "Save", exact: true }).click();
		await expect.poll(async () => (await settings(page)).mediaSize).toBe(53);
		await expect(offer).toBeVisible();

		await (accept ? offer : page.getByRole("button", { name: "Keep my style" })).click();
		await expect(offer).toHaveCount(0);
		await page.reload();
		await page.getByRole("button", { name: "Overlay", exact: true }).click();
		await expect(page.locator(".memo-preview-stage")).toBeVisible();
		await expect(offer).toHaveCount(0);
		expect(await settings(page)).toMatchObject({
			authorStyle: accept ? "lettering" : "badge",
			mediaSize: 53,
			volume: 42,
			bgEnabled: !accept,
		});
		const { profiles, backups } = await page.evaluate(() =>
			JSON.parse(localStorage.getItem("test-store:overlay-profiles.json") ?? "{}"),
		);
		const saved = (mediaSize: number) =>
			expect.objectContaining({
				settings: expect.objectContaining({ authorStyle: "badge", mediaSize, bgEnabled: true }),
			});
		// The display of the update, then the one edited since, which Surprise replaced.
		expect(profiles).toEqual([saved(52)]);
		expect(backups).toEqual(accept ? [saved(53)] : undefined);
		if (accept) {
			await page.getByRole("button", { name: "Overlay profiles", exact: true }).click();
			await expect(page.getByText("Before the Surprise effect", { exact: true })).toBeVisible();
			await page.getByRole("button", { name: /^Restore: Display from / }).click();
			await expect
				.poll(() => settings(page))
				.toMatchObject({
					authorStyle: "badge",
					mediaSize: 53,
					offerSurpriseOverlay: false,
					bgEnabled: true,
				});
			await expect(page.locator(".overlay-author-badge")).toBeVisible();
		}
	});
}

test("the surprise offer leaves once the effect is on", async ({ page }) => {
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	await expect(page.locator(".overlay-caption")).toBeVisible();
	await page.evaluate(() => {
		const key = "test-store:settings.json";
		const store = JSON.parse(localStorage.getItem(key) ?? "{}");
		Object.assign(store.settings, { offerSurpriseOverlay: true, authorStyle: "badge" });
		localStorage.setItem(key, JSON.stringify(store));
	});
	await overlay(page);
	const offer = page.getByRole("button", { name: "Give it a try" });
	await expect(offer).toBeVisible();
	await page.evaluate(() => localStorage.setItem("test-fail-save", "1"));
	await offer.click();
	await expect(page.getByText("Failed to save settings", { exact: true })).toHaveCount(1);
	await page.evaluate(() => localStorage.removeItem("test-fail-save"));
	await page.reload();
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	await expect(offer).toBeVisible();
	await page.getByRole("button", { name: "Overlay profiles", exact: true }).click();
	const apply = page.getByRole("button", { name: "Apply profile Surprise effect" });
	await page.evaluate(() => localStorage.setItem("test-fail-save", "1"));
	await apply.click();
	await expect(page.getByText("Could not apply this profile", { exact: true })).toBeVisible();
	// Read at once: a second message for the same failure would leave by itself.
	expect(await page.getByText("Failed to save settings", { exact: true }).count()).toBe(0);
	await page.evaluate(() => localStorage.removeItem("test-fail-save"));
	await apply.click();
	await expect.poll(async () => (await settings(page)).authorStyle).toBe("lettering");
	await page.reload();
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	await expect(page.locator(".overlay-caption")).toBeVisible();
	await expect(offer).toHaveCount(0);
	expect((await settings(page)).offerSurpriseOverlay).toBe(false);
});

test("the usual settings drive the surprise profile, and the replaced display comes back as it was", async ({
	page,
}) => {
	await overlay(page);
	const profiles = page.getByRole("button", { name: "Overlay profiles", exact: true });
	const apply = (name: string) => page.getByRole("button", { name: `Apply profile ${name}` });
	// Relative to the simulated screen, which changes size with the preview.
	const mediaWidth = () =>
		page.evaluate(() => {
			const width = (selector: string) =>
				document.querySelector(selector)?.getBoundingClientRect().width ?? 0;
			return width(".memo-preview-media") / width(".memo-preview-stage");
		});
	const setSize = async (key: "Home" | "End") => {
		await page.getByRole("slider", { name: "Media size", exact: true }).press(key);
		await page.getByRole("button", { name: "Save", exact: true }).click();
	};
	await page.getByRole("button", { name: "Landscape" }).click();

	// A fresh install starts with Surprise: only the other profile can be applied.
	await profiles.click();
	await expect(apply("Surprise effect")).toHaveCount(0);
	await apply("MemeOver Classic").click();
	await expect(page.locator(".overlay-author-badge")).toBeVisible();
	await setSize("Home");
	await expect.poll(async () => (await settings(page)).mediaSize).toBe(10);
	// 10% of the screen height. The preview plays the entrance of each new look first.
	const tenPercent = (0.1 * 9) / 16;
	await expect.poll(mediaWidth).toBeCloseTo(tenPercent, 2);

	await profiles.click();
	await apply("Surprise effect").click();
	await expect(page.locator(".overlay-caption")).toBeVisible();
	await expect.poll(mediaWidth).toBeCloseTo(tenPercent, 2);
	await expect
		.poll(() => settings(page))
		.toMatchObject({ authorStyle: "lettering", mediaSize: 10, textSize: 40 });

	await setSize("End");
	await page.getByRole("slider", { name: "Media opacity" }).press("Home");
	await expect(page.locator(".overlay-stage")).toHaveCSS("opacity", "0");
	await expect(page.getByRole("switch", { name: "Surprise effect" })).toHaveCount(0);
	await page.getByRole("button", { name: "Save", exact: true }).click();
	await expect.poll(async () => (await settings(page)).mediaOpacity).toBe(0);

	await profiles.click();
	// MemeOver Classic only knows its own look. The replaced display also had a size and an opacity.
	await page.getByRole("button", { name: /^Restore: Display from / }).click();
	await expect
		.poll(() => settings(page))
		.toMatchObject({ authorStyle: "badge", mediaSize: 10, mediaOpacity: 100, textSize: 20 });
});

test("every part of the look has its own setting, shown in the preview, and a profile can be undone", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await overlay(page);
	const slider = (name: string) => page.getByRole("slider", { name, exact: true });
	const colors = (name: string) => page.getByRole("group", { name, exact: true });
	const name = page.locator(".overlay-author-name");
	const avatar = page.locator(".overlay-avatar");
	const fontSize = () =>
		name.evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize));

	const before = await fontSize();
	await slider("Name size").press("End");
	expect(await fontSize()).toBeCloseTo(before * 3, 0);
	await colors("Name color").getByRole("button", { name: "Yellow" }).click();
	await expect(name).toHaveCSS("color", "rgb(245, 230, 66)");
	await colors("Glow color").getByRole("button", { name: "Purple" }).click();
	await expect(avatar).toHaveCSS("box-shadow", /rgb\(168, 85, 247\)/);
	// The ring keeps its own color.
	await expect(avatar).toHaveCSS("border-top-color", "rgb(145, 255, 39)");
	// A color that shows nothing yet names the setting to change.
	await slider("Glow size").press("Home");
	await expect(page.getByText("Increase “Glow size” to see this color.")).toBeVisible();
	await slider("Glow size").press("End");

	// The badge is one choice among the others: it keeps all of them.
	await page.getByRole("button", { name: "Badge", exact: true }).click();
	await expect(page.locator(".overlay-author-badge")).toBeVisible();
	await expect(name).toHaveCSS("color", "rgb(245, 230, 66)");

	// Animation settings replay by themselves.
	const media = page.locator(".overlay-media");
	await slider("Entrance duration").press("End");
	await expect(media).toHaveCSS("animation-name", "overlay-surge");
	await expect(media).toHaveCSS("animation-duration", "1.5s");
	await page.getByRole("button", { name: "Bounce", exact: true }).click();
	const stack = page.locator(".overlay-stack");
	await expect(stack).toHaveCSS("animation-name", "overlay-bounce");
	// The duration set by hand stays. The untouched starting size follows the new entrance.
	await expect(slider("Entrance duration")).toHaveValue("1500");
	await expect(slider("Starting size")).toHaveValue("30");

	await page.getByRole("button", { name: "Save", exact: true }).click();
	const custom = {
		authorStyle: "badge",
		nameSize: 300,
		nameColor: "#F5E642",
		haloColor: "#a855f7",
		haloSize: 150,
		entrance: "bounce",
		entranceMs: 1500,
	};
	await expect.poll(() => settings(page)).toMatchObject(custom);

	// Not saved: undoing the profile brings it back as such.
	await slider("Name size").press("Home");
	await page.getByRole("button", { name: "Overlay profiles", exact: true }).click();
	await page.getByRole("button", { name: "Apply profile Surprise effect" }).click();
	await expect
		.poll(() => settings(page))
		.toMatchObject({ authorStyle: "lettering", nameSize: 100, entrance: "surge" });
	await page.getByRole("button", { name: "Undo", exact: true }).click();
	await expect.poll(() => settings(page)).toMatchObject(custom);
	await expect(page.locator(".overlay-author-badge")).toBeVisible();
	await expect(slider("Name size")).toHaveValue("50");
	await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
	expect(await settings(page)).toMatchObject(custom);
});

test("replaced displays are backed up, undoing removes the backup, and the offer to undo leaves with the tab", async ({
	page,
}) => {
	await overlay(page);
	const profiles = page.getByRole("button", { name: "Overlay profiles", exact: true });
	const apply = (name: string) => page.getByRole("button", { name: `Apply profile ${name}` });
	const restore = page.getByRole("button", { name: /^Restore: Display from / });
	// A dismissed toast takes a few frames to leave, so wait for a single one before using it.
	const undo = page
		.locator('[data-sonner-toast][data-removed="false"]')
		.getByRole("button", { name: "Undo", exact: true });
	const backups = () =>
		page.evaluate(() =>
			(
				JSON.parse(localStorage.getItem("test-store:overlay-profiles.json") ?? "{}").backups ?? []
			).map(({ settings }: { settings: { mediaSize: number } }) => settings.mediaSize),
		);
	const size = page.getByRole("slider", { name: "Media size", exact: true });
	const save = page.getByRole("button", { name: "Save", exact: true });

	// The stock looks replace each other without a backup: each one brings the other back.
	await profiles.click();
	await apply("MemeOver Classic").click();
	await expect(undo).toHaveCount(1);
	await profiles.click();
	await expect(apply("Surprise effect")).toBeVisible();
	await expect(page.getByText("Automatic backups", { exact: true })).toHaveCount(0);
	await page.keyboard.press("Escape");

	// A changed one is kept, until the profile is undone.
	const nameSize = page.getByRole("slider", { name: "Name size", exact: true });
	await nameSize.press("End");
	await size.press("Home");
	await save.click();
	await expect.poll(async () => (await settings(page)).mediaSize).toBe(10);
	await profiles.click();
	await apply("Surprise effect").click();
	await expect.poll(backups).toEqual([10]);
	await expect.poll(async () => (await settings(page)).authorStyle).toBe("lettering");
	await expect(undo).toHaveCount(1);
	await undo.click();
	await expect
		.poll(() => settings(page))
		.toMatchObject({ authorStyle: "badge", nameSize: 300, mediaSize: 10 });
	await expect.poll(backups).toEqual([]);

	// Several changes later, the first display is still there.
	await profiles.click();
	await apply("Surprise effect").click();
	await expect.poll(backups).toEqual([10]);
	// The offer comes once the profile is saved. Edits made before that belong to the old display.
	await expect(undo).toHaveCount(1);
	await size.press("End");
	await nameSize.press("Home");
	await save.click();
	await expect.poll(async () => (await settings(page)).mediaSize).toBe(90);
	await profiles.click();
	await apply("MemeOver Classic").click();
	await expect.poll(backups).toEqual([90, 10]);
	await expect.poll(async () => (await settings(page)).nameSize).toBe(100);
	await profiles.click();
	await expect(restore).toHaveCount(2);
	await restore.last().click();
	await expect
		.poll(() => settings(page))
		.toMatchObject({ authorStyle: "badge", nameSize: 300, mediaSize: 10 });

	await expect(undo).toHaveCount(1);
	await page.getByRole("button", { name: "Dashboard", exact: true }).click();
	await expect(undo).toHaveCount(0);
});

test("the display MemeOver Classic held until 1.23 moves to the user's own profiles", async ({
	page,
}) => {
	await overlay(page);
	await page.evaluate(() => {
		const { settings } = JSON.parse(localStorage.getItem("test-store:settings.json") ?? "{}");
		localStorage.setItem(
			"test-store:overlay-profiles.json",
			JSON.stringify({
				profiles: [
					{
						id: "memeover-before-surprise",
						name: "MemeOver Classic",
						settings: { ...settings, authorStyle: "badge", mediaSize: 33 },
						createdAt: 1,
						updatedAt: 1,
					},
				],
			}),
		);
	});
	await page.reload();
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	await page.getByRole("button", { name: "Overlay profiles", exact: true }).click();
	await expect(page.getByText("MemeOver Classic", { exact: true })).toHaveCount(1);
	await expect(page.getByText("Before the Surprise effect", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Apply", exact: true }).last().click();
	await expect.poll(() => settings(page)).toMatchObject({ authorStyle: "badge", mediaSize: 33 });
});

for (const platform of ["MacIntel", "Linux x86_64"]) {
	test(`shortcut recording on ${platform} keeps AZERTY labels, conflicts and Enter across reload`, async ({
		page,
	}) => {
		const mac = platform === "MacIntel";
		const linux = platform === "Linux x86_64";
		await page.addInitScript((name) => {
			Object.defineProperties(navigator, {
				platform: { value: name },
				userAgent: { value: `Mozilla/5.0 (${name})` },
				userAgentData: { value: { platform: name } },
			});
		}, platform);
		await page.goto("/test/browser/settings.html");
		const open = page.getByRole("button", { name: "Settings", exact: true });
		await open.click();
		const skip = page.getByRole("button", {
			name: /^(Set|Change) shortcut for Skip current media/i,
		});
		const pause = page.getByRole("button", {
			name: /^(Set|Change) shortcut for Pause or resume playback/i,
		});
		const mute = page.getByRole("button", {
			name: /^(Set|Change) shortcut for Mute or unmute overlay/i,
		});
		const reset = page.getByRole("button", { name: "Reset all", exact: true });
		const letter = { key: "A", code: "KeyQ", shiftKey: true, metaKey: mac, ctrlKey: !mac };
		const comma = { key: ",", code: "KeyM", ctrlKey: true };
		const mainEnter = { key: "Enter", code: "Enter", ctrlKey: true };
		const keypadEnter = { ...mainEnter, code: "NumpadEnter", location: 3 };
		const body = page.locator("body");
		await skip.click();
		await body.dispatchEvent("keydown", letter);
		await expect(skip).toContainText("A");
		await expect
			.poll(async () => (await settings(page)).shortcuts.skipCurrent)
			.toMatch(/\[KeyQ:A\]$/);
		await expect(reset).toBeEnabled();
		await pause.click();
		await expect(reset).toBeDisabled();
		await body.dispatchEvent("keydown", {
			...letter,
			key: mac ? "Q" : "A",
			code: mac ? "KeyQ" : "KeyA",
		});
		await expect(page.getByRole("alert").filter({ hasText: "Skip current media" })).toBeVisible();
		await body.dispatchEvent("keydown", keypadEnter);
		if (linux) {
			await expect(
				page.getByRole("alert").filter({ hasText: "This key is not supported" }),
			).toBeVisible();
			await expect(reset).toBeDisabled();
			await body.dispatchEvent("keydown", mainEnter);
		}
		await expect
			.poll(async () => (await settings(page)).shortcuts.toggleLocalPause)
			.toMatch(linux ? /\[Enter\]$/ : /\[NumpadEnter\]$/);
		await expect(reset).toBeEnabled();
		await page.getByRole("button", { name: "Set shortcut for Clear queue" }).click();
		await body.dispatchEvent("keydown", mainEnter);
		if (mac) {
			await expect
				.poll(async () => (await settings(page)).shortcuts.clearQueue)
				.toMatch(/\[Enter\]$/);
		} else {
			await expect(
				page.getByRole("alert").filter({ hasText: "Pause or resume playback" }),
			).toBeVisible();
			await page.getByRole("button", { name: "Cancel", exact: true }).click();
		}
		await mute.click();
		await body.dispatchEvent("keydown", comma);
		await expect
			.poll(async () => (await settings(page)).shortcuts.toggleOverlayMute)
			.toMatch(/\[KeyM:Comma\]$/);
		await page.reload();
		await open.click();
		await expect(skip).toContainText("A");
		await expect(mute).toContainText(",");
		if (mac) await expect(pause).toContainText(/numpadenter/i);
		else await expect(pause).not.toContainText(/numpadenter/i);
	});
}

test("shortcuts can be recorded with the mouse from the playback dock", async ({ page }) => {
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Configure keyboard shortcuts" }).click();
	const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
	const skip = dialog.getByRole("button", {
		name: /^(Set|Change|Recording) shortcut for Skip current/,
	});
	await skip.click();
	await expect(skip).toHaveAttribute("aria-pressed", "true");
	// Escape only leaves the recording: the dialog stays for the next key press.
	await page.keyboard.press("Escape");
	await expect(skip).toHaveAttribute("aria-pressed", "false");
	await expect(dialog).toBeVisible();
	await skip.click();
	await page.keyboard.press("Control+Shift+K");
	await expect(skip).toContainText("K");
	await expect.poll(async () => (await settings(page)).shortcuts.skipCurrent).toMatch(/\[KeyK\]$/);
	await expect(dialog).toBeVisible();
	// Every other application would lose a combination like this one.
	const pause = dialog.getByRole("button", {
		name: /^(Set|Recording) shortcut for Pause or resume/,
	});
	await pause.click();
	await page.keyboard.press("Control+C");
	await expect(dialog.getByRole("alert")).toContainText("Your apps already use this combination");
	expect((await settings(page)).shortcuts.toggleLocalPause).toBeNull();
});

test("recording a shortcut keeps the keyboard focus while it is saved", async ({ page }) => {
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	const skip = page.getByRole("button", {
		name: /^(Set|Change|Recording) shortcut for Skip current/,
	});
	await page.evaluate(() => localStorage.setItem("test-defer-settings-save", "1"));
	await skip.press("Enter");
	await expect(skip).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("Control+Shift+K");
	await expect
		.poll(() => page.evaluate(() => localStorage.getItem("test-settings-save-pending")))
		.toBe("1");
	await expect(skip).toHaveAttribute("aria-disabled", "true");
	await expect(skip).toBeFocused();
	await page.evaluate(() =>
		(window as unknown as { testSettingsReleaseSave: () => void }).testSettingsReleaseSave(),
	);
	await expect(skip).not.toHaveAttribute("aria-disabled");
	await expect(skip).toBeFocused();
});

test("leaving a recording row cancels it and resumes global shortcuts", async ({ page }) => {
	// With the native flag, this page also owns the global shortcuts, like the overlay does.
	await page.addInitScript(() => Object.assign(window, { isTauri: true }));
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	const skip = page.getByRole("button", {
		name: /^(Set|Change|Recording) shortcut for Skip current/,
	});
	await skip.click();
	await page.keyboard.press("Control+Shift+K");
	await expect.poll(async () => (await settings(page)).shortcuts.skipCurrent).toMatch(/\[KeyK\]$/);
	await page.evaluate(() => {
		const calls: string[] = [];
		const ipc = (window as unknown as { __TAURI_INTERNALS__: { invoke: unknown } })
			.__TAURI_INTERNALS__;
		const invoke = ipc.invoke as (command: string, ...rest: unknown[]) => unknown;
		ipc.invoke = (command: string, ...rest: unknown[]) => {
			if (command.startsWith("plugin:global-shortcut|") || command.startsWith("plugin:window|"))
				calls.push(command.split("|")[1]);
			return invoke(command, ...rest);
		};
		Object.assign(window, { testShortcutCalls: calls });
	});
	const lastCall = (name: RegExp) =>
		page.evaluate(
			(source) =>
				(window as unknown as { testShortcutCalls: string[] }).testShortcutCalls
					.filter((call) => new RegExp(source).test(call))
					.pop(),
			name.source,
		);

	// Closing may only hide the window, while a sign-in or an update continues.
	await skip.click();
	await expect.poll(() => lastCall(/register/)).toBe("unregister_all");
	await page.evaluate(() =>
		(window as unknown as { testEmit: (event: string, id: number) => void }).testEmit(
			"settings-close-requested",
			1,
		),
	);
	await expect.poll(() => lastCall(/destroy|hide/)).toBe("destroy");
	await expect(skip).toHaveAttribute("aria-pressed", "false");
	await expect.poll(() => lastCall(/register/)).toBe("register");

	// The dock's dialog covers the row.
	await skip.click();
	await expect.poll(() => lastCall(/register/)).toBe("unregister_all");
	await page.getByRole("button", { name: "Configure keyboard shortcuts" }).click();
	await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
	await expect.poll(() => lastCall(/register/)).toBe("register");
	await page.keyboard.press("Control+Shift+L");
	await expect(page.locator('[aria-pressed="true"]').filter({ hasText: "Press keys" })).toHaveCount(
		0,
	);
	expect((await settings(page)).shortcuts.skipCurrent).toMatch(/\[KeyK\]$/);
});
