import type { Page } from "@playwright/test";

/** How many pixels of the page are not fully transparent. */
export async function visiblePixels(page: Page): Promise<number> {
	const screenshot = await page.screenshot({ omitBackground: true });
	return page.evaluate(async (data) => {
		const image = new Image();
		image.src = `data:image/png;base64,${data}`;
		await image.decode();
		const canvas = document.createElement("canvas");
		canvas.width = image.naturalWidth;
		canvas.height = image.naturalHeight;
		const context = canvas.getContext("2d") as CanvasRenderingContext2D;
		context.drawImage(image, 0, 0);
		const { data: pixels } = context.getImageData(0, 0, canvas.width, canvas.height);
		let visible = 0;
		for (let alpha = 3; alpha < pixels.length; alpha += 4) {
			if ((pixels[alpha] ?? 0) > 0) visible++;
		}
		return visible;
	}, screenshot.toString("base64"));
}
