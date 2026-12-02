import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const history = [
	{ message_id: "m1", queueId: "first", author_username: "Alex", text: "First projection" },
	{ message_id: "m2", queueId: "second", author_username: "Sam", text: "Second projection" },
].map((item, index) => ({
	...item,
	type: "TEXT",
	author_id: String(100 + index),
	author_avatar_url: "",
	timestamp: 1_767_225_600_000 + index * 60_000,
	recordedAt: 1_767_225_600_000 + index * 60_000,
}));

test.use({ viewport: { width: 960, height: 668 }, reducedMotion: "reduce" });

test("the dashboard keeps its projection and focus coherent as history changes", async ({
	page,
}) => {
	await page.addInitScript((items) => {
		localStorage.setItem("test-store:history.json", JSON.stringify({ history: items }));
	}, history);
	await page.goto("/test/browser/settings.html");
	const reel = page.getByRole("region", { name: "History", exact: true });
	const first = reel.getByRole("button", { name: /^Alex/ });
	const second = reel.getByRole("button", { name: /^Sam/ });
	await expect(first).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByText(/^Server 123/)).toBeInViewport();
	await expect(reel.getByText("First projection", { exact: true })).toBeInViewport();
	await first.focus();
	await page.keyboard.press("ArrowRight");
	await expect(second).toBeFocused();
	await expect(second).toHaveAttribute("aria-pressed", "true");
	await expect(reel.getByText("Second projection", { exact: true })).toBeVisible();

	async function refresh(items: typeof history) {
		await page.evaluate(async (items) => {
			localStorage.setItem("test-store:history.json", JSON.stringify({ history: items }));
			await (window as unknown as { testEmit: (name: string) => Promise<void> }).testEmit(
				"history-updated",
			);
		}, items);
	}

	const newArrival = { ...history[0], message_id: "m3", author_username: "Taylor" };
	await refresh([newArrival, ...history]);
	await expect(reel.getByRole("button", { name: /^Taylor/ })).toBeVisible();
	await expect(second).toBeFocused();
	await expect(second).toHaveAttribute("aria-pressed", "true");
	await refresh([history[0]]);
	await expect(first).toBeFocused();
	await expect(first).toHaveAttribute("aria-pressed", "true");
	await refresh([]);
	await expect(reel.getByText("No media received yet.")).toBeVisible();
	await expect(reel.locator('[tabindex="-1"]')).toBeFocused();
});

test("expired frames explain why they cannot replace the projection", async ({ page }) => {
	await page.clock.install();
	const art = await readFile("app/test/browser/fixtures/memo-demo-media.svg");
	const seedHistory = [
		...history,
		{
			...history[1],
			message_id: "m5",
			author_username: "Jo Riley Longname With A Second Line",
			type: "MEDIA",
			media_type: "image",
			media_url: `data:image/svg+xml;base64,${art.toString("base64")}`,
		},
	];
	await page.addInitScript((items) => {
		const expiresAt = Math.floor((Date.now() + 60_000) / 1000).toString(16);
		localStorage.setItem(
			"test-store:settings.json",
			JSON.stringify({
				settings: {
					clientId: "browser-test-client",
					guildId: "123456789012345678",
					token: "test-only-token",
					historyAutoPurge: false,
				},
			}),
		);
		localStorage.setItem(
			"test-store:history.json",
			JSON.stringify({
				history: [
					items[0],
					{
						...items[1],
						type: "MEDIA",
						media_type: "image",
						media_url: "https://cdn.discordapp.com/attachments/1/2/old.png?ex=00000001",
					},
					{
						...items[1],
						message_id: "m3",
						author_username: "Taylor",
						type: "MEDIA",
						media_type: "audio",
						media_url: `https://cdn.discordapp.com/attachments/1/2/sample.mp3?ex=${expiresAt}`,
					},
					{
						...items[1],
						message_id: "m4",
						author_username: "Anonymous",
						type: "MEDIA",
						media_type: "audio",
						media_url: "https://example.com/hidden.mp3",
						anonymous: true,
					},
					items[2],
				],
			}),
		);
	}, seedHistory);
	await page.goto("/test/browser/settings.html");
	const reel = page.getByRole("region", { name: "History", exact: true });
	const first = reel.getByRole("button", { name: /^Alex/ });
	const expired = reel.getByRole("button", { name: /^Sam/ });
	const sound = reel.getByRole("button", { name: /^Taylor/ });
	const anonymous = reel.getByRole("button", { name: /^Anonymous/ });
	const image = reel.getByRole("button", { name: /^Jo Riley/ });
	const projection = reel.locator(".memo-projection");
	const hint = "This Discord link has expired. Discord media links last about 24 hours.";
	const tooltip = page.locator('[data-slot="tooltip-content"]').filter({ hasText: hint });
	await expect(expired).toBeDisabled();
	await expired.hover();
	await expect(tooltip).toHaveText(hint);
	await expired.click({ force: true });
	await expect(first).toHaveAttribute("aria-pressed", "true");
	await first.focus();
	await page.mouse.move(0, 0);
	await expect(tooltip).toBeHidden();
	await page.keyboard.press("ArrowRight");
	await expect(expired).toBeFocused();
	await expect(expired).toHaveAccessibleDescription(hint);
	await expect(tooltip).toBeVisible();
	await page.keyboard.press("Enter");
	await expect(first).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("ArrowRight");
	await expect(sound).toBeFocused();
	await expect(sound).toHaveAttribute("aria-pressed", "true");
	await expect(reel.locator('.memo-projection [data-memo-history-art="sound"]')).toHaveJSProperty(
		"naturalWidth",
		640,
	);
	await expect(projection).toHaveCSS("background-color", "rgb(190, 174, 255)");
	await anonymous.click();
	await expect(reel.locator('.memo-projection [data-memo-history-art="ghost"]')).toHaveJSProperty(
		"naturalWidth",
		640,
	);
	await expect(projection).toHaveCSS("background-color", "rgb(131, 220, 196)");
	await expect(reel.locator(".memo-frame-caption").getByText("👻", { exact: true })).toBeVisible();
	await expect(
		reel.locator(".memo-frame-caption").getByText("Anonymous", { exact: true }),
	).toHaveCount(0);
	await expect(reel.getByRole("button", { name: "Hide this author" })).toHaveCount(0);
	await image.click();
	await expect(projection).toHaveCSS("background-color", "rgb(255, 202, 86)");
	await expect(projection.locator("img")).toHaveCSS("object-fit", "contain");
	await expect
		.poll(() => projection.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth))
		.toBeGreaterThan(0);
	await expect
		.poll(() =>
			projection.evaluate(
				(stage) =>
					stage.getBoundingClientRect().height -
					(stage.parentElement?.getBoundingClientRect().height ?? 0),
			),
		)
		.toBe(0);
	await sound.focus();
	await page.keyboard.press("Enter");
	await page.clock.fastForward(61_000);
	await expect(sound).toBeFocused();
	await expect(sound).toBeDisabled();
	await expect(first).toHaveAttribute("aria-pressed", "true");
	await expect(reel.getByText("First projection", { exact: true })).toBeVisible();
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
	test(`the five routes can be switched in quick succession (${reducedMotion})`, async ({
		page,
	}) => {
		await page.emulateMedia({ reducedMotion });
		await page.goto("/test/browser/settings.html");
		const nav = page.getByRole("navigation");
		await expect(nav.getByRole("button")).toHaveCount(5);
		await nav.getByRole("button", { name: "Overlay" }).press("Enter");
		await expect(nav.getByRole("button", { name: "Overlay" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		await nav.getByRole("button", { name: "Stream" }).press("Enter");
		await nav.getByRole("button", { name: "Dashboard" }).press("Enter");
		const dashboard = nav.getByRole("button", { name: "Dashboard" });
		await expect(dashboard).toHaveAttribute("aria-current", "page");
		await expect(page.getByRole("heading", { name: "History", exact: true })).toBeVisible();
		await nav.getByRole("button", { name: "Overlay" }).press("Enter");
		await expect(nav.getByRole("button", { name: "Overlay" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		const checkPill = () =>
			expect
				.poll(() =>
					nav.evaluate((element) => {
						const active = element.querySelector('[aria-current="page"]')?.getBoundingClientRect();
						const pill = element.querySelector(".memo-tab-pill")?.getBoundingClientRect();
						if (!active || !pill) return false;
						return (
							Math.abs(active.x - pill.x) < 1 &&
							Math.abs(active.y - pill.y) < 1 &&
							Math.abs(active.width - pill.width) < 1 &&
							Math.abs(active.height - pill.height) < 1
						);
					}),
				)
				.toBe(true);
		await checkPill();
		await page.setViewportSize({ width: 390, height: 844 });
		await checkPill();
	});
}
