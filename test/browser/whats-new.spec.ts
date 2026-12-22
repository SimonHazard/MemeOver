import { expect, type Page, test } from "@playwright/test";
import appPackage from "../../app/package.json";

const dialog = (page: Page) => page.getByRole("dialog", { name: "What’s new in MemeOver" });

/** The version query has resolved once the Settings page shows it; only then is silence meaningful. */
async function expectNoNotes(page: Page, version = appPackage.version) {
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	await expect(page.getByText(`v${version}`, { exact: true })).toBeVisible();
	await expect(dialog(page)).toHaveCount(0);
}

function acknowledgedVersion(page: Page) {
	return page.evaluate(() => {
		const store = JSON.parse(localStorage.getItem("test-store:whats-new.json") ?? "{}");
		return store["whats-new-seen"] ?? null;
	});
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
	await expect.poll(() => acknowledgedVersion(page)).toBe(appPackage.version);
	await page.goto("/test/browser/settings.html?whats-new=");
	await expectNoNotes(page);
	await page.getByRole("button", { name: "Dashboard", exact: true }).click();
	await expect(dialog(page)).toHaveCount(0);
});

test("a patch on the same release line stays silent", async ({ page }) => {
	const patch = "1.17.1";
	await page.addInitScript((version) => localStorage.setItem("test-app-version", version), patch);
	await page.goto("/test/browser/settings.html?whats-new=1.17.0");
	await expectNoNotes(page, patch);
});

test("an upgrade from before release notes lists every release", async ({ page }) => {
	await page.goto("/test/browser/settings.html?whats-new=");
	await expect(dialog(page)).toBeVisible();
	await expect(dialog(page).getByRole("heading", { name: /Twitch, in alpha/ })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(dialog(page)).toHaveCount(0);
	expect(await acknowledgedVersion(page)).toBeNull();
	await page.reload();
	await expect(dialog(page)).toBeVisible();
});

test("dismissed notes stay quiet when settings reopen, until the next launch", async ({ page }) => {
	await page.goto("/test/browser/settings.html?whats-new=1.12.4");
	await expect(dialog(page)).toBeVisible();
	const reopen = () =>
		page.evaluate(() =>
			(window as unknown as { testReopenSettings: () => void }).testReopenSettings(),
		);
	await reopen();
	// Closing settings without dismissing the notes keeps them for the next opening.
	await expect(dialog(page)).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(dialog(page)).toHaveCount(0);
	await reopen();
	await expectNoNotes(page);
	await page.reload();
	await expect(dialog(page)).toBeVisible();
});

test("a new release announces its notes after a previously acknowledged version", async ({
	page,
}) => {
	await page.addInitScript(() => {
		localStorage.setItem("test-app-version", "1.16.0");
	});
	await page.goto("/test/browser/settings.html?whats-new=1.15.0");
	await expect(dialog(page).getByRole("heading", { name: /Memo joins MemeOver/ })).toBeVisible();
	await dialog(page).getByRole("button", { name: "Got it" }).click();
	await expect.poll(() => acknowledgedVersion(page)).toBe("1.16.0");

	const next = await page.context().newPage();
	await next.addInitScript(() => localStorage.removeItem("test-app-version"));
	await next.goto("/test/browser/settings.html");
	await expect(dialog(next).getByRole("heading", { name: /A new look for Memo/ })).toBeVisible();
	await expect(dialog(next).getByRole("heading", { name: /Memo joins MemeOver/ })).toHaveCount(0);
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
	expect(await acknowledgedVersion(page)).toBeNull();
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
	await expect.poll(() => acknowledgedVersion(page)).toBe(appPackage.version);
	await expect(dialog(page)).toHaveCount(0);
	await expect(page.getByRole("heading", { name: "Welcome to MemeOver" })).toBeVisible();
});

test("the welcome step stays visible if a version was seen before onboarding", async ({ page }) => {
	await page.goto("/test/browser/settings.html?onboarding&whats-new=1.12.4");
	await expect.poll(() => acknowledgedVersion(page)).toBe(appPackage.version);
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

for (const source of ["manual", "automatic"] as const) {
	test(`the ${source} notes fade out without flashing`, async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "no-preference" });
		await page.goto(
			`/test/browser/settings.html${source === "automatic" ? "?whats-new=1.16.0" : ""}`,
		);
		if (source === "manual") {
			await page.getByRole("button", { name: "Settings", exact: true }).click();
			await page.getByRole("button", { name: "What’s new", exact: true }).click();
		}
		const notes = dialog(page);
		await expect(notes).toHaveCSS("opacity", "1");
		// Sample visible frames even when the SDK removes the node before transitionend.
		await page.addStyleTag({
			content:
				".memo-dialog-motion { transition-duration: 800ms !important; animation-duration: 800ms !important; }",
		});
		const fade = await notes.evaluateHandle((element) => ({
			frames: new Promise<number[]>((resolve) => {
				element.addEventListener(
					"click",
					() => {
						const deadline = performance.now() + 2000;
						const opacities: number[] = [];
						function sample(now: number) {
							if (!element.isConnected || now >= deadline) {
								resolve(opacities);
								return;
							}
							const style = getComputedStyle(element);
							if (style.display !== "none") opacities.push(Number(style.opacity));
							requestAnimationFrame(sample);
						}
						requestAnimationFrame(sample);
					},
					{ capture: true, once: true },
				);
			}),
		}));
		await notes.getByRole("button", { name: "Got it" }).click();
		const frames = await fade.evaluate(({ frames }) => frames);
		expect(frames.some((opacity) => opacity > 0.01 && opacity < 0.99)).toBe(true);
		expect(frames.every((opacity, i) => i === 0 || opacity <= frames[i - 1] + 0.01)).toBe(true);
		await expect(notes).toHaveCount(0);
	});
}
