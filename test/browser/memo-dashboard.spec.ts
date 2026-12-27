import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
	demoServerName,
	longAuthorName,
	longServerName,
	rtlAuthorName,
} from "../../app/test/browser/fixtures/memo-dashboard-data";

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

test.describe("dashboard extreme data", () => {
	test.skip(process.env.BROWSER_PRODUCTION === "1", "Dashboard data switch is development-only");

	test("wide dashboard aligns equally sized cards while keeping the reel compact", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1740, height: 760 });
		await page.goto("/test/browser/settings.html?data=demo&lang=fr");
		const name = page.locator(".memo-club-name");
		await expect(name).toHaveText(demoServerName);
		await expect(name).not.toHaveAttribute("data-name-overflows");
		const club = await page.locator(".memo-club").boundingBox();
		const reel = await page.locator(".memo-reel").boundingBox();
		expect(club).not.toBeNull();
		expect(reel).not.toBeNull();
		expect(club?.width).toBeGreaterThan(500);
		expect(reel?.width).toBeCloseTo(club?.width ?? 0, 0);
		expect(reel?.height).toBeCloseTo(club?.height ?? 0, 0);
		expect(reel?.y).toBeCloseTo(club?.y ?? 0, 0);
		expect(reel?.x).toBeGreaterThan((club?.x ?? 0) + (club?.width ?? 0));
		const projection = await page.locator(".memo-projection").boundingBox();
		expect(projection?.height).toBeLessThan(250);
		await expect(page.getByRole("button", { name: "Changer", exact: true })).toBeVisible();
		await expect(page.getByRole("button", { name: "Rejouer", exact: true })).toBeVisible();
	});

	test("long names scroll only on overflow and can be read with the keyboard", async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 844 });
		await page.emulateMedia({ reducedMotion: "no-preference" });
		await page.goto("/test/browser/settings.html?data=worst&lang=fr&theme=dark");
		const server = page.locator(".memo-club-name");
		const author = page.locator(".memo-frame-caption .memo-overflow-name");
		await expect(server).toHaveText(longServerName);
		await expect(author).toHaveText(longAuthorName);
		await expect(page.locator(".memo-frame-caption [data-slot=avatar-fallback]")).toHaveText(
			"👩🏽‍💻",
		);
		await expect(server).toHaveAttribute("data-name-overflows", "true");
		await expect(author).toHaveAttribute("data-name-overflows", "true");
		await expect(page.locator(".memo-club-copy .memo-club-name")).toHaveCount(1);
		await expect
			.poll(() =>
				server.locator("span").evaluate((element) => {
					const transform = getComputedStyle(element).transform;
					return transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m41;
				}),
			)
			.toBeLessThan(-2);
		await expect(server.locator("span")).toHaveCSS("animation-name", "memo-read-name");

		await server.focus();
		await expect(page.locator("[data-slot=tooltip-content]:visible")).toHaveText(longServerName);
		await expect(server.locator("span")).toHaveCSS("animation-name", "none");
		await page.keyboard.press("Escape");
		await expect(page.locator("[data-slot=tooltip-content]:visible")).toHaveCount(0);

		await page.emulateMedia({ reducedMotion: "reduce" });
		await author.focus();
		await expect(author.locator("span")).toHaveCSS("animation-name", "none");
		await expect(page.locator("[data-slot=tooltip-content]:visible")).toHaveText(longAuthorName);
		await page.getByRole("button", { name: new RegExp(rtlAuthorName) }).click();
		await expect(author).toHaveText(rtlAuthorName);
		await expect(author).toHaveCSS("direction", "rtl");
		await expect(page.getByRole("button", { name: "Rejouer", exact: true })).toBeVisible();
		await expect(page.getByRole("button", { name: "Changer", exact: true })).toBeVisible();
	});

	test("a signed-in user whose server is gone sees the fallback name", async ({ page }) => {
		await page.goto("/test/browser/settings.html?data=empty");
		await expect(page.getByText("Configured server", { exact: true })).toBeVisible();
	});
});

test("Memo changes with the release line", async ({ page }) => {
	await page.addInitScript(() => {
		const version = localStorage.getItem("test-app-version") ?? "1.16.0";
		localStorage.setItem("test-app-version", version);
		localStorage.setItem(
			"test-store:whats-new.json",
			JSON.stringify({ "whats-new-seen": version }),
		);
	});
	const mascot = page.locator(".memo-club-mascot");
	await page.goto("/test/browser/settings.html");
	await expect(mascot).toBeVisible();
	await expect
		.poll(() => mascot.evaluate((image: HTMLImageElement) => image.naturalWidth))
		.toBeGreaterThan(0);
	const original = await mascot.getAttribute("src");

	async function upgrade(version: string) {
		await page.evaluate((next) => localStorage.setItem("test-app-version", next), version);
		await page.reload();
	}
	await upgrade("1.17.0");
	await expect(mascot).toHaveAttribute("src", /patchwork/);
	await expect(mascot).not.toHaveAttribute("src", original ?? "");
	await expect
		.poll(() => mascot.evaluate((image: HTMLImageElement) => image.naturalWidth))
		.toBeGreaterThan(0);
	const alpha = await mascot.evaluate((image: HTMLImageElement) => {
		const canvas = document.createElement("canvas");
		canvas.width = 64;
		canvas.height = 64;
		const context = canvas.getContext("2d");
		if (!context) throw new Error("Could not read the mascot pixels");
		context.drawImage(image, 0, 0, 64, 64);
		return {
			corner: context.getImageData(5, 5, 1, 1).data[3],
			face: context.getImageData(32, 32, 1, 1).data[3],
		};
	});
	expect(alpha).toEqual({ corner: 0, face: 255 });
});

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
	await expect(page.getByText("Configured server", { exact: true })).toBeInViewport();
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

test("the dashboard shows new media after a tab switch and slides from the right side", async ({
	page,
}) => {
	const seed = (items: typeof history) =>
		page.evaluate(
			(items) =>
				localStorage.setItem("test-store:history.json", JSON.stringify({ history: items })),
			items,
		);
	const emitUpdate = () =>
		page.evaluate(() =>
			(window as unknown as { testEmit: (name: string) => Promise<void> }).testEmit(
				"history-updated",
			),
		);
	await page.addInitScript((items) => {
		if (!localStorage.getItem("test-store:history.json"))
			localStorage.setItem("test-store:history.json", JSON.stringify({ history: items }));
	}, history);
	await page.goto("/test/browser/settings.html");
	const reel = page.getByRole("region", { name: "History", exact: true });
	const first = reel.getByRole("button", { name: /^Alex/ });
	await expect(first).toHaveAttribute("aria-pressed", "true");

	const taylor = { ...history[0], message_id: "m3", author_username: "Taylor" };
	await seed([taylor, ...history]);
	await emitUpdate();
	const newest = reel.getByRole("button", { name: /^Taylor/ });
	await newest.click();
	await expect(newest).toHaveAttribute("aria-pressed", "true");
	await expect(reel.locator('[style*="--frame-dir"]')).toHaveAttribute(
		"style",
		/--frame-dir: -6px/,
	);

	await page.getByRole("button", { name: "Settings", exact: true }).click();
	await expect(reel).toHaveCount(0);
	await seed([{ ...taylor, message_id: "m4", author_username: "Robin" }, taylor, ...history]);
	await page.getByRole("button", { name: "Dashboard", exact: true }).click();
	await expect(reel.getByRole("button", { name: /^Robin/ })).toBeVisible();
});

test("expired frames remain selectable for moderation while replay is blocked", async ({
	page,
}) => {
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
	await expect(expired).toBeEnabled();
	await expired.hover();
	await expect(tooltip).toBeVisible();
	await expired.click();
	await expect(expired).toHaveAttribute("aria-pressed", "true");
	await expect(reel.getByRole("button", { name: "Replay", exact: true })).toBeDisabled();
	await first.focus();
	await page.mouse.move(0, 0);
	await expect(tooltip).toBeHidden();
	await page.keyboard.press("ArrowRight");
	await expect(expired).toBeFocused();
	await expect(expired).toHaveAccessibleDescription(hint);
	await expect(tooltip).toBeVisible();
	await page.keyboard.press("Enter");
	await expect(expired).toHaveAttribute("aria-pressed", "true");
	await expect(reel.getByRole("button", { name: "Hide this author" })).toBeEnabled();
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
	await expect(sound).toHaveAttribute("aria-pressed", "true");
	await expect(sound).toHaveAccessibleDescription(hint);
	await expect(reel.getByRole("button", { name: "Replay", exact: true })).toBeDisabled();
	await expect(reel.getByRole("button", { name: "Hide this author" })).toBeEnabled();
	await expect(projection.getByText("Expired", { exact: true })).toBeVisible();
});

test("the five routes can be switched in quick succession", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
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
