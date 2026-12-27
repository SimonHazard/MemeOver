import { expect, type Locator, type Page, test } from "@playwright/test";

/** 8×8 GIF that loops over red, green and blue, 80 ms each. */
const GIF = Buffer.from(
	"R0lGODlhCAAIAPIAAAAAAP8AAAD/AAAA////AAD///8A/////yH/C05FVFNDQVBFMi4wAwEAAAAh+QQJCAAAACwAAAAACAAIAAADJhgREYEREREYERGBERERGBERgRERERgREYEREREYERGBERERGBGRACH5BAkIAAAALAAAAAAIAAgAAAMmKCIigiIiIigiIoIiIiIoIiKCIiIiKCIigiIiIigiIoIiIiIoIpIAIfkECQgAAAAsAAAAAAgACAAAAyY4MzODMzMzODMzgzMzMzgzM4MzMzM4MzODMzMzODMzgzMzMzgzkwA7",
	"base64",
);
const FIRST_FRAME = [255, 0, 0];

function meme(file: string, author: string, minute: number, media_type = "gif") {
	const at = 1_767_225_600_000 + minute * 60_000;
	return {
		type: "MEDIA",
		media_type,
		media_url: `https://media.tenor.com/${file}`,
		message_id: file,
		queueId: file,
		author_id: String(100 + minute),
		author_username: author,
		author_avatar_url: "",
		timestamp: at,
		recordedAt: at,
	};
}

/** Playwright keeps every page focused, so the tests send the events a real window gets. */
function send(page: Page, type: "focus" | "blur") {
	return page.evaluate((type) => window.dispatchEvent(new Event(type)), type);
}

async function setHistory(page: Page, items: ReturnType<typeof meme>[]) {
	await page.evaluate(async (items) => {
		localStorage.setItem("test-store:history.json", JSON.stringify({ history: items }));
		await (window as unknown as { testEmit: (name: string) => Promise<void> }).testEmit(
			"history-updated",
		);
	}, items);
}

/** Colour a person sees in the middle of the picture. */
async function colour(picture: Locator) {
	const screenshot = (await picture.screenshot()).toString("base64");
	return picture.page().evaluate(async (data) => {
		const image = new Image();
		image.src = `data:image/png;base64,${data}`;
		await image.decode();
		const context = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
		context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
		return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
	}, screenshot);
}

async function open(page: Page, items: ReturnType<typeof meme>[]) {
	await page.route("https://media.tenor.com/**", (route) =>
		route.request().url().includes("missing")
			? route.fulfill({ status: 404 })
			: route.fulfill({ contentType: "image/gif", body: GIF }),
	);
	await page.addInitScript((items) => {
		localStorage.setItem("test-store:history.json", JSON.stringify({ history: items }));
	}, items);
	await page.goto("/test/browser/settings.html");
	const reel = page.getByRole("region", { name: "History", exact: true });
	await expect(reel.locator(".memo-film-image img")).toHaveCount(items.length);
	return reel;
}

test("animated pictures rest while another app has the focus and resume with it", async ({
	page,
}) => {
	const reel = await open(page, [
		meme("a.gif", "Alex", 2),
		meme("b.gif", "Sam", 1, "sticker"),
		meme("photo.gif", "Jo", 0, "image"),
	]);
	const stills = reel.locator("canvas");
	const pictures = {
		thumbnail: reel.locator(".memo-film-image").first(),
		sticker: reel.locator(".memo-film-image").nth(1),
		stage: reel.locator(".memo-projection"),
	};
	for (const picture of Object.values(pictures)) {
		await expect(picture.locator("img")).toHaveJSProperty("naturalWidth", 8);
		await expect.poll(() => colour(picture)).not.toEqual(FIRST_FRAME);
	}
	await expect(stills).toHaveCount(0);
	const spoken = await reel.ariaSnapshot();
	const boxes = await Promise.all(
		Object.values(pictures).map((p) => p.locator("img").boundingBox()),
	);

	await send(page, "blur");
	// A plain picture has nothing to stop.
	await expect(stills).toHaveCount(3);
	for (const [index, picture] of Object.values(pictures).entries()) {
		await expect(picture.locator("img")).toBeHidden();
		await expect(picture.locator("img")).toHaveAttribute("data-media-type", /gif|sticker/);
		expect(await picture.locator("canvas").boundingBox()).toEqual(boxes[index]);
		expect(await colour(picture)).toEqual(FIRST_FRAME);
	}
	expect(await reel.ariaSnapshot()).toBe(spoken);

	await send(page, "focus");
	await expect(stills).toHaveCount(0);
	for (const picture of Object.values(pictures)) {
		await expect(picture.locator("img")).toBeVisible();
		await expect.poll(() => colour(picture)).not.toEqual(FIRST_FRAME);
	}
});

test("memes that arrive in the background rest too, and a failed one keeps its icon", async ({
	page,
}) => {
	const first = meme("a.gif", "Alex", 0);
	const reel = await open(page, [first]);
	const frames = reel.locator(".memo-film-image");
	await expect(frames.first().locator("img")).toHaveJSProperty("naturalWidth", 8);
	await send(page, "blur");
	await setHistory(page, [meme("missing.gif", "Sam", 2), meme("new.gif", "Taylor", 1), first]);
	await expect(frames).toHaveCount(3);
	await expect(frames.nth(0).locator("svg")).toBeVisible();
	await expect(frames.nth(1).locator("canvas")).toBeVisible();
	await expect(frames.nth(2).locator("canvas")).toBeVisible();

	// The focus can return while no picture is there to hear it.
	await setHistory(page, []);
	await expect(frames).toHaveCount(0);
	await send(page, "focus");
	await setHistory(page, [first]);
	await expect(frames.locator("img")).toHaveJSProperty("naturalWidth", 8);
	await expect.poll(() => colour(frames.first())).not.toEqual(FIRST_FRAME);
	await expect(reel.locator("canvas")).toHaveCount(0);
});

test("the click that brings the focus back still selects its frame", async ({ page }) => {
	const reel = await open(page, [meme("a.gif", "Alex", 1), meme("b.gif", "Sam", 0)]);
	const sam = reel.getByRole("button", { name: /^Sam/ });
	await expect(sam.locator("img")).toHaveJSProperty("naturalWidth", 8);
	await send(page, "blur");
	await expect(sam.locator("canvas")).toBeVisible();
	await sam.hover();
	await page.mouse.down();
	await send(page, "focus");
	await expect(sam.locator("canvas")).toHaveCount(0);
	await page.mouse.up();
	await expect(sam).toHaveAttribute("aria-pressed", "true");

	// The selection slides its picture in. The copy must not, or it would fade in at every switch.
	const stage = reel.locator(".memo-projected-stage .memo-projection");
	await expect(stage.locator("img")).toHaveJSProperty("naturalWidth", 8);
	await send(page, "blur");
	await expect(stage.locator("canvas")).toBeVisible();
	expect(await stage.locator("canvas").evaluate((still) => still.getAnimations().length)).toBe(0);
});
