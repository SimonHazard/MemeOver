import { expect, type Page } from "@playwright/test";
import { CLASSIC_LOOK, SURPRISE_LOOK } from "../../app/src/shared/built-in-profiles";

export const lookOf = (surprise: boolean) => (surprise ? SURPRISE_LOOK : CLASSIC_LOOK);

export const timedVideo = {
	duration: 30,
	volume: 80,
	syncMediaDuration: false,
	...CLASSIC_LOOK,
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
	const lettering = page.locator(".overlay-author-lettering");
	await expect(lettering).toBeVisible();
	await expect(page.locator(".overlay-media video")).toHaveAttribute("data-original", "yes");
	await expect(video).toBeVisible();
	// Linux WebKit returns the media volume rounded to single precision.
	const volume = () => video.evaluate((player: HTMLVideoElement) => player.volume);
	await expect.poll(volume).toBeCloseTo(0.2, 6);
	await change(false);
	await expect(lettering).toHaveCount(0);
	await expect(video).toHaveAttribute("data-original", "yes");
	await expect.poll(volume).toBeCloseTo(0.8, 6);
	// The original 30s deadline must survive both updates.
	await page.clock.fastForward(13_000);
	await expect(video).toHaveCount(0);
}
