import { expect, type Locator, type Page, test } from "@playwright/test";
import { CLASSIC_LOOK } from "../../app/src/shared/built-in-profiles";
import { DEFAULT_SETTINGS } from "../../app/src/shared/types";
import { type DesktopStubWindow, installDesktopStub } from "./desktop-stub";

async function open(page: Page) {
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	await page.getByRole("button", { name: "Edit", exact: true }).click();
	const editor = page.getByRole("dialog", { name: "Overlay editor" });
	await expect(editor).toBeVisible();
	await settled(editor);
	return editor;
}

/** The elements can be measured and dragged once the preview has grown into the editor. */
async function settled(editor: Locator) {
	await expect(editor.locator(".editor-selection")).toBeVisible();
	await expect(editor).not.toHaveAttribute("data-morphing");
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
test("the avatar stops at the limit when the name brings it along", async ({ page }) => {
	const editor = await open(page);
	const offset = editor.getByRole("slider", { name: "Horizontal offset" });
	const field = editor
		.locator("div.grid")
		.filter({ has: page.getByRole("slider", { name: "Horizontal offset" }) })
		.last();
	const linked = editor.getByRole("switch", { name: "Keep the name and avatar together" });
	await editor.getByRole("button", { name: "Avatar", exact: true }).click();
	await linked.click();
	await offset.press("End");
	await expect(offset).toHaveValue("100");
	await linked.click();
	await editor.getByRole("button", { name: "Name", exact: true }).click();
	await offset.press("End");
	// The range input would cap the value it shows, but not the draft or its preview.
	await editor.getByRole("button", { name: "Avatar", exact: true }).click();
	await expect(field).toContainText("100%");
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
	await editor.getByRole("slider", { name: "Text width", exact: true }).press("ArrowRight");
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
	await editor.getByLabel("Example", { exact: true }).selectOption("3");
	await expect(editor.locator(".memo-preview-media img")).toHaveAttribute("src", /gif/);
	await editor.getByLabel("Example", { exact: true }).selectOption("4");
	await expect(editor.locator("video")).toBeVisible();
	await editor.getByText("Edit the sample name and caption", { exact: true }).click();
	await editor.getByLabel("Anonymous").check();
	await expect(editor.locator('[data-overlay-part="name"]')).toHaveCount(0);
	// Escape first dismisses the tooltip of a hovered control.
	await page.mouse.move(0, 0);
	await page.keyboard.press("Escape");
	await page.getByRole("button", { name: "Keep editing" }).click();
	await expect(offset).toHaveValue("-1");
	await button("Close").click();
	await page.getByRole("button", { name: "Discard", exact: true }).click();
	await expect(editor).toHaveCount(0);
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
	await expect.poll(async () => (await caption.boundingBox())?.x).toBeCloseTo(original.x - 8, 0);
	await page.keyboard.press("ControlOrMeta+s");
	await expect(editor.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
	await editor.getByRole("button", { name: "Close", exact: true }).click();
	await expect(editor).toBeHidden();
	await expect.poll(async () => (await caption.boundingBox())?.x).toBeCloseTo(original.x - 8, 0);
	await page.getByRole("button", { name: "Stop test" }).click();
	await expect(sample).toHaveCount(0);
});

test("the sample cycles, stays fixed on demand and keeps per-element edits", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	const editor = await open(page);
	const sample = editor.getByRole("combobox", { name: "Example", exact: true });
	await sample.selectOption("0");
	await editor.getByRole("button", { name: "Try every format" }).click();
	await expect(sample).toHaveValue("1", { timeout: 9000 });
	await editor.getByRole("button", { name: "Keep this format" }).click();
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
	const avatar = editor.locator('[data-overlay-part="avatar"]');
	const width = () => avatar.evaluate((el) => (el as HTMLElement).offsetWidth);
	const usual = await width();
	await editor.getByRole("slider", { name: "Size", exact: true }).press("End");
	await expect.poll(async () => (await width()) / usual).toBeCloseTo(4, 1);
	await editor.getByRole("button", { name: "Reset this element" }).click();
	await expect.poll(width).toBe(usual);
	await editor.getByRole("button", { name: "Play the animation" }).click();
	await editor.getByRole("button", { name: "Stop the animation" }).click();
	await expect(editor.getByRole("button", { name: "Play the animation" })).toBeVisible();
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

const samples = ["0", "1", "2", "3"];

/** Drags a part so its center lands on a point, given in px from the media box. */
async function dragTo(
	page: Page,
	editor: Locator,
	part: string,
	to: (media: { width: number; height: number }) => [number, number],
) {
	const box = async (name: string) => {
		const found = await editor.locator(`[data-overlay-part="${name}"]`).boundingBox();
		if (!found) throw Error(`Missing ${name}`);
		return found;
	};
	const [from, media] = [await box(part), await box("media")];
	const [x, y] = to(media);
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(media.x + x, media.y + y, { steps: 12 });
	// The part stays under the pointer while it changes sides, give or take the magnet.
	await expect
		.poll(async () => {
			const held = await box(part);
			return Math.max(
				Math.abs(held.x + held.width / 2 - media.x - x),
				Math.abs(held.y + held.height / 2 - media.y - y),
			);
		})
		.toBeLessThan(8);
	await page.mouse.up();
}

/** Place of a part around each sample media: centers and edges, in px. */
async function placesOf(editor: Locator, part: string) {
	const places: { center: number; left: number; right: number; below: number; middle: number }[] =
		[];
	for (const sample of samples) {
		await editor.getByLabel("Example").selectOption(sample);
		places.push(
			await editor.evaluate((root, part) => {
				const box = (name: string) => {
					const el = root.querySelector(`[data-overlay-part="${name}"]`);
					if (!el) throw Error(`Missing ${name}`);
					return el.getBoundingClientRect();
				};
				const [own, media] = [box(part), box("media")];
				return {
					center: own.x + own.width / 2 - media.x - media.width / 2,
					left: own.left - media.left,
					right: own.left - media.right,
					below: own.top - media.bottom,
					middle: own.y + own.height / 2 - media.y - media.height / 2,
				};
			}, part),
		);
	}
	return places;
}

test("a part dropped around a media keeps its place on every format", async ({ page }) => {
	const editor = await open(page);
	const sample = editor.getByLabel("Example");

	await sample.selectOption("0");
	await dragTo(page, editor, "caption", ({ width, height }) => [width / 2 + 3, height + 30]);
	for (const place of await placesOf(editor, "caption")) {
		expect(Math.abs(place.center)).toBeLessThan(1);
		expect(place.below).toBeGreaterThan(5);
		expect(place.below).toBeLessThan(30);
	}
	await expect(editor.getByLabel("Vertical place")).toHaveValue("below");

	await sample.selectOption("0");
	await dragTo(page, editor, "name", ({ height }) => [60, height + 62]);
	for (const part of ["avatar", "name"]) {
		const places = await placesOf(editor, part);
		for (const { left, below } of places) {
			expect(below).toBeGreaterThan(20);
			expect(below).toBeCloseTo(places[0].below, 0);
			expect(left).toBeCloseTo(places[0].left, 0);
		}
	}

	await sample.selectOption("2");
	await dragTo(page, editor, "name", ({ width, height }) => [width + 90, height / 2]);
	const beside = await placesOf(editor, "name");
	for (const { right, middle } of beside) {
		expect(right).toBeGreaterThan(0);
		// The media took back the room of the author, so its middle moved a little under the pointer.
		expect(Math.abs(middle)).toBeLessThan(20);
		expect(middle).toBeCloseTo(beside[0].middle, 0);
	}

	// One undo step per gesture, however many sides it went through.
	const undo = editor.getByRole("button", { name: "Undo" });
	for (let step = 0; step < 3; step++) await undo.click();
	await expect(undo).toBeDisabled();
});

test("moving or resizing the media carries everything around it", async ({ page }) => {
	const editor = await open(page);
	await editor.getByLabel("Example").selectOption("0");
	const gaps = () =>
		editor.evaluate((root) => {
			const box = (name: string) =>
				(
					root.querySelector(`[data-overlay-part="${name}"]`) as HTMLElement
				).getBoundingClientRect();
			const [media, avatar, caption] = [box("media"), box("avatar"), box("caption")];
			return [
				avatar.left - media.left,
				avatar.bottom - media.top,
				caption.x + caption.width / 2 - media.x - media.width / 2,
				caption.top - media.bottom,
			].map(Math.round);
		});
	const before = await gaps();
	await dragTo(page, editor, "media", ({ width, height }) => [width / 2 + 80, height / 2 + 40]);
	expect(await gaps()).toEqual(before);
	const scale = editor.getByRole("slider", { name: "Size", exact: true });
	for (let i = 0; i < 30; i++) await scale.press("ArrowRight");
	await expect(scale).toHaveValue("130");
	expect(await gaps()).toEqual(before);
});

test("an element separated from the other one leaves it in place", async ({ page }) => {
	const editor = await open(page);
	await editor.getByLabel("Example").selectOption("0");
	await editor.getByRole("switch", { name: "Keep the name and avatar together" }).click();
	// From the media, which makes room for the name alone.
	const place = () =>
		editor.evaluate((root) => {
			const [name, media] = ["name", "media"].map((part) =>
				(
					root.querySelector(`[data-overlay-part="${part}"]`) as HTMLElement
				).getBoundingClientRect(),
			);
			return { x: name.x - media.x, y: name.y - media.y };
		});
	const before = await place();
	await dragTo(page, editor, "avatar", ({ width, height }) => [width - 20, height - 20]);
	const after = await place();
	expect(Math.abs(after.x - before.x)).toBeLessThan(1);
	expect(Math.abs(after.y - before.y)).toBeLessThan(1);
	await expect(editor.getByLabel("Horizontal place")).toHaveValue("right");
});

for (const position of ["Top left", "Top right", "Bottom right"]) {
	test(`the caption is centered on every format (${position})`, async ({ page }) => {
		await page.goto("/test/browser/settings.html");
		await page.getByRole("button", { name: "Overlay", exact: true }).click();
		await page.getByRole("button", { name: position, exact: true }).first().click();
		await page.getByRole("button", { name: "Edit", exact: true }).click();
		const editor = page.getByRole("dialog", { name: "Overlay editor" });
		await expect(editor.locator(".editor-selection")).toBeVisible();
		for (const { center } of await placesOf(editor, "caption"))
			expect(Math.abs(center)).toBeLessThan(1);
		await expect(editor.locator("[data-offscreen]")).toHaveCount(0);
	});
}

/** Slows the transition down, so each frame of it can be placed and measured. */
async function slowMorph(page: Page) {
	await page.addInitScript(() => {
		const animate = Element.prototype.animate;
		Element.prototype.animate = function (keyframes, options) {
			const timing = options as KeyframeAnimationOptions;
			if (!this.matches(".overlay-editor, .overlay-editor *, .memo-preview-slot"))
				return animate.call(this, keyframes, options);
			return animate.call(this, keyframes, {
				...timing,
				duration: Number(timing.duration) * 40,
				delay: (timing.delay ?? 0) * 40,
			});
		};
	});
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
}

/** Distance between the stage of the editor and the page preview, at a share of the transition. */
function stageOffset(page: Page, progress?: number) {
	return page.evaluate((progress) => {
		const dialog = document.querySelector(".overlay-editor");
		const [move] = dialog?.getAnimations().filter((a) => !("transitionProperty" in a)) ?? [];
		if (!dialog || !move) throw Error("The editor is not moving");
		if (progress !== undefined) {
			// While an animation runs, WebKit measures its last drawn frame instead of the seeked one.
			move.pause();
			move.currentTime = Number(move.effect?.getTiming().duration) * progress;
		}
		const box = (root: string) =>
			(document.querySelector(`${root} .memo-preview-stage`) as Element).getBoundingClientRect();
		const [stage, preview] = [box(".overlay-editor"), box(".memo-preview-frame")];
		if (progress === 1) move.finish();
		else if (progress !== undefined) move.play();
		return {
			x: stage.x - preview.x,
			y: stage.y - preview.y,
			width: stage.width - preview.width,
			ratio: stage.width / stage.height,
		};
	}, progress);
}

for (const [width, height] of [
	[960, 800],
	[640, 844],
]) {
	test(`the preview grows into the editor and returns to its place (${width}px)`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height });
		await slowMorph(page);
		const edit = page.getByRole("button", { name: "Edit", exact: true });
		const editor = page.locator(".overlay-editor");
		const lifted = page.locator(".memo-preview-frame[data-lifted]");
		await expect(edit).toHaveCount(1);
		await edit.click();
		await expect(editor).toHaveAttribute("data-morphing");
		await expect(lifted).toHaveCount(1);
		const start = await stageOffset(page, 0);
		for (const value of [start.x, start.y, start.width]) expect(Math.abs(value)).toBeLessThan(1);
		// The clip shows nothing but the stage.
		expect(await editor.evaluate((el) => getComputedStyle(el).clipPath)).toMatch(/^inset\(\d/);
		const middle = await stageOffset(page, 0.2);
		expect(middle.ratio).toBeCloseTo(16 / 9, 1);
		const end = await stageOffset(page, 1);
		expect(Math.abs(end.y)).toBeGreaterThan(20);
		expect(Math.abs(middle.y)).toBeLessThan(Math.abs(end.y));
		await settled(editor);
		await expect(editor).toHaveCSS("transform", "none");
		await expect(editor).toHaveCSS("clip-path", "none");
		// Measured while the dialog was scaled, the frame still fits the media.
		const media = await editor.locator('[data-overlay-part="media"]').boundingBox();
		const frame = await editor.locator(".editor-selection").boundingBox();
		if (!media || !frame) throw Error("Missing selection");
		expect(frame.x).toBeCloseTo(media.x, 0);
		expect(frame.y).toBeCloseTo(media.y, 0);
		expect(frame.width).toBeCloseTo(media.width, 0);

		await page.keyboard.press("Escape");
		await expect(editor).toHaveAttribute("data-morphing");
		await expect(edit).toBeFocused();
		const back = await stageOffset(page, 0.999);
		for (const value of [back.x, back.y, back.width]) expect(Math.abs(value)).toBeLessThan(2);
		await page.evaluate(() => {
			for (const animation of document.getAnimations()) animation.finish();
		});
		await expect(editor).toHaveCount(0);
		await expect(lifted).toHaveCount(0);
	});
}

test("closing while the editor opens turns back from the current frame", async ({ page }) => {
	await slowMorph(page);
	const editor = page.locator(".overlay-editor");
	const edit = page.getByRole("button", { name: "Edit", exact: true });
	await edit.click();
	await expect(editor).toHaveAttribute("data-morphing");
	// Turns back in the same task, before another frame can move the dialog.
	const jump = await page.evaluate(() => {
		const dialog = document.querySelector(".overlay-editor") as HTMLElement;
		dialog.getAnimations()[0].currentTime = 1500;
		const before = dialog.getBoundingClientRect();
		dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
		return new Promise<number>((resolve) => {
			queueMicrotask(() => {
				const after = dialog.getBoundingClientRect();
				resolve(Math.hypot(after.x - before.x, after.y - before.y, after.width - before.width));
			});
		});
	});
	expect(jump).toBeLessThan(1);
	await expect(editor).toHaveAttribute("data-closed");
	await expect(edit).toBeFocused();

	// And opens again from there.
	await edit.click();
	await expect(editor).toHaveAttribute("data-open");
	await page.evaluate(() => {
		for (const animation of document.querySelector(".overlay-editor")?.getAnimations() ?? [])
			animation.finish();
	});
	await settled(editor);
	await expect(editor).toHaveCount(1);
});

test("the editor only fades with reduced motion or without its preview on screen", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	const editor = page.locator(".overlay-editor");
	await page.addInitScript(() => {
		const seen: string[] = [];
		Object.assign(window, { morphs: seen });
		new MutationObserver((records) => {
			for (const { target } of records)
				if ((target as Element).hasAttribute("data-morphing")) seen.push("morph");
		}).observe(document, { subtree: true, attributeFilter: ["data-morphing"] });
	});
	const morphs = () => page.evaluate(() => (window as unknown as { morphs: string[] }).morphs);
	await open(page);
	await expect(editor).toHaveCSS("transition-property", "opacity");
	await page.keyboard.press("Escape");
	await expect(editor).toHaveCount(0);
	expect(await morphs()).toEqual([]);

	// The preview scrolls away with the page in a window this narrow.
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.setViewportSize({ width: 500, height: 700 });
	await page.getByRole("button", { name: "Edit", exact: true }).click();
	await settled(editor);
	expect(await morphs()).not.toEqual([]);
	await page.evaluate(() => {
		(window as unknown as { morphs: string[] }).morphs.length = 0;
		window.scrollTo(0, document.documentElement.scrollHeight);
	});
	await expect(page.locator(".memo-preview-stage").first()).not.toBeInViewport();
	await page.keyboard.press("Escape");
	await expect(editor).toHaveCount(0);
	expect(await morphs()).toEqual([]);
});

test("a click on the preview edits the clicked element and gets the focus back", async ({
	page,
}) => {
	await page.goto("/test/browser/settings.html");
	await page.getByRole("button", { name: "Overlay", exact: true }).click();
	const caption = await page
		.locator('.memo-preview-frame [data-overlay-part="caption"]')
		.boundingBox();
	if (!caption) throw Error("Missing caption");
	await page.mouse.click(caption.x + caption.width / 2, caption.y + caption.height / 2);
	const editor = page.getByRole("dialog", { name: "Overlay editor" });
	await settled(editor);
	await expect(editor.getByRole("button", { name: "Caption", exact: true })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await page.keyboard.press("Escape");
	const surface = page.getByRole("button", { name: "Open the editor on the clicked element" });
	await expect(surface).toBeFocused();
	await expect(surface).toHaveAttribute("tabindex", "-1");
});

test("the controls of the editor explain themselves on focus and on hover", async ({ page }) => {
	const editor = await open(page);
	const guides = editor.getByRole("switch", { name: "Alignment help" });
	const tip = editor.getByRole("tooltip").filter({ hasText: "Hold Alt to place it freely" });
	await expect(guides).toHaveAccessibleDescription(/sticks to the center and the edges/);
	await expect(tip).toBeHidden();
	await editor.getByRole("button", { name: /^Move with arrow keys/ }).focus();
	// Safari only reaches every control with Option+Tab.
	await page.keyboard.press(process.platform === "darwin" ? "Alt+Tab" : "Tab");
	await expect(guides).toBeFocused();
	await expect(tip).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(tip).toBeHidden();
	await expect(editor).toBeVisible();

	for (const [control, text] of [
		[
			editor.getByText("Keep the name and avatar together", { exact: true }),
			"Moving one moves the other",
		],
		[editor.getByText("Example", { exact: true }), "Only changes the example"],
		[editor.getByRole("button", { name: "Try every format" }), "Switches the example every"],
		[editor.getByRole("button", { name: "Play the animation" }), "Shows the entrance"],
		[editor.getByText("Lock", { exact: true }), "by mistake"],
		[editor.getByText("Size", { exact: true }), "yellow corner in the preview"],
		[editor.getByRole("button", { name: "Test on my screen" }), "over your screen"],
	] as const) {
		await control.hover();
		await expect(editor.getByRole("tooltip").filter({ hasText: text })).toBeVisible();
	}
	// Nothing to undo yet: the disabled button still says what it does.
	await editor.getByRole("button", { name: "Undo" }).hover({ force: true });
	await expect(editor.getByRole("tooltip").filter({ hasText: "Go back one change" })).toBeVisible();
	for (const [name, description] of [
		["Size", /bigger or smaller/],
		["Text width", /wraps to a new line/],
	] as const) {
		await editor.getByRole("button", { name: "Caption", exact: true }).click();
		await expect(editor.getByRole("slider", { name, exact: true })).toHaveAccessibleDescription(
			description,
		);
	}
	await expect(
		editor.getByRole("combobox", { name: "Space between lines" }),
	).toHaveAccessibleDescription(/when the text takes several/);
});
