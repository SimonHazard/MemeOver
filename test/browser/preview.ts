import { expect, type Locator, type Page } from "@playwright/test";

/** Height the overlay leaves to a portrait media, next to its author and its caption. */
export const FULL_SAMPLE = 0.83;

/** Height of the sample in the page preview, as a share of the simulated screen. */
export async function expectSampleHeight(root: Page | Locator, share: number) {
	await expect
		.poll(() =>
			root
				.locator(".memo-preview-stage")
				.first()
				.evaluate((stage) => {
					const media = stage.querySelector(".memo-preview-media");
					return (
						(media?.getBoundingClientRect().height ?? 0) / stage.getBoundingClientRect().height
					);
				}),
		)
		.toBeCloseTo(share, 1);
}
