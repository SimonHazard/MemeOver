import { expect, test } from "@playwright/test";
import en from "../../app/src/i18n/locales/en.json";
import fr from "../../app/src/i18n/locales/fr.json";

const fixture = "/test/browser/settings.html";

test("the compact preview docks independently of the overlay draft", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(fixture);
	await page.getByRole("button", { name: en.tabs.overlay, exact: true }).click();
	await page.getByRole("button", { name: en.display.group_placement, exact: true }).click();
	const dock = page.locator(".memo-preview-dock");
	const grip = dock.getByRole("button", { name: en.display.preview, exact: true });
	const size = page.getByRole("slider", { name: en.display.size, exact: true });
	const overlayPosition = await dock.locator(".memo-preview-summary").textContent();
	await expect(dock).toHaveAttribute("data-corner", "bottom-right");
	await grip.press("ArrowUp");
	await expect(dock).toHaveAttribute("data-corner", "top-right");
	await expect(grip).toBeFocused();
	await grip.click();
	await dock.getByRole("button", { name: en.display.position_bottom_left, exact: true }).click();
	await expect(grip).toBeFocused();
	await expect(dock).toHaveAttribute("data-corner", "bottom-left");
	await expect(dock.locator(".memo-preview-summary")).toHaveText(overlayPosition ?? "");

	await size.press("End");
	await expect(size).toHaveValue("90");
	const handle = await grip.boundingBox();
	if (!handle) throw new Error("The preview handle must be visible");
	await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
	await page.mouse.down();
	await page.mouse.move(301, 55, { steps: 8 });
	await page.mouse.up();
	await expect(dock).toHaveAttribute("data-corner", "top-right");
	await expect(size).toBeFocused();
	await expect(size).toHaveValue("90");
	await expect(dock.locator(".memo-preview-summary")).toContainText("90%");

	await page.setViewportSize({ width: 960, height: 700 });
	await expect(grip).toBeHidden();
	await expect(dock).toBeVisible();
	await expect(dock.locator(".memo-preview-summary")).toContainText("90%");
	await page.setViewportSize({ width: 390, height: 844 });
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

test("overlay sections remember their state for the window session and navigation stays pinned", async ({
	page,
}) => {
	await page.setViewportSize({ width: 960, height: 560 });
	await page.goto(fixture);
	const nav = page.getByRole("navigation");
	const overlay = nav.getByRole("button", { name: en.tabs.overlay, exact: true });
	await overlay.click();
	const closed = page.locator('[data-overlay-section][aria-expanded="false"]');
	await expect(closed).toHaveCount(8);
	await expect(page.getByRole("heading", { name: en.overlay.controls, exact: true })).toBeVisible();
	const placement = page.getByRole("button", { name: en.display.group_placement, exact: true });
	const types = page.getByRole("button", { name: en.display.group_types, exact: true });
	await placement.press("Enter");
	await types.click();
	await expect(closed).toHaveCount(6);
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300);
	await expect.poll(() => nav.evaluate((element) => element.getBoundingClientRect().top)).toBe(0);
	await nav.getByRole("button", { name: en.tabs.dashboard, exact: true }).click();
	await overlay.click();
	await expect(placement).toHaveAttribute("aria-expanded", "true");
	await expect(types).toHaveAttribute("aria-expanded", "true");
	await page.reload();
	await overlay.click();
	await expect(closed).toHaveCount(8);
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
		await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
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
