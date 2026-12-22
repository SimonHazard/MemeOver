import { expect, test } from "@playwright/test";
import fr from "../../app/src/i18n/locales/fr.json";

for (const result of ["success", "error"] as const) {
	test(`server startup survives leaving and returning to the route (${result})`, async ({
		page,
	}) => {
		await page.addInitScript(() => {
			localStorage.setItem("lang", "fr");
			localStorage.setItem("test-dedicated-server-installed", "1");
		});
		await page.goto("/test/browser/settings.html");
		const nav = page.getByRole("navigation");
		const server = nav.getByRole("button", { name: fr.tabs.server, exact: true });
		const start = page.getByRole("button", { name: fr.server.run.start, exact: true });
		const stop = page.getByRole("button", { name: fr.server.run.stop, exact: true });
		const status = page.getByRole("region", { name: fr.server.status.title, exact: true });
		const calls = () => page.evaluate(() => sessionStorage.getItem("test-server-start-calls"));
		const finish = (error?: string) =>
			page.evaluate((error) => {
				(
					window as unknown as { testFinishServerStart: (error?: string) => void }
				).testFinishServerStart(error);
			}, error);
		await server.click();
		await expect(status.getByText(fr.server.status.stopped, { exact: true })).toBeVisible();
		await start.click();
		await expect.poll(calls).toBe("1");
		await expect(start).toBeDisabled();
		await nav.getByRole("button", { name: fr.tabs.settings, exact: true }).click();
		await expect(start).toHaveCount(0);
		await server.click();
		await expect(start).toBeDisabled();
		await expect(start.locator("..")).toHaveAttribute("aria-busy", "true");

		await start.scrollIntoViewIfNeeded();
		const bounds = await start.boundingBox();
		if (!bounds) throw new Error("The start button must be visible");
		await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
		expect(await calls()).toBe("1");

		const error = result === "error" ? "Échec fictif du processus" : undefined;
		await finish(error);
		if (error) {
			const toast = page
				.locator("[data-sonner-toast]")
				.filter({ hasText: fr.server.toast.startFailed });
			await expect(toast).toContainText(error);
			await expect(start).toBeEnabled();
			await start.click();
			await expect.poll(calls).toBe("2");
			await finish();
		}
		await expect(stop).toBeEnabled();
		await expect(status.getByText(fr.server.status.portOpen, { exact: true })).toBeVisible();
		await expect(start).toBeDisabled();
		await expect(start.locator("..")).toHaveAttribute("aria-busy", "false");
	});
}

test("only the first highlighted server step is announced as the current one", async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem("lang", "fr"));
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: fr.tabs.server, exact: true }).click();
	const steps = page.locator(".memo-server-grid ol > li");
	const install = steps.filter({ hasText: fr.server.steps.install });
	await expect(install).toHaveClass(/font-semibold/);
	await expect(steps.filter({ hasText: fr.server.steps.discord })).toHaveAttribute(
		"aria-current",
		"step",
	);
	await expect(install).not.toHaveAttribute("aria-current");
});
