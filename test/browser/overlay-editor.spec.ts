import { expect, type Page, test } from "@playwright/test";
import { CLASSIC_LOOK } from "../../app/src/shared/built-in-profiles";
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
			await page.evaluate((look) => {
				const store = JSON.parse(localStorage.getItem("test-store:settings.json") ?? "{}");
				Object.assign(store.settings, look);
				localStorage.setItem("test-store:settings.json", JSON.stringify(store));
			}, CLASSIC_LOOK);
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
		const save = editor.getByRole("button", { name: "Save", exact: true });
		await save.click();
		await expect(save).toBeDisabled();
		// Saving keeps the editor open, and an undo after it is a new change to save.
		await editor.getByRole("button", { name: "Undo" }).click();
		await expect(save).toBeEnabled();
		await editor.getByRole("button", { name: "Redo" }).click();
		await expect(save).toBeDisabled();
		await editor.getByRole("button", { name: "Close", exact: true }).click();
		await expect(editor).toBeHidden();
		await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
		const reopened = await open(page);
		await reopened.getByRole("button", { name: "Caption", exact: true }).click();
		await expect(reopened.getByRole("combobox", { name: "Font", exact: true })).toHaveValue(
			"Georgia",
		);
		expect(
			Number(await reopened.getByRole("slider", { name: "Scale", exact: true }).inputValue()),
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
	await button("Close").click();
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

test("undoing a drag held by the center guides keeps the change made before it", async ({
	page,
}) => {
	const editor = await open(page);
	const undo = editor.getByRole("button", { name: "Undo" });
	const media = await editor.locator('[data-overlay-part="media"]').boundingBox();
	if (!media) throw Error("Missing media");
	const [x, y] = [media.x + media.width / 2, media.y + media.height / 2];
	await page.mouse.click(x, y);
	const opacity = editor.getByRole("slider", { name: "Opacity", exact: true });
	await opacity.press("ArrowLeft");
	await expect(opacity).toHaveValue("99");

	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 3, y);
	await page.mouse.move(x + 60, y, { steps: 6 });
	await page.mouse.up();
	const offset = editor.getByRole("slider", { name: "Horizontal offset" });
	await expect(offset).not.toHaveValue("0");
	await undo.click();
	await expect(offset).toHaveValue("0");
	await expect(opacity).toHaveValue("99");
	await undo.click();
	await expect(opacity).toHaveValue("100");
	await expect(undo).toBeDisabled();
});

test("resetting an element back to its saved look leaves nothing to save", async ({ page }) => {
	const editor = await open(page);
	await editor.getByRole("slider", { name: "Corner radius" }).press("End");
	await editor.getByRole("button", { name: "Reset this element" }).click();
	await expect(editor.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
	await editor.getByRole("button", { name: "Close", exact: true }).click();
	await expect(editor).toBeHidden();
	await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
});

test("resetting an element also resets its form settings and keeps the chosen entrance", async ({
	page,
}) => {
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	for (const section of ["Name and avatar", "Animations"]) {
		const toggle = page.getByRole("button", { name: section, exact: true });
		if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
	}
	const size = page.getByRole("slider", { name: "Name size" });
	const duration = page.getByRole("slider", { name: "Entrance duration" });
	await size.press("End");
	await page.getByRole("button", { name: "Bounce", exact: true }).click();
	await expect(duration).toHaveValue("280");
	await duration.press("End");

	await page.getByRole("button", { name: "Edit", exact: true }).click();
	const editor = page.getByRole("dialog", { name: "Overlay editor" });
	for (const part of ["Name", "Media"]) {
		await editor.getByRole("button", { name: part, exact: true }).click();
		await editor.getByRole("button", { name: "Reset this element" }).click();
	}
	await editor.getByRole("button", { name: "Save", exact: true }).click();
	await expect(editor.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
	await editor.getByRole("button", { name: "Close", exact: true }).click();
	await expect(size).toHaveValue("100");
	await expect(duration).toHaveValue("280");
});

test("one test follows the page and the editor drafts on the desktop until it is stopped", async ({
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
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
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
	const sample = overlay.locator('[data-screen-test="active"]');
	// One click from the page, with settings that are not saved yet.
	await page.getByRole("button", { name: "Test on my screen" }).click();
	await expect(sample.locator('[data-overlay-part="media"]')).toBeVisible();
	const mediaWidth = async () =>
		(await sample.locator('[data-overlay-part="media"]').boundingBox())?.width ?? 0;
	const saved = await mediaWidth();
	const size = page.getByRole("slider", { name: "Media size", exact: true });
	const savedSize = await size.inputValue();
	await size.press("Home");
	await expect.poll(mediaWidth).toBeLessThan(saved / 2);
	await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
	await size.fill(savedSize);
	await expect.poll(mediaWidth).toBeCloseTo(saved, 0);

	// The same test goes on in the editor.
	await page.getByRole("button", { name: "Edit", exact: true }).click();
	const editor = page.getByRole("dialog", { name: "Overlay editor" });
	await expect(editor.getByRole("button", { name: "Stop test" })).toBeVisible();
	const caption = sample.locator('[data-overlay-part="caption"]');
	await expect(caption).toBeVisible();
	const original = await caption.boundingBox();
	if (!original) throw Error("No caption");
	await editor.getByRole("button", { name: "Caption", exact: true }).click();
	await editor
		.getByRole("button", { name: "Move with arrow keys · Caption" })
		.press("Shift+ArrowLeft");
	await expect.poll(async () => (await caption.boundingBox())?.x).toBeCloseTo(original.x - 9.6, 0);
	await page.keyboard.press("ControlOrMeta+s");
	await expect(editor.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
	await editor.getByRole("button", { name: "Close", exact: true }).click();
	await expect(editor).toBeHidden();
	await expect.poll(async () => (await caption.boundingBox())?.x).toBeCloseTo(original.x - 9.6, 0);
	await page.getByRole("button", { name: "Stop test" }).click();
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
	// 60 px on a 1080-line screen, at the scale of the preview.
	const radius = await editor
		.locator(".memo-preview-media")
		.evaluate(
			(el) =>
				Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) /
				((el.closest(".memo-preview-stage")?.clientHeight ?? 0) / 1080),
		);
	expect(radius).toBeCloseTo(60, 0);
	await editor.getByRole("button", { name: "Avatar", exact: true }).click();
	await editor.getByRole("slider", { name: "Scale", exact: true }).press("End");
	await expect(editor.locator('[data-overlay-part="avatar"]')).toHaveCSS("scale", "4");
	await editor.getByRole("button", { name: "Reset this element" }).click();
	await expect(editor.locator('[data-overlay-part="avatar"]')).toHaveCSS("scale", "none");
	await editor.getByRole("button", { name: /^Play for/ }).click();
	await editor.getByRole("button", { name: "Stop playback" }).click();
	await expect(editor.getByRole("button", { name: /^Play for/ })).toBeVisible();
});

test("the keyboard shortcut saves the page, and only the editor while it is open", async ({
	page,
}) => {
	const radius = () =>
		page.evaluate(
			() =>
				JSON.parse(localStorage.getItem("test-store:settings.json") ?? "{}").settings.mediaRadius,
		);
	const editor = await open(page);
	await editor.getByRole("slider", { name: "Corner radius" }).press("End");
	await page.keyboard.press("ControlOrMeta+s");
	await expect.poll(radius).toBe(60);
	await expect(editor).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(editor).toBeHidden();

	const save = page.getByRole("button", { name: "Save", exact: true });
	await page.getByRole("slider", { name: "Media size", exact: true }).press("Home");
	await expect(save).toBeEnabled();
	await page.keyboard.press("ControlOrMeta+s");
	await expect(save).toBeDisabled();
});

test("a failed save keeps the draft and can be retried from the editor", async ({ page }) => {
	const editor = await open(page);
	await editor.getByRole("slider", { name: "Corner radius" }).press("End");
	await page.evaluate(() => localStorage.setItem("test-fail-save", "1"));
	const save = editor.getByRole("button", { name: "Save", exact: true });
	await save.click();
	const failure = editor.locator("[data-sonner-toast][data-type=error]");
	await expect(failure).toBeVisible();
	// A modal dialog covers the page toaster, which toBeVisible() does not notice.
	await expect
		.poll(() =>
			failure.evaluate((toast) => {
				const { x, y, width, height } = toast.getBoundingClientRect();
				return toast.contains(document.elementFromPoint(x + width / 2, y + height / 2));
			}),
		)
		.toBe(true);
	await expect(editor.getByText("Unsaved changes")).toBeVisible();
	await expect(save).toBeEnabled();
	await expect(editor.getByRole("slider", { name: "Corner radius" })).toHaveValue("60");
	await page.evaluate(() => localStorage.removeItem("test-fail-save"));
	await save.click();
	await expect(save).toBeDisabled();
});

test("testing opens a closed overlay, and closing the overlay ends the test", async ({ page }) => {
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	const health = (value: string) =>
		page.evaluate(
			(value) =>
				(window as unknown as { testEmit: (name: string, value: string) => void }).testEmit(
					"overlay-health-changed",
					value,
				),
			value,
		);
	await health("closed");
	await page.evaluate(() => {
		const calls: string[] = [];
		const target = window as unknown as {
			calls: string[];
			__TAURI_INTERNALS__: { invoke: (command: string, ...rest: unknown[]) => unknown };
		};
		target.calls = calls;
		const invoke = target.__TAURI_INTERNALS__.invoke;
		target.__TAURI_INTERNALS__.invoke = (command, ...rest) => {
			calls.push(command);
			return invoke(command, ...rest);
		};
	});
	const start = page.getByRole("button", { name: "Test on my screen" });
	const stop = page.getByRole("button", { name: "Stop test" });
	await start.click();
	await expect
		.poll(() => page.evaluate(() => (window as unknown as { calls: string[] }).calls))
		.toContain("ensure_overlay_visible");
	await health("alive");
	await expect(stop).toBeVisible();
	await health("closed");
	await expect(start).toBeVisible();
	await health("alive");
	await expect(start).toBeVisible();
	await expect(stop).toHaveCount(0);
});
