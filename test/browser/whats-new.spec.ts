import { expect, test } from "@playwright/test";
import appPackage from "../../app/package.json";

const dialog = (page: import("@playwright/test").Page) =>
	page.getByRole("dialog", { name: "What’s new in MemeOver" });

/** The version query has resolved once the Settings page shows it; only then is silence meaningful. */
async function expectNoNotes(page: import("@playwright/test").Page) {
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	await expect(page.getByText(`v${appPackage.version}`, { exact: true })).toBeVisible();
	await expect(dialog(page)).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
});

test("a minor update shows the notes since the previous version once", async ({ page }) => {
	await page.goto("/test/browser/settings.html?whats-new=1.12.4");
	await expect(dialog(page)).toBeVisible();
	await expect(dialog(page)).toContainText("Here’s what changed since your last version.");
	await expect(dialog(page).getByRole("heading", { name: /Sign in with Discord/ })).toBeVisible();
	await expect(dialog(page).getByRole("heading", { name: /Twitch Channel Points/ })).toBeVisible();
	await expect(dialog(page).getByRole("heading", { name: /Twitch, in alpha/ })).toHaveCount(0);
	await dialog(page).getByRole("button", { name: "Got it" }).click();
	await expect(dialog(page)).toHaveCount(0);
	expect(await page.evaluate(() => localStorage.getItem("whats-new-seen"))).toBe(
		appPackage.version,
	);
	await page.goto("/test/browser/settings.html");
	await expectNoNotes(page);
});

test("a patch on the same release line stays silent", async ({ page }) => {
	const [major, minor] = appPackage.version.split(".");
	await page.goto(`/test/browser/settings.html?whats-new=${major}.${minor}.0`);
	await expectNoNotes(page);
});

test("an upgrade from before release notes lists every release", async ({ page }) => {
	await page.goto("/test/browser/settings.html?whats-new=");
	await expect(dialog(page)).toBeVisible();
	await expect(dialog(page).getByRole("heading", { name: /Twitch, in alpha/ })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(dialog(page)).toHaveCount(0);
	expect(await page.evaluate(() => localStorage.getItem("whats-new-seen"))).toBe(
		appPackage.version,
	);
});

test("a configured installation without an onboarding marker gets the notes after settings load", async ({
	page,
}) => {
	await page.addInitScript(() => {
		localStorage.setItem(
			"test-store:settings.json",
			JSON.stringify({ settings: { guildId: "123456789012345678" } }),
		);
		localStorage.setItem("test-defer-settings-load", "1");
	});
	await page.goto("/test/browser/settings.html?onboarding&whats-new=");
	await expect
		.poll(() => page.evaluate(() => localStorage.getItem("test-app-version-requested")))
		.toBe("1");
	await expect(dialog(page)).toHaveCount(0);
	expect(await page.evaluate(() => localStorage.getItem("whats-new-seen"))).toBeNull();
	await page.evaluate(() =>
		(window as unknown as { testSettingsReleaseLoad: () => void }).testSettingsReleaseLoad(),
	);
	await expect(dialog(page)).toBeVisible();
	await expect(dialog(page).getByRole("heading", { name: /Sign in with Discord/ })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("heading", { name: "Bot connection" })).toBeVisible();
	expect(await page.evaluate(() => localStorage.getItem("onboarding-done"))).toBeNull();
});

test("a fresh install skips the notes for onboarding", async ({ page }) => {
	await page.goto("/test/browser/settings.html?onboarding&whats-new=");
	await expect
		.poll(() => page.evaluate(() => localStorage.getItem("whats-new-seen")))
		.toBe(appPackage.version);
	await expect(dialog(page)).toHaveCount(0);
	await expect(page.getByRole("heading", { name: "Welcome to MemeOver" })).toBeVisible();
});

test("the welcome step stays visible if a version was seen before onboarding", async ({ page }) => {
	await page.goto("/test/browser/settings.html?onboarding&whats-new=1.12.4");
	await expect
		.poll(() => page.evaluate(() => localStorage.getItem("whats-new-seen")))
		.toBe(appPackage.version);
	await expect(page.getByRole("heading", { name: "Welcome to MemeOver" })).toBeVisible();
	await expect(dialog(page)).toHaveCount(0);
});

test("the Settings page reopens the notes in French", async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem("lang", "fr"));
	await page.setViewportSize({ width: 800, height: 600 });
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Paramètres", exact: true }).click();
	await page.getByRole("button", { name: "Nouveautés", exact: true }).click();
	const notes = page.getByRole("dialog", { name: "Nouveautés de MemeOver" });
	await expect(notes).toContainText("Les dernières évolutions de l’application.");
	await expect(notes.getByRole("button", { name: "C’est noté" })).toBeInViewport();
	await notes.getByRole("button", { name: "C’est noté" }).click();
	await expect(notes).toHaveCount(0);
});
