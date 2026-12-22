import { expect, test } from "@playwright/test";

// With dev:site running, run bunx playwright test -c site/test.
test.use({ baseURL: process.env.SITE_URL ?? "http://localhost:4321" });

for (const [prefix, label, descriptions] of [
	["/", "Reaction", ["A pair of eyes looking sideways", "A flame", "A skull", "A party popper"]],
	[
		"/fr/",
		"Réaction",
		["Deux yeux qui regardent de côté", "Une flamme", "Un crâne", "Un canon à confettis"],
	],
] as const) {
	for (const path of [prefix, `${prefix}livechat-discord/`]) {
		test(`reaction status follows the displayed emoji on ${path}`, async ({ page }) => {
			await page.goto(path);
			const preview = page.locator("[data-overlay-preview]");
			const button = preview.getByRole("button", { name: label, exact: true });
			for (const [index, emoji] of ["👀", "🔥", "💀", "🎉", "👀"].entries()) {
				await button.click();
				await expect(preview.locator('[data-sample="reaction"]:visible')).toHaveText(emoji);
				await expect(preview.getByRole("status")).toHaveText(descriptions[index % 4]);
			}
		});
	}
}
