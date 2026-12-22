import { expect, type Page, test } from "@playwright/test";
import { DEFAULT_SETTINGS } from "../../app/src/shared/types";
import { type DesktopStubWindow, installDesktopStub } from "./desktop-stub";

async function open(page: Page) {
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	await page.getByRole("button", { name: "Edit", exact: true }).click();
	const editor = page.getByRole("dialog", { name: "Overlay editor" });
	await expect(editor).toBeVisible();
	await expect(editor.locator(".editor-selection")).toBeVisible();
	return editor;
}

test("closing the settings window includes the open editor draft", async ({ page }) => {
	await page.addInitScript(() => Object.assign(window, { isTauri: true }));
	const editor = await open(page);
	await editor.getByRole("button", { name: "Name", exact: true }).click();
	await editor
		.getByRole("button", { name: "Move with arrow keys · Name" })
		.press("Shift+ArrowLeft");
	await page.evaluate(() =>
		(window as unknown as { testEmit: (name: string, id: number) => void }).testEmit(
			"settings-close-requested",
			1,
		),
	);
	await page.getByRole("button", { name: "Keep editing" }).click();
	await page.getByRole("button", { name: "Edit", exact: true }).click();
	await editor.getByRole("button", { name: "Name", exact: true }).click();
	await expect(editor.getByRole("slider", { name: "Horizontal offset" })).toHaveValue("-1");
});
test("portrait caption width changes smoothly from the default", async ({ page }) => {
	const editor = await open(page);
	await editor.getByRole("button", { name: "Caption", exact: true }).click();
	await editor.getByText("Edit the sample name and caption", { exact: true }).click();
	await editor
		.locator("textarea")
		.fill("A long caption that wraps across multiple lines. ".repeat(5));
	const width = () =>
		editor
			.locator('[data-overlay-part="caption"]')
			.evaluate((el) => el.getBoundingClientRect().width);
	const before = await width();
	await editor.getByRole("slider", { name: "Width", exact: true }).press("ArrowRight");
	expect(await width()).toBeGreaterThanOrEqual(before);
	expect(await width()).toBeLessThan(before * 1.05);
});
for (const classic of [false, true]) {
	test(`move, resize and save a caption independently (${classic ? "classic" : "surprise"})`, async ({
		page,
	}) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
		if (classic) {
			await open(page);
			await page.keyboard.press("Escape");
			await page.evaluate(() => {
				const store = JSON.parse(localStorage.getItem("test-store:settings.json") ?? "{}");
				store.settings.surpriseOverlay = false;
				localStorage.setItem("test-store:settings.json", JSON.stringify(store));
			});
		}
		const editor = await open(page);
		const element = (key: string) => editor.locator(`[data-overlay-part="${key}"]`);
		await expect(element("caption")).toBeVisible();
		await expect(element("avatar")).toBeVisible();
		const before = await element("caption").boundingBox();
		const media = await element("media").boundingBox();
		if (!before || !media) throw Error("Missing sample");
		const x = before.x + before.width / 2,
			y = before.y + before.height / 2;
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x + 42, y - 20, { steps: 5 });
		await page.mouse.up();
		await expect(editor.getByRole("button", { name: "Caption", exact: true })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		await expect
			.poll(async () => Math.round((await element("caption").boundingBox())?.x ?? 0))
			.toBeGreaterThan(before.x + 35);
		await editor.getByRole("button", { name: "Undo" }).click();
		await expect
			.poll(async () => (await element("caption").boundingBox())?.x)
			.toBeCloseTo(before.x, 0);
		await editor.getByRole("button", { name: "Redo" }).click();
		const handle = await editor.locator("[data-resize]").boundingBox();
		if (!handle) throw Error("Missing resize handle");
		await page.mouse.move(handle.x + 7, handle.y + 7);
		await page.mouse.down();
		await page.mouse.move(handle.x + 22, handle.y + 11, { steps: 4 });
		await page.mouse.up();
		await expect
			.poll(async () => (await element("caption").boundingBox())?.width ?? 0)
			.toBeGreaterThan(before.width + 5);
		expect((await element("media").boundingBox())?.width).toBeCloseTo(media.width, 0);
		await editor.getByRole("combobox", { name: "Font", exact: true }).selectOption("Georgia");
		await editor.getByRole("button", { name: "Apply", exact: true }).click();
		const save = page.getByRole("button", { name: "Save", exact: true });
		await expect(save).toBeEnabled();
		await save.click();
		await expect(save).toBeDisabled();
		const reopened = await open(page);
		await reopened.getByRole("button", { name: "Caption", exact: true }).click();
		await expect(reopened.getByRole("combobox", { name: "Font", exact: true })).toHaveValue(
			"Georgia",
		);
		expect(
			Number(await reopened.getByRole("slider", { name: "Size", exact: true }).inputValue()),
		).toBeGreaterThan(100);
		expect(
			Number(await reopened.getByRole("slider", { name: "Horizontal offset" }).inputValue()),
		).toBeGreaterThan(0);
	});
}

test("keyboard edits, lock, local examples and cancellation stay temporary", async ({ page }) => {
	await page.setViewportSize({ width: 800, height: 600 });
	const editor = await open(page);
	const button = (name: string) => editor.getByRole("button", { name, exact: true });
	await button("Name").click();
	await button("Move with arrow keys · Name").press("Shift+ArrowLeft");
	const offset = editor.getByRole("slider", { name: "Horizontal offset" });
	await expect(offset).toHaveValue("-1");
	await editor.getByLabel("Lock", { exact: true }).check();
	await expect(offset).toBeDisabled();
	await button("Move with arrow keys · Name").press("Shift+ArrowLeft");
	await expect(offset).toHaveValue("-1");
	await editor.getByLabel("Test media").selectOption("3");
	await expect(editor.locator(".memo-preview-media img")).toHaveAttribute("src", /gif/);
	await editor.getByLabel("Test media").selectOption("4");
	await expect(editor.locator("video")).toBeVisible();
	await editor.getByText("Edit the sample name and caption", { exact: true }).click();
	await editor.getByLabel("Anonymous").check();
	await expect(editor.locator('[data-overlay-part="name"]')).toHaveCount(0);
	await page.keyboard.press("Escape");
	await page.getByRole("button", { name: "Keep editing" }).click();
	await expect(offset).toHaveValue("-1");
	await button("Cancel").click();
	await page.getByRole("button", { name: "Discard", exact: true }).click();
	await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
	await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeFocused();
});

test("a clicked element answers to the arrow keys and a held key or drag is one undo step", async ({
	page,
}) => {
	const editor = await open(page);
	const caption = await editor.locator('[data-overlay-part="caption"]').boundingBox();
	if (!caption) throw Error("Missing caption");
	await page.mouse.click(caption.x + caption.width / 2, caption.y + caption.height / 2);
	const offset = editor.getByRole("slider", { name: "Horizontal offset" });
	const undo = editor.getByRole("button", { name: "Undo" });
	await page.keyboard.down("Shift");
	for (let i = 0; i < 6; i++) await page.keyboard.down("ArrowRight");
	await page.keyboard.up("ArrowRight");
	await page.keyboard.up("Shift");
	await expect(offset).toHaveValue("6");
	await undo.click();
	await expect(offset).toHaveValue("0");
	await expect(undo).toBeDisabled();

	for (let i = 0; i < 2; i++) {
		const thumb = await offset.boundingBox();
		if (!thumb) throw Error("Missing slider thumb");
		const x = thumb.x + thumb.width / 2;
		const y = thumb.y + thumb.height / 2;
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x + 30, y, { steps: 6 });
		await page.mouse.up();
	}
	await undo.click();
	await expect(undo).toBeEnabled();
	await expect(offset).not.toHaveValue("0");
	await undo.click();
	await expect(offset).toHaveValue("0");
	await expect(undo).toBeDisabled();
});

test("resetting an element back to its saved look leaves nothing to save", async ({ page }) => {
	const editor = await open(page);
	await editor.getByRole("slider", { name: "Corner radius" }).press("End");
	await editor.getByRole("button", { name: "Reset this element" }).click();
	await editor.getByRole("button", { name: "Apply", exact: true }).click();
	await expect(editor).toBeHidden();
	await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
});

test("the desktop receives live draft changes and clears the sample on close", async ({
	page,
	context,
}) => {
	const overlay = await context.newPage();
	await installDesktopStub(overlay, DEFAULT_SETTINGS);
	await overlay.emulateMedia({ reducedMotion: "reduce" });
	await overlay.goto("/overlay.html");
	await expect
		.poll(() =>
			overlay.evaluate(() =>
				(window as unknown as DesktopStubWindow).desktopInvoked.some(
					(entry) => entry.args.event === "overlay-screen-test-ready",
				),
			),
		)
		.toBe(true);
	const editor = await open(page);
	await page.exposeFunction("sendTest", async (event: string, payload: unknown) => {
		await overlay.evaluate(
			({ event, payload }) => (window as unknown as DesktopStubWindow).desktopEmit(event, payload),
			{ event, payload },
		);
	});
	await page.evaluate(() => {
		const bridge = window as unknown as {
			isTauri: boolean;
			sendTest: (event: string, payload: unknown) => Promise<void>;
			__TAURI_INTERNALS__: {
				invoke: (command: string, args: Record<string, unknown>, options: unknown) => unknown;
			};
		};
		bridge.isTauri = true;
		const ipc = bridge.__TAURI_INTERNALS__;
		const invoke = ipc.invoke;
		ipc.invoke = async (command, args, options) => {
			if (command === "plugin:event|emit" && String(args.event).startsWith("overlay-screen-test-"))
				await bridge.sendTest(String(args.event), args.payload);
			return invoke(command, args, options);
		};
	});
	await editor.getByRole("button", { name: "Show on my screen" }).click();
	const sample = overlay.locator('[data-screen-test="active"]');

	const caption = sample.locator('[data-overlay-part="caption"]');
	await expect(caption).toBeVisible();
	const original = await caption.boundingBox();
	if (!original) throw Error("No caption");
	await editor.getByRole("button", { name: "Caption", exact: true }).click();
	await editor
		.getByRole("button", { name: "Move with arrow keys · Caption" })
		.press("Shift+ArrowLeft");
	await expect.poll(async () => (await caption.boundingBox())?.x).toBeCloseTo(original.x - 9.6, 0);
	await editor.getByRole("button", { name: "Cancel", exact: true }).click();
	await page.getByRole("button", { name: "Discard", exact: true }).click();
	await expect(sample).toHaveCount(0);
});

test("the sample cycles, stays fixed on demand and keeps per-element edits", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	const editor = await open(page);
	const sample = editor.getByRole("combobox", { name: "Test media" });
	await sample.selectOption("0");
	await editor.getByRole("button", { name: /^Cycle every/ }).click();
	await expect(sample).toHaveValue("1", { timeout: 9000 });
	await editor.getByRole("button", { name: "Stop cycling" }).click();
	await editor.getByRole("button", { name: "Media", exact: true }).click();
	await editor.getByRole("slider", { name: "Corner radius" }).press("End");
	await expect(editor.locator(".memo-preview-media img")).toHaveCSS(
		"border-top-left-radius",
		"50%",
	);
	await editor.getByRole("button", { name: "Avatar", exact: true }).click();
	await editor.getByRole("slider", { name: "Size", exact: true }).press("End");
	await expect(editor.locator('[data-overlay-part="avatar"]')).toHaveCSS("scale", "4");
	await editor.getByRole("button", { name: "Reset this element" }).click();
	await expect(editor.locator('[data-overlay-part="avatar"]')).toHaveCSS("scale", "none");
	await editor.getByRole("button", { name: /^Play for/ }).click();
	await editor.getByRole("button", { name: "Return to still preview" }).click();
	await expect(editor.getByRole("button", { name: /^Play for/ })).toBeVisible();
});
