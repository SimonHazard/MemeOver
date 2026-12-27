import { expect, test } from "@playwright/test";

test("color presets, scroll area and progress work in isolation", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (e) => errors.push(e.message));
	await page.goto("/test/browser/components.html");
	await page.getByRole("button", { name: "Red", exact: true }).click();
	await expect(page.locator("#color")).toHaveText("#ef4444");
	await page.getByRole("button", { name: "Reset color" }).click();
	await expect(page.locator("#color")).toHaveText("#FFFFFF");
	const viewport = page.locator('[data-slot="scroll-area-viewport"]');
	await viewport.scrollIntoViewIfNeeded();
	await viewport.hover();
	await page.mouse.wheel(0, 250);
	await expect.poll(() => viewport.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
	const progress = page.getByRole("progressbar", { name: "Download progress" });
	const ratio = await progress.evaluate((e) => {
		const indicator = e.querySelector('[data-slot="progress-indicator"]');
		if (!indicator) throw new Error("Progress indicator is missing");
		return indicator.getBoundingClientRect().width / e.getBoundingClientRect().width;
	});
	expect(ratio).toBeCloseTo(0.35, 2);
	expect(errors).toEqual([]);
});

test("accordion panels animate", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto("/test/browser/components.html");
	const trigger = page.getByRole("button", { name: "Accordion A" });
	const panel = page.locator('[data-slot="accordion-panel"]').first();
	await trigger.click();
	await expect(panel).toHaveCSS("transition-property", "height");
	// A missing panel height variable can leave the open content at zero height.
	await expect
		.poll(() => panel.evaluate((element) => element.getBoundingClientRect().height))
		.toBeGreaterThan(20);
	await trigger.click();
	await expect(page.getByText("Content A", { exact: true })).toBeHidden();
	await trigger.click();
	await expect(page.getByText("Content A", { exact: true })).toBeVisible();
});

test("button hover lifts both sizes and respects reduced motion", async ({ page }) => {
	await page.goto("/test/browser/components.html");
	for (const name of ["Action", "Large action"]) {
		const button = page.getByRole("button", { name, exact: true });
		await page.mouse.move(0, 0);
		await page.emulateMedia({ reducedMotion: "no-preference" });
		await expect
			.poll(() => button.evaluate((e) => getComputedStyle(e).translate))
			.toMatch(/^(none|0px(?: 0px)?)$/);
		const baseline = await button.boundingBox();
		if (!baseline) throw new Error("Button has no bounding box");
		await button.hover();
		await expect
			.poll(async () => {
				const box = await button.boundingBox();
				return box ? Math.round(box.x - baseline.x) : null;
			})
			.toBe(-2);
		await expect
			.poll(async () => {
				const box = await button.boundingBox();
				return box ? Math.round(box.y - baseline.y) : null;
			})
			.toBe(-2);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await expect
			.poll(async () => {
				const box = await button.boundingBox();
				return box ? Math.round(box.x - baseline.x) : null;
			})
			.toBe(0);
		await expect
			.poll(async () => {
				const box = await button.boundingBox();
				return box ? Math.round(box.y - baseline.y) : null;
			})
			.toBe(0);
	}
});

for (const { role, triggerName, closeName } of [
	{ role: "dialog", triggerName: "Open dialog", closeName: "Done" },
	{ role: "alertdialog", triggerName: "Delete", closeName: "Cancel" },
] as const) {
	test(`${role} fades from its current opacity when closed during its entrance`, async ({
		page,
	}) => {
		await page.emulateMedia({ reducedMotion: "no-preference" });
		await page.goto("/test/browser/components.html");
		// Hold the entrance at a known point even when the runner skips frames.
		await page.addStyleTag({
			content: `
				.memo-dialog-motion[data-open] {
					transition-duration: 3s !important;
					animation-duration: 3s !important;
				}
			`,
		});
		const trigger = page.getByRole("button", { name: triggerName, exact: true });
		const dialog = page.getByRole(role);
		await trigger.click();
		const frames = await dialog.evaluate(async (panel, closeName) => {
			const fade = () =>
				panel
					.getAnimations()
					.find(
						({ effect }) =>
							effect instanceof KeyframeEffect &&
							effect.getKeyframes().some((frame) => "opacity" in frame),
					);
			const opacity = () => Number(getComputedStyle(panel).opacity);
			const deadline = performance.now() + 2000;
			let entrance: Animation | undefined;
			while (!entrance && performance.now() < deadline) {
				entrance = fade();
				if (!entrance) await new Promise((resolve) => requestAnimationFrame(resolve));
			}
			if (!entrance) throw new Error("Missing dialog entrance animation");

			entrance.pause();
			entrance.currentTime = 300;
			await entrance.ready;
			const close = Array.from(panel.querySelectorAll("button")).find(
				(button) => button.textContent?.trim() === closeName,
			);
			if (!close) throw new Error("Missing dialog close button");
			const opacities = [opacity()];
			// Hold the exit before its first frame: Linux WebKit can freeze for longer than it lasts.
			const closed = new Promise<void>((resolve) => {
				new MutationObserver((_, observer) => {
					observer.disconnect();
					resolve();
				}).observe(panel, { attributeFilter: ["data-closed"] });
			});
			close.click();
			await closed;
			const exit = fade();
			if (!exit || exit === entrance) throw new Error("Missing dialog exit animation");

			exit.pause();
			const duration = Number(exit.effect?.getComputedTiming().duration);
			for (const progress of [0, 0.25, 0.5, 0.75]) {
				exit.currentTime = duration * progress;
				opacities.push(opacity());
			}
			exit.finish();
			return opacities;
		}, closeName);
		expect(frames[0]).toBeGreaterThan(0.1);
		expect(frames[0]).toBeLessThan(0.75);
		expect(frames[1]).toBeCloseTo(frames[0], 2);
		expect(frames.some((opacity) => opacity < frames[0] - 0.05)).toBe(true);
		expect(Math.max(...frames)).toBeLessThanOrEqual(frames[0] + 0.05);
		await expect(dialog).toBeHidden();
		await expect(trigger).toBeFocused();
	});
}

test("destructive actions ask for confirmation in an alert dialog", async ({ page }) => {
	await page.goto("/test/browser/components.html");
	const clicks = page.locator("#clicks");
	const trigger = page.getByRole("button", { name: "Delete", exact: true });
	const dialog = page.getByRole("alertdialog", { name: "Delete this item?" });
	const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
	const confirm = dialog.getByRole("button", { name: "Delete item", exact: true });
	await trigger.click();
	await expect(dialog).toBeVisible();
	await expect(dialog).toHaveAccessibleDescription("The item will be removed.");
	await expect(cancel).toBeFocused();
	// An outside click does not dismiss an alert dialog; Escape cancels.
	await page.mouse.click(5, 5);
	await expect(dialog).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(trigger).toBeFocused();
	await expect(clicks).toHaveText("0");
	await trigger.click();
	await cancel.click();
	await expect(dialog).toBeHidden();
	await expect(clicks).toHaveText("0");
	await trigger.focus();
	await page.keyboard.press("Enter");
	await expect(cancel).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(confirm).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(dialog).toBeHidden();
	await expect(clicks).toHaveText("10");
	await trigger.click();
	await confirm.click();
	await expect(clicks).toHaveText("20");
});
