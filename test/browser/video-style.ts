import { expect, type Page } from "@playwright/test";

export const timedVideo = {
	duration: 30,
	volume: 80,
	syncMediaDuration: false,
	surpriseOverlay: false,
};

export async function checkVideoStyleChange(
	page: Page,
	change: (enabled: boolean) => Promise<void>,
) {
	const video = page.locator("video");
	await video.evaluate((player) => {
		Object.defineProperties(player, { videoWidth: { value: 640 }, videoHeight: { value: 360 } });
		player.dataset.original = "yes";
		player.dispatchEvent(new Event("loadedmetadata"));
		player.dispatchEvent(new Event("loadeddata"));
		player.dispatchEvent(new Event("play"));
	});
	await page.clock.fastForward(18_000);
	await change(true);
	await expect(page.locator(".surprise-media video")).toHaveAttribute("data-original", "yes");
	await expect(video).toBeVisible();
	// Linux WebKit returns the media volume rounded to single precision.
	const volume = () => video.evaluate((player: HTMLVideoElement) => player.volume);
	await expect.poll(volume).toBeCloseTo(0.2, 6);
	await change(false);
	await expect(page.locator(".surprise-media")).toHaveCount(0);
	await expect(video).toHaveAttribute("data-original", "yes");
	await expect.poll(volume).toBeCloseTo(0.8, 6);
	// The original 30s deadline must survive both updates.
	await page.clock.fastForward(13_000);
	await expect(video).toHaveCount(0);
}
