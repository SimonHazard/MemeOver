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
