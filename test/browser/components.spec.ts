import { expect, test } from "@playwright/test";

test("shared primitives work with pointer, keyboard, disabled states and focus", async ({
	page,
}) => {
	const errors: string[] = [];
	page.on("pageerror", (e) => errors.push(e.message));
	await page.goto("/test/browser/components.html");
	await page.getByRole("button", { name: "Action", exact: true }).click();
	await expect(page.locator("#clicks")).toHaveText("1");
	await expect(page.getByRole("button", { name: "Disabled action" })).toBeDisabled();
	await page.getByLabel("Name", { exact: true }).fill("Browser test");
	await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Browser test");
	await expect(page.getByLabel("Disabled input")).toBeDisabled();
	const sw = page.getByRole("switch", { name: "Enabled switch" });
	await sw.click();
	await expect(sw).toBeChecked();
	await sw.focus();
	await page.keyboard.press("Space");
	await expect(sw).not.toBeChecked();
	await expect(page.getByRole("switch", { name: "Disabled switch" })).toBeDisabled();
	const toggle = page.getByRole("button", { name: "Toggle", exact: true });
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	await toggle.focus();
	await page.keyboard.press("Space");
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	await page.getByRole("button", { name: "Second", exact: true }).click();
	await expect(page.locator("#multi")).toHaveText("one,two");
	await expect(page.getByRole("button", { name: "Disabled toggle" })).toBeDisabled();
	const select = page.getByRole("combobox");
	await select.click();
	await expect(page.getByRole("option", { name: "Disabled option" })).toBeDisabled();
	await page.getByRole("option", { name: "Two", exact: true }).click();
	await expect(select).toHaveText("Two");
	await page.mouse.move(0, 0);
	await select.focus();
	await page.keyboard.press("ArrowDown");
	await expect(page.getByRole("option", { name: "Two", exact: true })).toBeFocused();
	await page.keyboard.press("Home");
	await expect(page.getByRole("option", { name: "One", exact: true })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(select).toHaveText("One");
	const range = page.locator('[data-slot="slider"]').first(),
		inputs = range.locator('input[type="range"]');
	await inputs.first().focus();
	await page.keyboard.press("ArrowRight");
	await expect(page.locator("#range")).toHaveText("21,80");
	await expect(page.getByRole("slider", { name: "Disabled slider" })).toBeDisabled();
	await page.getByRole("tab", { name: "Tab B" }).click();
	await expect(page.getByRole("tabpanel", { name: "Tab B" })).toHaveText("Panel B");
	await page.getByRole("tab", { name: "Tab B" }).focus();
	await page.keyboard.press("ArrowLeft");
	await expect(page.getByRole("tab", { name: "Tab A" })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(page.getByRole("tabpanel", { name: "Tab A" })).toHaveText("Panel A");
	await expect(page.getByRole("tab", { name: "Disabled tab" })).toBeDisabled();
	await page.getByRole("button", { name: "Accordion A" }).click();
	await expect(page.getByText("Content A", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Accordion B" }).click();
	await expect(page.getByText("Content A", { exact: true })).toBeVisible();
	await expect(page.getByText("Content B", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Accordion A" }).click();
	await expect(page.getByText("Content A", { exact: true })).toBeHidden();
	const trigger = page.getByRole("button", { name: "Open dialog" });
	await trigger.click();
	const dialog = page.getByRole("dialog");
	await expect(dialog).toBeVisible();
	await page.getByLabel("Dialog input").focus();
	await page.keyboard.press("Tab");
	await expect(page.getByRole("button", { name: "Done", exact: true })).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(trigger).toBeFocused();
	await trigger.click();
	await page.getByRole("button", { name: "Done", exact: true }).click();
	await expect(dialog).toBeHidden();
	await page.getByRole("button", { name: "Tooltip target" }).hover();
	const tip = page.getByRole("tooltip").filter({ hasText: "Helpful information" });
	await expect(tip).toBeVisible();
	await page.mouse.move(0, 0);
	await expect(tip).toBeHidden();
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
	await expect(progress).toHaveAttribute("aria-valuenow", "35");
	const ratio = await progress.evaluate((e) => {
		const indicator = e.querySelector('[data-slot="progress-indicator"]');
		if (!indicator) throw new Error("Progress indicator is missing");
		return indicator.getBoundingClientRect().width / e.getBoundingClientRect().width;
	});
	expect(ratio).toBeCloseTo(0.35, 2);
	await expect(page.locator('[data-slot="avatar-fallback"]')).toHaveText("AB");
	await page.getByRole("button", { name: "Show toast" }).click();
	await expect(page.getByText("Toast works", { exact: true })).toBeVisible();
	await expect(page.locator("#clicks")).toHaveText("1");
	expect(errors).toEqual([]);
});

test("tabs keep their selected style and accordion panels animate", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto("/test/browser/components.html");
	const tabA = page.getByRole("tab", { name: "Tab A" });
	const tabB = page.getByRole("tab", { name: "Tab B" });
	const background = (tab: typeof tabA) =>
		tab.evaluate((element) => getComputedStyle(element).backgroundColor);
	await expect.poll(() => background(tabA)).not.toBe("rgba(0, 0, 0, 0)");
	await expect.poll(() => background(tabB)).toBe("rgba(0, 0, 0, 0)");
	await tabB.click();
	await expect.poll(() => background(tabA)).toBe("rgba(0, 0, 0, 0)");
	await expect.poll(() => background(tabB)).not.toBe("rgba(0, 0, 0, 0)");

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
