import { expect, type Page, test } from "@playwright/test";

type Native = {
	testEmit: (event: string, payload?: unknown) => Promise<void>;
	testReopenSettings: () => void;
};
const report = (page: Page, value: "backup" | "defaults") =>
	page.evaluate(
		(value) => (window as unknown as Native).testEmit("settings-recovered", value),
		value,
	);
const reopen = (page: Page) =>
	page.evaluate(() => (window as unknown as Native).testReopenSettings());

test("replaced settings are announced until the notice is closed", async ({ page }) => {
	await page.goto("/test/browser/settings.html");
	const notice = page.locator("[data-sonner-toast]");
	await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
	await report(page, "defaults");
	await expect(notice).toContainText("Settings reset");
	await report(page, "backup");
	await expect(notice).toHaveCount(1);
	await expect(notice).toContainText("Settings restored");

	// Rust reports it before the page exists: the notice must come from the first render too.
	await reopen(page);
	await expect(notice).toContainText("Settings restored");
	await notice.getByRole("button", { name: "Close toast" }).click();
	await expect(notice).toHaveCount(0);
	await reopen(page);
	await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
	await page.waitForTimeout(500);
	await expect(notice).toHaveCount(0);
});
