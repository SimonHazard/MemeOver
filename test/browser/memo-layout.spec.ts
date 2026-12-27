import { expect, type Locator, type Page, test } from "@playwright/test";
import en from "../../app/src/i18n/locales/en.json";
import fr from "../../app/src/i18n/locales/fr.json";
import { expectSampleHeight, FULL_SAMPLE } from "./preview";

const fixture = "/test/browser/settings.html";

/**
 * Card position before a click, then at each frame of the size transition. The test holds the
 * clock: WebKit on Linux can freeze for longer than the transition lasts.
 */
async function sampleCardPositions(page: Page, trigger: Locator, card: Locator) {
	const top = () => card.evaluate((element) => element.getBoundingClientRect().top + scrollY);
	// The click itself would scroll here, which can move the preview and the card with it.
	await trigger.scrollIntoViewIfNeeded();
	await page.clock.runFor(1000);
	const frames = [await top()];
	await trigger.click();
	for (let elapsed = 0; elapsed < 640; elapsed += 32) {
		await page.clock.runFor(32);
		frames.push(await top());
	}
	return frames;
}

/** Stops the page's own time, which then only moves through `page.clock`. */
const holdClock = (page: Page) => page.clock.pauseAt(Date.now() + 1000);

/** One wheel gesture. Waiting for each event would let a slow runner turn it into several. */
async function flick(page: Page) {
	await Promise.all(Array.from({ length: 5 }, () => page.mouse.wheel(0, 120)));
}

/** A real click: Playwright's own would first scroll the page, which already moves the preview. */
async function movePreviewAside(page: Page, name: string) {
	const box = await page.getByRole("button", { name, exact: true }).boundingBox();
	if (!box) throw new Error("The preview must be across the page");
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
	await expect(page.locator(".memo-display-grid")).not.toHaveAttribute("data-hero");
}

for (const reducedMotion of ["no-preference", "reduce"] as const) {
	test(`overlay keeps chevrons centered and respects ${reducedMotion} motion`, async ({ page }) => {
		await page.setViewportSize({ width: 800, height: 800 });
		await page.emulateMedia({ reducedMotion });
		await page.addInitScript(() => localStorage.setItem("lang", "fr"));
		await page.clock.install();
		await page.goto(fixture);
		await page.getByRole("navigation").getByRole("button", { name: fr.tabs.overlay }).click();
		const triggers = page.locator("[data-overlay-section]");
		await expect(triggers).toHaveCount(9);
		await page.evaluate(() => document.fonts.ready);
		const offsets = await triggers.evaluateAll((buttons) =>
			buttons.map((button) => {
				const heading = button.getBoundingClientRect();
				const icon = button.querySelector("svg")?.getBoundingClientRect();
				if (!icon) throw new Error("Missing section chevron");
				return Math.abs(heading.y + heading.height / 2 - icon.y - icon.height / 2);
			}),
		);
		expect(Math.max(...offsets)).toBeLessThan(0.5);

		await holdClock(page);
		const dismiss = page.getByRole("button", { name: fr.notice.fullscreen_dismiss });
		const firstCard = page.locator(".memo-display-fields > [data-slot='card']").first();
		const placement = page.getByRole("button", { name: fr.display.group_placement, exact: true });
		const nextCard = page.locator("[data-slot='card']").filter({
			has: page.getByRole("button", { name: fr.display.group_author, exact: true }),
		});
		for (const { trigger, card, direction } of [
			{ trigger: dismiss, card: firstCard, direction: -1 },
			{ trigger: placement, card: nextCard, direction: -1 },
			{ trigger: placement, card: nextCard, direction: 1 },
		]) {
			const frames = await sampleCardPositions(page, trigger, card);
			const start = frames[0];
			const travel = direction * (frames[frames.length - 1] - start);
			expect(travel).toBeGreaterThan(30);
			const intermediate = frames.some((top) => {
				const progress = direction * (top - start);
				return progress > 2 && progress < travel - 2;
			});
			expect(intermediate).toBe(reducedMotion === "no-preference");
		}
		await page.clock.resume();

		await expect(placement).toHaveAttribute("aria-expanded", "true");
		await expect(dismiss).toBeHidden();
		await page.reload();
		await page.getByRole("navigation").getByRole("button", { name: fr.tabs.overlay }).click();
		await expect(placement).toBeVisible();
		await expect(dismiss).toBeHidden();
	});
}

test("the fixed preview stays anchored during the overlay tab fade", async ({ page }) => {
	await page.setViewportSize({ width: 640, height: 600 });
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto(fixture);
	// Freeze the entrance on mount so even a slow browser measures the transition.
	const tab = page.getByRole("button", { name: en.tabs.overlay, exact: true });
	const sample = await tab.evaluateHandle(() => {
		const observer = new MutationObserver(() => {
			const dock = document.querySelector(".memo-preview-dock");
			const stage = dock?.closest("main > div");
			const animation = stage?.getAnimations()[0];
			if (!dock || !stage || !animation) return;
			observer.disconnect();
			animation.pause();
			animation.currentTime = 0;
			const { bottom, right } = dock.getBoundingClientRect();
			const opacity = Number(getComputedStyle(stage).opacity);
			animation.finish();
			const end = dock.getBoundingClientRect();
			result.frame = { opacity, dx: right - end.right, dy: bottom - end.bottom };
		});
		const result: { frame?: { opacity: number; dx: number; dy: number } } = {};
		observer.observe(document.body, { childList: true, subtree: true });
		return result;
	});
	await tab.click();
	await expect(page.locator(".memo-preview-dock")).toHaveCSS("position", "fixed");
	const frame = await sample.evaluate((result) => result.frame);
	expect(frame?.opacity).toBeLessThan(1);
	expect(frame).toMatchObject({ dx: 0, dy: 0 });
});

test("the tab fade starts on the new page without widening the window", async ({ page }) => {
	await page.setViewportSize({ width: 960, height: 800 });
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto(fixture);
	const outgoing = page.locator(".memo-dashboard-layout");
	await expect(outgoing).toBeVisible();
	const starts = await page.evaluateHandle(() => {
		const starts: { outgoing: boolean; overflow: number }[] = [];
		const animate = Element.prototype.animate;
		Element.prototype.animate = function (...args) {
			const animation = animate.apply(this, args);
			if (this.matches("main > div")) {
				const { scrollWidth, clientWidth } = document.documentElement;
				starts.push({
					outgoing: document.querySelector(".memo-dashboard-layout") !== null,
					overflow: scrollWidth - clientWidth,
				});
			}
			return animation;
		};
		return starts;
	});
	await page.getByRole("button", { name: en.tabs.stream, exact: true }).click();
	await expect(outgoing).toBeHidden();
	await expect.poll(() => starts.jsonValue()).toEqual([{ outgoing: false, overflow: 0 }]);
});

for (const signedIn of [false, true]) {
	test(`switching the connection method slides the history without a jump (${signedIn ? "server list" : "sign-in"})`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: 800, height: 900 });
		await page.emulateMedia({ reducedMotion: "no-preference" });
		await page.addInitScript((signedIn) => {
			localStorage.setItem("connection-method", "discord");
			localStorage.setItem("test-discord-status", "available");
			if (signedIn) localStorage.setItem("test-discord-signed-in", "1");
		}, signedIn);
		await page.clock.install();
		await page.goto(fixture);
		const history = page.getByRole("heading", { name: en.history.title, exact: true });
		const change = page.getByRole("button", { name: en.connection.change, exact: true });
		await expect(change).toBeVisible();
		await holdClock(page);
		// Sampling the opening also waits for it to end.
		await sampleCardPositions(page, change, history);
		for (const name of [en.connection.methodCode, en.connection.methodDiscord]) {
			const tab = page.getByRole("tab", { name, exact: true });
			const frames = await sampleCardPositions(page, tab, history);
			const [start, end] = [frames[0], frames[frames.length - 1]];
			expect(Math.abs(end - start)).toBeGreaterThan(15);
			expect(frames.some((top) => Math.min(Math.abs(top - start), Math.abs(top - end)) > 5)).toBe(
				true,
			);
			expect(Math.min(...frames)).toBeGreaterThan(Math.min(start, end) - 1);
			expect(Math.max(...frames)).toBeLessThan(Math.max(start, end) + 1);
		}
	});
}

test("the compact preview docks independently of the overlay draft", async ({ page }) => {
	await page.setViewportSize({ width: 640, height: 844 });
	await page.goto(fixture);
	await page.getByRole("button", { name: en.tabs.overlay, exact: true }).click();
	const dock = page.locator(".memo-preview-dock");
	const grip = dock.getByRole("button", { name: en.display.preview, exact: true });
	const size = page.getByRole("slider", { name: en.display.size, exact: true });
	const sample = dock.locator(".memo-preview-sample");
	const overlayPosition = (await sample.getAttribute("style")) ?? "";
	await expect(dock).toHaveAttribute("data-corner", "bottom-right");
	await grip.press("ArrowUp");
	await expect(dock).toHaveAttribute("data-corner", "top-right");
	await expect(grip).toBeFocused();
	await grip.click();
	await dock.getByRole("button", { name: en.display.position_bottom_left, exact: true }).click();
	await expect(grip).toBeFocused();
	await expect(dock).toHaveAttribute("data-corner", "bottom-left");
	await expect(sample).toHaveAttribute("style", overlayPosition);

	await size.press("End");
	await expect(size).toHaveValue("90");
	const handle = await grip.boundingBox();
	if (!handle) throw new Error("The preview handle must be visible");
	await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
	await page.mouse.down();
	await page.mouse.move(551, 55, { steps: 8 });
	await page.mouse.up();
	await expect(dock).toHaveAttribute("data-corner", "top-right");
	await expect(size).toBeFocused();
	await expect(size).toHaveValue("90");
	await expectSampleHeight(dock, FULL_SAMPLE);

	await page.setViewportSize({ width: 960, height: 700 });
	await expect(grip).toBeHidden();
	await expect(dock).toBeVisible();
	await expectSampleHeight(dock, FULL_SAMPLE);
	await page.setViewportSize({ width: 640, height: 844 });
	const notice = page.locator(".memo-display [data-slot='alert']").first();
	await expect
		.poll(() =>
			notice.evaluate((element) => {
				const height = element.getBoundingClientRect().height;
				return (element.parentElement?.clientHeight ?? 0) >= Math.floor(height);
			}),
		)
		.toBe(true);
});

test("the placement grid stays clickable with the preview inline or docked on either side", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 560 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.addInitScript(() => localStorage.setItem("lang", "fr"));
	await page.goto(fixture);
	await page.getByRole("navigation").getByRole("button", { name: fr.tabs.overlay }).click();

	const dock = page.locator(".memo-preview-dock");
	const grip = dock.getByRole("button", { name: fr.display.preview, exact: true });
	const placement = page.locator(".memo-position-grid");
	for (const [width, preview, position] of [
		[390, "inline", fr.display.position_bottom_right],
		[640, "bottom-right", fr.display.position_right],
		[640, "bottom-left", fr.display.position_bottom_left],
	] as const) {
		await page.setViewportSize({ width, height: 560 });
		if (preview === "inline") {
			await expect(dock).toHaveCSS("position", "static");
		} else {
			if (preview === "bottom-left") await grip.press("ArrowLeft");
			await expect(dock).toHaveCSS("position", "fixed");
			await expect(dock).toHaveAttribute("data-corner", preview);
		}
		const button = placement.getByRole("button", { name: position, exact: true });
		await expect(button).toHaveAttribute("aria-pressed", "false");
		// Scroll the button just above the playback dock, level with the preview, then click without
		// Playwright adjusting the scroll position to work around an obstruction.
		await button.evaluate((element) => {
			const { top, height } = element.getBoundingClientRect();
			const dockTop = document.querySelector(".memo-playback-dock")?.getBoundingClientRect().top;
			if (dockTop === undefined) throw new Error("The playback dock must be rendered");
			window.scrollBy(0, top + height / 2 - (dockTop - 24));
		});
		const bounds = await button.boundingBox();
		if (!bounds) throw new Error("The position button must be rendered");
		await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
		await expect(button).toHaveAttribute("aria-pressed", "true");
	}
});

test("overlay sections remember their state for the window session and navigation stays pinned", async ({
	page,
}) => {
	await page.setViewportSize({ width: 960, height: 560 });
	await page.goto(fixture);
	const nav = page.getByRole("navigation");
	const overlay = nav.getByRole("button", { name: en.tabs.overlay, exact: true });
	await overlay.click();
	const closed = page.locator('[data-overlay-section][aria-expanded="false"]');
	const placement = page.getByRole("button", { name: en.display.group_placement, exact: true });
	const types = page.getByRole("button", { name: en.display.group_types, exact: true });
	const timing = page.getByRole("button", { name: en.display.group_timing, exact: true });
	await expect(placement).toHaveAttribute("aria-expanded", "true");
	await expect(closed).toHaveCount(8);
	await placement.press("Enter");
	await expect(placement).toHaveAttribute("aria-expanded", "false");
	await types.click();
	await timing.click();
	await expect(closed).toHaveCount(7);
	// The page grows while the sections open.
	await expect
		.poll(() =>
			page.evaluate(() => {
				window.scrollTo(0, document.documentElement.scrollHeight);
				return scrollY;
			}),
		)
		.toBeGreaterThan(300);
	await expect.poll(() => nav.evaluate((element) => element.getBoundingClientRect().top)).toBe(0);
	await nav.getByRole("button", { name: en.tabs.dashboard, exact: true }).click();
	await overlay.click();
	await expect(placement).toHaveAttribute("aria-expanded", "false");
	await expect(types).toHaveAttribute("aria-expanded", "true");
	await page.reload();
	await overlay.click();
	await expect(placement).toHaveAttribute("aria-expanded", "true");
	await expect(closed).toHaveCount(8);
});

test("wide French layouts align the Stream and server cards and balance the Overlay columns", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.addInitScript(() => localStorage.setItem("lang", "fr"));
	await page.goto(fixture);
	const nav = page.getByRole("navigation");

	async function boxes(tiles: Locator, count: number) {
		await expect(tiles).toHaveCount(count);
		await page.evaluate(() => document.fonts.ready);
		return tiles.evaluateAll((elements) =>
			elements.map((element) => {
				const { x, y, width, height } = element.getBoundingClientRect();
				return { x, y, width, height };
			}),
		);
	}

	await nav.getByRole("button", { name: fr.tabs.stream, exact: true }).click();
	const streamTiles = page.locator('.memo-stream-grid > [data-slot="card"]');
	const [source, twitch, mute, help] = await boxes(streamTiles, 4);
	for (const tile of [twitch, mute]) {
		expect(tile.x).toBeGreaterThan(source.x);
		expect(tile.y).toBeCloseTo(source.y, 0);
		expect(tile.width).toBeCloseTo(source.width, 0);
		expect(tile.height).toBeCloseTo(source.height, 0);
	}
	expect(help.y).toBeGreaterThan(source.y + source.height);
	expect(help.width).toBeCloseTo(mute.x + mute.width - source.x, 0);

	const sourceToggle = page.getByRole("switch", {
		name: fr.stream.browserSource.title,
		exact: true,
	});
	await sourceToggle.click();
	await expect(sourceToggle).toBeChecked();
	const [sourceEnabled, twitchBelow, muteBelow] = await boxes(streamTiles, 4);
	expect(sourceEnabled.width).toBeCloseTo(help.width, 0);
	expect(twitchBelow.y).toBeGreaterThan(sourceEnabled.y + sourceEnabled.height);
	expect(muteBelow.x).toBeGreaterThan(twitchBelow.x);
	expect(muteBelow.y).toBeCloseTo(twitchBelow.y, 0);
	expect(muteBelow.width).toBeCloseTo(twitchBelow.width, 0);
	expect(muteBelow.height).toBeCloseTo(twitchBelow.height, 0);
	await nav.getByRole("button", { name: fr.tabs.server, exact: true }).click();
	const [progress, ...serverCards] = await boxes(
		page.locator('.memo-server-grid [data-slot="card"]'),
		8,
	);
	for (const index of [0, 2, 4]) {
		const [left, right] = serverCards.slice(index, index + 2);
		expect(right.x).toBeGreaterThan(left.x);
		expect(right.y).toBeCloseTo(left.y, 0);
		expect(right.width).toBeCloseTo(left.width, 0);
		expect(right.height).toBeCloseTo(left.height, 0);
		expect(left.width).toBeCloseTo(progress.width, 0);
	}

	await nav.getByRole("button", { name: fr.tabs.overlay, exact: true }).click();
	await page.emulateMedia({ reducedMotion: "reduce" });
	await movePreviewAside(page, fr.display.preview_reduce);
	const [preview, fields] = await boxes(page.locator(".memo-display-grid > *"), 2);
	expect(fields.x).toBeGreaterThan(preview.x);
	expect(fields.y).toBeCloseTo(preview.y, 0);
	expect(fields.width).toBeCloseTo(preview.width, 0);
});

test("all five routes fit a narrow French window and its short dialogs can scroll", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.addInitScript(() => {
		localStorage.setItem("lang", "fr");
		localStorage.setItem("theme", "dark");
	});
	await page.goto(fixture);
	const nav = page.getByRole("navigation");
	await page.evaluate(() => {
		document.documentElement.style.fontSize = "20px";
	});
	const titles = {
		dashboard: fr.history.title,
		overlay: fr.display.group_placement,
		stream: fr.stream.browserSource.title,
		server: fr.server.status.title,
		settings: fr.settings.title,
	};
	for (const key of Object.keys(titles) as (keyof typeof titles)[]) {
		const name = fr.tabs[key];
		const route = nav.getByRole("button", { name, exact: true });
		await route.click();
		await expect(route).toHaveAttribute("aria-current", "page");
		await expect(
			page.getByRole("heading", { name: titles[key], exact: true }).first(),
		).toBeVisible();
		if (key === "overlay" || key === "stream") {
			await expect(page.getByRole("heading", { name, exact: true })).toHaveCount(0);
		}
		// The page clips sideways overflow, so only its own box still reports it.
		await expect.poll(() => page.locator("main").evaluate((main) => main.scrollWidth)).toBe(390);
	}
	const settings = nav.getByRole("button", { name: fr.tabs.settings, exact: true });
	await settings.click();
	const clear = page.getByRole("button", { name: fr.about.clearLocalHistory, exact: true });
	await page.setViewportSize({ width: 600, height: 170 });
	await clear.click();
	const dialog = page.getByRole("alertdialog");
	await expect(dialog).toBeVisible();
	const action = dialog.getByRole("button", { name: fr.about.clearLocalHistory, exact: true });
	await action.scrollIntoViewIfNeeded();
	await expect(action).toBeInViewport();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(clear).toBeFocused();
});

test("preview, positions and size fit one screen once the preview moves aside", async ({
	page,
}) => {
	await page.setViewportSize({ width: 960, height: 700 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.addInitScript(() => localStorage.setItem("lang", "fr"));
	await page.goto(fixture);
	await page.getByRole("navigation").getByRole("button", { name: fr.tabs.overlay }).click();
	await page.evaluate(() => document.fonts.ready);
	const dismiss = page.getByRole("button", { name: fr.notice.fullscreen_dismiss });
	const preview = page.locator(".memo-preview-dock");
	const positions = page.locator(".memo-position-grid").getByRole("button");
	const size = page.locator("[data-slot='slider']").first();
	await movePreviewAside(page, fr.display.preview_reduce);

	async function expectFirstScreen() {
		await expect(positions).toHaveCount(9);
		for (const control of [preview, size, ...(await positions.all())]) {
			await expect(control).toBeInViewport({ ratio: 1 });
		}
		expect(await page.evaluate(() => scrollY)).toBe(0);
		const left = await preview.boundingBox();
		const right = await positions.first().boundingBox();
		expect((left?.x ?? 0) + (left?.width ?? 0)).toBeLessThan(right?.x ?? 0);
	}
	await expect(dismiss).toBeVisible();
	await expectFirstScreen();
	await dismiss.click();
	await expect(dismiss).toBeHidden();
	await expectFirstScreen();
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
	test(`one scroll gesture moves the wide preview beside the form and a new one brings it back (${reducedMotion})`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: 960, height: 700 });
		await page.emulateMedia({ reducedMotion });
		await page.addInitScript(() => localStorage.setItem("lang", "fr"));
		await page.goto(fixture);
		await page.getByRole("navigation").getByRole("button", { name: fr.tabs.overlay }).click();
		const preview = page.locator(".memo-preview-dock");
		const grid = page.locator(".memo-display-grid");
		const placement = page.locator(".memo-position-grid");
		const width = async (element: Locator) => (await element.boundingBox())?.width ?? 0;
		const wide = async () => Math.abs((await width(preview)) - (await width(grid))) < 1;
		const beside = async () => {
			const [left, right] = [await preview.boundingBox(), await placement.boundingBox()];
			return !!left && !!right && left.x + left.width < right.x && !(await wide());
		};

		// With the notice still open, the preview and its controls clear the playback dock.
		await expect.poll(wide).toBe(true);
		await expect
			.poll(async () => {
				const [card, dock] = [
					await preview.boundingBox(),
					await page.locator(".memo-playback-dock").boundingBox(),
				];
				return !!card && !!dock && card.y + card.height <= dock.y;
			})
			.toBe(true);

		// The rest of the gesture, like trackpad momentum, does not carry the form away.
		await page.mouse.move(480, 400);
		await flick(page);
		await expect.poll(beside).toBe(true);
		expect(await page.evaluate(() => scrollY)).toBe(0);
		await expect(placement).toBeInViewport({ ratio: 1 });

		// The next gesture scrolls the form, and returning to the top leaves the preview aside.
		await page.waitForTimeout(300);
		await page.mouse.wheel(0, 300);
		await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
		await page.waitForTimeout(300);
		await page.mouse.wheel(0, -600);
		await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
		expect(await beside()).toBe(true);
		await page.waitForTimeout(300);
		await page.mouse.wheel(0, -120);
		await expect.poll(wide).toBe(true);
	});
}

test("a slow layout does not let the rest of the gesture scroll the form", async ({ page }) => {
	await page.setViewportSize({ width: 960, height: 700 });
	await page.goto(fixture);
	await page.getByRole("button", { name: en.tabs.overlay, exact: true }).click();
	const grid = page.locator(".memo-display-grid");
	await expect(grid).toHaveAttribute("data-hero", "true");
	// Moving the preview blocks the page for longer than the pause between two gestures, and the
	// next event of the gesture arrives before the page draws again.
	const held = await grid.evaluateHandle((element) => {
		const held: boolean[] = [];
		new MutationObserver(() => {
			const until = performance.now() + 400;
			while (performance.now() < until);
			const wheel = new WheelEvent("wheel", { deltaY: 120, bubbles: true, cancelable: true });
			element.dispatchEvent(wheel);
			held.push(wheel.defaultPrevented);
		}).observe(element, { attributeFilter: ["data-hero"] });
		return held;
	});
	await page.mouse.move(480, 400);
	await flick(page);
	await expect(grid).not.toHaveAttribute("data-hero");
	expect(await held.jsonValue()).toEqual([true]);
	// Longer than a smooth scroll takes to start.
	await page.waitForTimeout(300);
	expect(await page.evaluate(() => scrollY)).toBe(0);

	await page.mouse.wheel(0, 300);
	await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
});

test("the preview moves aside from its button and for keyboard users", async ({ page }) => {
	await page.setViewportSize({ width: 960, height: 700 });
	await page.goto(fixture);
	await page.getByRole("button", { name: en.tabs.overlay, exact: true }).click();
	const grid = page.locator(".memo-display-grid");
	const reduce = page.getByRole("button", { name: en.display.preview_reduce, exact: true });
	const enlarge = page.getByRole("button", { name: en.display.preview_enlarge, exact: true });
	await expect(grid).toHaveAttribute("data-hero", "true");
	await movePreviewAside(page, en.display.preview_reduce);
	await enlarge.press("Enter");
	await expect(grid).toHaveAttribute("data-hero", "true");
	await expect(reduce).toBeFocused();

	// Tabbing past the preview reaches the first setting beside it.
	const first = page.getByRole("button", { name: en.display.group_placement, exact: true });
	for (let i = 0; i < 12 && !(await first.evaluate((el) => el === document.activeElement)); i++) {
		await page.keyboard.press(process.platform === "darwin" ? "Alt+Tab" : "Tab");
	}
	await expect(first).toBeFocused();
	await expect(grid).not.toHaveAttribute("data-hero");
	await expect(first).toBeInViewport({ ratio: 1 });
});

test("the preview sample follows the draft before it is saved", async ({ page }) => {
	await page.setViewportSize({ width: 960, height: 700 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(fixture);
	await page.getByRole("navigation").getByRole("button", { name: en.tabs.overlay }).click();
	await movePreviewAside(page, en.display.preview_reduce);
	const stage = page.locator(".memo-preview-stage");
	const sample = stage.locator(".memo-preview-media");
	async function place() {
		const [frame, media] = [await stage.boundingBox(), await sample.boundingBox()];
		if (!frame || !media) throw new Error("The preview sample must be rendered");
		return {
			x: (media.x + media.width / 2 - frame.x) / frame.width,
			y: (media.y + media.height / 2 - frame.y) / frame.height,
			height: media.height / frame.height,
			ratio: media.width / media.height,
		};
	}
	const slider = (name: string) => page.getByRole("slider", { name, exact: true });
	const button = (name: string) => page.getByRole("button", { name, exact: true });

	expect((await place()).height).toBeCloseTo(0.6, 1);
	for (const [name, x, y] of [
		[en.display.position_top_left, -1, -1],
		[en.display.position_top, 0, -1],
		[en.display.position_top_right, 1, -1],
		[en.display.position_left, -1, 0],
		[en.display.position_center, 0, 0],
		[en.display.position_right, 1, 0],
		[en.display.position_bottom_left, -1, 1],
		[en.display.position_bottom, 0, 1],
		[en.display.position_bottom_right, 1, 1],
	] as const) {
		await button(name).click();
		const media = await place();
		expect(Math.abs(media.x - 0.5) > 0.2 ? Math.sign(media.x - 0.5) : 0).toBe(x);
		expect(Math.abs(media.y - 0.5) > 0.08 ? Math.sign(media.y - 0.5) : 0).toBe(y);
	}
	await button(en.display.position_center).click();
	await slider(en.display.size).press("Home");
	await expect.poll(async () => (await place()).height).toBeCloseTo(0.1, 1);
	await slider(en.display.size).press("End");
	await expect.poll(async () => (await place()).height).toBeGreaterThan(0.7);

	for (const [name, ratio] of [
		[en.display.aspect_landscape, 16 / 9],
		[en.display.aspect_square, 1],
		[en.display.aspect_portrait, 9 / 16],
	] as const) {
		await button(name).click();
		await expect.poll(async () => (await place()).ratio).toBeCloseTo(ratio, 1);
	}

	const offscreen = stage.getByText(en.display.preview_offscreen_badge, { exact: true });
	await expect(offscreen).toBeHidden();
	await button(en.display.fine_tune_position).click();
	const centered = await place();
	await slider(en.display.offsetY).press("End");
	await expect.poll(async () => (await place()).y - centered.y).toBeCloseTo(0.2, 1);
	await expect(offscreen).toBeVisible();
	for (const [theme, color] of [
		["light", "rgb(255, 255, 255)"],
		["dark", "rgb(0, 0, 0)"],
	]) {
		await page.evaluate(
			(dark) => document.documentElement.classList.toggle("dark", dark),
			theme === "dark",
		);
		await expect(offscreen).toHaveCSS("color", color);
	}
	await page.evaluate(() => document.documentElement.classList.remove("dark"));
	await button(en.display.reset_offset).click();
	await expect(offscreen).toBeHidden();

	// At 60%, the media box still fits: only the author and caption around it are cut.
	await slider(en.display.size).press("Home");
	for (let step = 0; step < 50; step++) await slider(en.display.size).press("ArrowRight");
	await button(en.display.group_text).click();
	await button(en.display.textPos_below).click();
	await slider(en.display.offsetY).press("End");
	await expect(offscreen).toBeVisible();
	await button(en.display.reset_offset).click();

	// The opacity fades the whole group, lettering included.
	await button(en.display.group_appearance).click();
	const group = stage.locator(".overlay-stage");
	await expect(group).toHaveCSS("opacity", "1");
	await slider(en.display.opacity).press("Home");
	await expect(group).toHaveCSS("opacity", "0");
	await expect(stage.getByText(en.display.preview_caption, { exact: true })).toBeVisible();
	const saved = await page.evaluate(
		() => JSON.parse(localStorage.getItem("test-store:settings.json") ?? "{}").settings,
	);
	expect(saved).toMatchObject({ mediaOpacity: 100, mediaSize: 60, position: "center" });
	await button(en.display.save).click();
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					JSON.parse(localStorage.getItem("test-store:settings.json") ?? "{}").settings
						.mediaOpacity,
			),
		)
		.toBe(0);
});

test("the French overlay toolbar and persistent playback dock fit a full queue at 904px and Skip disables cleanly", async ({
	page,
}) => {
	await page.setViewportSize({ width: 904, height: 623 });
	await page.addInitScript(() => localStorage.setItem("lang", "fr"));
	await page.goto(fixture);
	await page.getByRole("navigation").getByRole("button", { name: fr.tabs.overlay }).click();
	const toolbar = page.locator(".memo-overlay-bar");
	await expect(toolbar).toBeVisible();
	const dock = page.locator(".memo-playback-dock");
	const skip = dock.getByRole("button", { name: fr.actions.skipCurrent, exact: true });
	const clear = dock.getByRole("button", { name: fr.actions.clearQueue, exact: true });
	await expect(skip).toBeDisabled();
	await expect(clear).toBeDisabled();
	await page.evaluate(() =>
		(window as unknown as { testEmit: (name: string, value: number) => Promise<void> }).testEmit(
			"queue-size-changed",
			50,
		),
	);
	await expect(skip).toBeEnabled();
	await expect(clear).toBeEnabled();
	await expect(dock.getByText("50", { exact: true })).toBeVisible();
	// A paused queue has nothing on screen to skip.
	const pauseLocally = (paused: boolean) =>
		page.evaluate(
			(value) =>
				(
					window as unknown as { testEmit: (name: string, value: boolean) => Promise<void> }
				).testEmit("local-pause-changed", value),
			paused,
		);
	await pauseLocally(true);
	await expect(skip).toBeDisabled();
	await pauseLocally(false);
	await expect(skip).toBeEnabled();
	await page.evaluate(() => document.fonts.ready);
	const centers = await toolbar.getByRole("button").evaluateAll((buttons) =>
		buttons.map((button) => {
			const box = button.getBoundingClientRect();
			return box.y + box.height / 2;
		}),
	);
	expect(centers).toHaveLength(4);
	expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(1);

	const disabled = await skip.evaluate(async (button: HTMLButtonElement) => {
		await (
			window as unknown as { testEmit: (name: string, value: number) => Promise<void> }
		).testEmit("queue-size-changed", 0);
		return new Promise<{ opacity: string; transition: string }>((resolve) => {
			function inspectFirstDisabledFrame() {
				if (button.disabled) {
					const style = getComputedStyle(button);
					resolve({ opacity: style.opacity, transition: style.transitionProperty });
				} else {
					requestAnimationFrame(inspectFirstDisabledFrame);
				}
			}
			requestAnimationFrame(inspectFirstDisabledFrame);
		});
	});
	expect(disabled).toEqual({ opacity: "0.4", transition: "none" });
});

test("toasts and the floating preview stay clear of the French playback dock", async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem("lang", "fr"));
	await page.goto(fixture);
	await page.getByRole("navigation").getByRole("button", { name: fr.tabs.overlay }).click();
	await page.evaluate(() =>
		(window as unknown as { testEmit: (name: string, value: number) => Promise<void> }).testEmit(
			"queue-size-changed",
			3,
		),
	);
	const dock = page.locator(".memo-playback-dock");
	const gapAbove = async (element: Locator) => {
		const [box, dockBox] = await Promise.all([element.boundingBox(), dock.boundingBox()]);
		return box && dockBox ? dockBox.y - box.y - box.height : Number.NEGATIVE_INFINITY;
	};
	for (const width of [390, 580, 640]) {
		await page.setViewportSize({ width, height: 700 });
		await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
		await dock.getByRole("button", { name: fr.actions.clearQueue, exact: true }).click();
		const toast = page.locator('[data-sonner-toast][data-front="true"]');
		await expect.poll(() => gapAbove(toast)).toBeGreaterThan(0);
		if (width >= 576 && width < 768) {
			expect(await gapAbove(page.locator(".memo-preview-dock"))).toBeGreaterThan(0);
		}
	}
});

test("the playback dock stays pinned and compact on every tab of a narrow window", async ({
	page,
}) => {
	await page.addInitScript(() => localStorage.setItem("lang", "fr"));
	await page.goto(fixture);
	const nav = page.getByRole("navigation");
	const dock = page.locator(".memo-playback-dock");
	for (const width of [320, 390]) {
		await page.setViewportSize({ width, height: 700 });
		for (const tab of ["dashboard", "overlay"] as const) {
			const route = nav.getByRole("button", { name: fr.tabs[tab], exact: true });
			await route.click();
			await expect(route).toHaveAttribute("aria-current", "page");
			await page.evaluate(() => window.scrollTo(0, 0));
			await expect(dock).toBeInViewport({ ratio: 1 });
		}
		// The status on one row, every command on the other.
		expect((await dock.boundingBox())?.height).toBeLessThan(100);
	}
	await expect(dock.getByText(fr.playback.ready, { exact: true })).toBeVisible();

	// The wrapped tabs and dock would cover a tiny window, so the dock scrolls with the page.
	await page.setViewportSize({ width: 600, height: 300 });
	await page.evaluate(() => window.scrollTo(0, 0));
	await expect(dock).not.toBeInViewport();
});

test("the compact toolbar keeps profile drafts, live commands and save within reach", async ({
	page,
}) => {
	await page.setViewportSize({ width: 800, height: 560 });
	await page.goto(fixture);
	await page.getByRole("navigation").getByRole("button", { name: en.tabs.overlay }).click();
	const save = page.getByRole("button", { name: en.display.save, exact: true });
	const profiles = page.getByRole("button", { name: en.display.group_profiles, exact: true });
	const name = page.getByLabel(en.display.profile_name, { exact: true });
	const size = page.getByRole("slider", { name: en.display.size, exact: true });
	await profiles.click();
	await name.fill("Evening");
	await page.keyboard.press("Escape");
	await expect(profiles).toBeFocused();
	await profiles.click();
	await expect(name).toHaveValue("Evening");
	await page.keyboard.press("Escape");

	// Enter creates the profile and leaves the unsaved draft alone.
	await size.press("End");
	await profiles.click();
	await name.press("Enter");
	const evening = page.getByText("Evening", { exact: true });
	await expect(evening).toBeVisible();
	await expect(name).toHaveValue("");
	await name.press("Enter");
	await expect(
		page.getByRole("button", { name: en.display.profile_apply, exact: true }),
	).toHaveCount(1);
	await page.keyboard.press("Escape");
	await expect(save).toBeEnabled();

	await size.press("Home");
	await profiles.click();
	await page.getByRole("button", { name: en.display.profile_apply, exact: true }).click();
	await expect(evening).toBeHidden();
	await expect(profiles).toBeFocused();
	await expectSampleHeight(page, FULL_SAMPLE);
	await expect(size).toHaveValue("90");
	await expect(save).toBeDisabled();

	// A failed save keeps the draft, and the same button retries it.
	await size.press("ArrowLeft");
	await page.evaluate(() => localStorage.setItem("test-fail-save", "1"));
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	await expect(save).toBeInViewport({ ratio: 1 });
	await save.click();
	const toaster = page.locator(".settings-toaster[data-sonner-toaster]");
	await expect(toaster.getByText(en.toast.settingsError, { exact: true })).toBeVisible();
	await expect(size).toHaveValue("89");
	await page.evaluate(() => localStorage.removeItem("test-fail-save"));
	await save.click();
	await expect(save).toBeDisabled();

	await profiles.click();
	// A failed apply keeps the dialog open so it can be retried.
	await page.evaluate(() => localStorage.setItem("test-fail-save", "1"));
	await page.getByRole("button", { name: en.display.profile_apply, exact: true }).click();
	await expect(page.getByText(en.toast.profileApplyError, { exact: true })).toBeVisible();
	await expect(evening).toBeVisible();
	await page.evaluate(() => localStorage.removeItem("test-fail-save"));
	await page.keyboard.press("Escape");
	await expect(evening).toBeHidden();

	await page.getByRole("button", { name: en.health.alive, exact: true }).click();
	const controls = page.getByRole("dialog", { name: en.overlay.controls, exact: true });
	for (const command of [en.overlay.show, en.overlay.reload, en.overlay.close]) {
		await expect(controls.getByRole("button", { name: command, exact: true })).toBeEnabled();
	}
});
