import { expect, type Page, test } from "@playwright/test";

type Native = {
	testEmit: (event: string, payload?: unknown) => Promise<void>;
	testReopenSettings: () => void;
};
const reopen = (page: Page) =>
	page.evaluate(() => (window as unknown as Native).testReopenSettings());

test("each replaced file is announced until its notice is closed", async ({ page }) => {
	await page.goto("/test/browser/settings.html");
	const notices = page.locator("[data-sonner-toast]");
	const settings = notices.filter({ hasText: "Settings restored" });
	const twitch = notices.filter({ hasText: "Twitch disconnected" });
	await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
	await page.evaluate(() =>
		(window as unknown as Native).testEmit("files-recovered", {
			settings: "backup",
			twitch: "defaults",
		}),
	);
	await expect(settings).toContainText("went back to its last copy");
	await expect(twitch).toContainText("Connect your account again");

	// Rust reports them before the page exists: the notices must come from the first render too.
	await reopen(page);
	await expect(notices).toHaveCount(2);
	await twitch.getByRole("button", { name: "Close toast" }).click();
	await expect(twitch).toHaveCount(0);
	await expect(settings).toHaveCount(1);
	await reopen(page);
	await expect(settings).toHaveCount(1);
	await expect(twitch).toHaveCount(0);
	await settings.getByRole("button", { name: "Close toast" }).click();
	await expect(notices).toHaveCount(0);
	await reopen(page);
	await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
	await page.waitForTimeout(500);
	await expect(notices).toHaveCount(0);
});
