import { expect, test } from "@playwright/test";

for (const text of [false, true]) {
	for (const background of [false, true]) {
		test(`author badge is centered with one background (${text ? "text" : "media"}, background ${background})`, async ({
			page,
		}) => {
			await page.emulateMedia({ reducedMotion: "reduce" });
			await page.goto(
				`/test/browser/overlay.html?${text ? "text&" : ""}${background ? "background" : ""}`,
			);
			const badge = page.getByText("iXeDay SimoHz", { exact: true }).locator("..");
			await expect(badge).toBeVisible();
			await expect.poll(() => badge.evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
			const geometry = await badge.evaluate((e) => {
				const rect = e.getBoundingClientRect();
				const content = document.querySelector(".overlay-background");
				if (!content || !e.parentElement) throw new Error("Missing content");
				const box = content.getBoundingClientRect();
				return {
					centerDelta: Math.abs(rect.x + rect.width / 2 - box.x - box.width / 2),
					gap: box.y - rect.bottom,
					parentBackground: getComputedStyle(e.parentElement).backgroundColor,
					badgeBackground: getComputedStyle(e).backgroundColor,
					badgeShadow: getComputedStyle(e).boxShadow,
					badgeBackdrop: getComputedStyle(e).backdropFilter,
					contentBackground: getComputedStyle(content).backgroundColor,
				};
			});
			expect(geometry.centerDelta).toBeLessThan(1);
			expect(geometry.gap).toBeGreaterThanOrEqual(7);
			expect(geometry.parentBackground).toBe("rgba(0, 0, 0, 0)");
			expect(geometry.badgeBackground).not.toBe("rgba(0, 0, 0, 0)");
			expect(geometry.badgeShadow).toBe("none");
			expect(geometry.badgeBackdrop).toBe("none");
			if (background) expect(geometry.contentBackground).toBe("rgba(51, 102, 153, 0.8)");
		});
	}
}

test("long author names stay inside the content width and anonymous media hides the badge", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 800, height: 600 });
	await page.goto("/test/browser/overlay.html?background&long");
	const badge = page.getByText(/A very long author name/).locator("..");
	await expect(badge).toBeVisible();
	const widths = await badge.evaluate((e) => {
		const name = e.lastElementChild;
		if (!name) throw new Error("Missing author name");
		return {
			badge: e.getBoundingClientRect().width,
			available: 0.6 * Math.min(innerWidth, innerHeight),
			truncated: name.scrollWidth > name.clientWidth,
		};
	});
	expect(widths.badge).toBeLessThanOrEqual(widths.available);
	expect(widths.truncated).toBe(true);
	await page.goto("/test/browser/overlay.html?background&anonymous");
	await expect(page.locator("#display img")).toBeVisible();
	await expect(page.getByText("iXeDay SimoHz", { exact: true })).toHaveCount(0);
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
	test(`popup badge appears on every item and exits without blocking (${reducedMotion})`, async ({
		page,
	}) => {
		const errors: string[] = [];
		page.on("pageerror", (error) => errors.push(error.message));
		await page.emulateMedia({ reducedMotion });
		await page.goto("/test/browser/overlay.html?popup");
		const badge = page.getByText("iXeDay SimoHz", { exact: true }).locator("..");
		for (let index = 0; index < 3; index++) {
			await expect(badge).toBeVisible();
			await expect.poll(() => badge.evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
			await expect(badge.locator('[data-slot="avatar-image"]')).toBeVisible();
			await page.getByRole("button", { name: "Hide media" }).click();
			await expect(badge).toHaveCount(0);
			await expect(page.locator("#exits")).toHaveText(String(index + 1));
			await page.getByRole("button", { name: "Show next media" }).click();
		}
		// Replace an item while the previous entrance is still running.
		await page.getByRole("button", { name: "Show next media" }).click();
		await page.getByRole("button", { name: "Show next media" }).click();
		await expect(badge).toHaveCount(1);
		await expect.poll(() => badge.evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
		expect(errors).toEqual([]);
	});
}

test("attribution stays readable when its entrance is cancelled or disabled", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto("/test/browser/overlay.html");
	const badge = page.getByText("iXeDay SimoHz", { exact: true }).locator("..");
	await badge.evaluate((e) => {
		for (const animation of e.getAnimations()) animation.cancel();
	});
	await expect.poll(() => badge.evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
	await page.addStyleTag({ content: ".overlay-author-badge { animation: none !important; }" });
	await page.reload();
	await page.addStyleTag({ content: ".overlay-author-badge { animation: none !important; }" });
	await expect.poll(() => badge.evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
	test(`every reaction renders and completes at fade bounds (${reducedMotion})`, async ({
		page,
	}) => {
		const errors: string[] = [];
		page.on("pageerror", (error) => errors.push(error.message));
		await page.emulateMedia({ reducedMotion });
		await page.goto("/test/browser/overlay.html?reactions");
		const reactions = page.locator("#root > .fixed > .absolute");
		await expect(reactions).toHaveCount(6);
		await expect
			.poll(() =>
				reactions.evaluateAll(
					(nodes) => nodes.filter((e) => Number(getComputedStyle(e).opacity) > 0).length,
				),
			)
			.toBe(6);
		await expect(reactions).toHaveCount(0);
		expect(errors).toEqual([]);
	});
}

for (const position of ["center", "top", "bottom", "bottom-left"]) {
	for (const viewport of [
		{ width: 1920, height: 1080 },
		{ width: 1440, height: 900 },
	]) {
		test(`tall media keeps the author badge on screen (${position}, ${viewport.width}×${viewport.height})`, async ({
			page,
		}) => {
			await page.emulateMedia({ reducedMotion: "reduce" });
			await page.setViewportSize(viewport);
			await page.goto(`/test/browser/overlay.html?portrait&background&position=${position}`);
			const badge = page.getByText("iXeDay SimoHz", { exact: true }).locator("..");
			await expect(badge).toBeVisible();
			// The avatar is an <img> too: the media is the last one.
			const media = page.locator("#display img").last();
			await expect(media).toBeVisible();
			await expect.poll(() => media.evaluate((e) => (e as HTMLImageElement).complete)).toBe(true);
			const bounds = await badge.evaluate((e) => {
				const images = document.querySelectorAll("#display img");
				const content = images[images.length - 1];
				if (!content) throw new Error("Missing media");
				const probe = document.getElementById("badge-height-probe");
				if (!probe) throw new Error("Missing badge height probe");
				return {
					badgeTop: e.getBoundingClientRect().top,
					badgeHeight: e.getBoundingClientRect().height,
					reservedBadgeHeight: probe.getBoundingClientRect().height,
					mediaBottom: content.getBoundingClientRect().bottom,
					height: innerHeight,
				};
			});
			// The height cap must reserve what the badge really renders.
			expect(Math.abs(bounds.badgeHeight - bounds.reservedBadgeHeight)).toBeLessThanOrEqual(1);
			expect(bounds.badgeTop).toBeGreaterThanOrEqual(0);
			expect(bounds.mediaBottom).toBeLessThanOrEqual(bounds.height);
		});
	}
}

test("a media hidden during its entrance leaves from its current scale", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto("/test/browser/overlay.html?popup&bounce");
	const states = await page.locator(".overlay-stack").evaluate(async (node) => {
		const element = node as HTMLElement;
		const named = (name: string) =>
			element.getAnimations().find((item) => (item as CSSAnimation).animationName === name);
		// The exit plays on the parent, over an entrance that keeps running.
		const popup = element.parentElement as HTMLElement;
		const state = () =>
			[element, popup]
				.map((node) => getComputedStyle(node))
				.reduce(
					([scale, opacity], style) => [
						scale * (style.transform === "none" ? 1 : new DOMMatrix(style.transform).a),
						opacity * Number(style.opacity),
					],
					[1, 1],
				);
		const button = (name: string) =>
			[...document.querySelectorAll("button")].find((item) => item.textContent === name);
		// Restart after navigation so slow runners can seek the same points deterministically.
		element.style.animationName = "none";
		void element.offsetWidth;
		element.style.animationName = "";
		const entrance = named("overlay-bounce");
		entrance?.pause();
		if (entrance) entrance.currentTime = 70;
		const before = state();
		button("Hide media")?.click();
		await Promise.resolve();
		const exit = popup.getAnimations()[0];
		exit?.pause();
		const seek = (ms: number) => {
			if (exit) exit.currentTime = ms;
			return state();
		};
		return { before, start: seek(0), middle: seek(40), end: seek(129.9) };
	});
	expect(states.start[0]).toBeCloseTo(states.before[0], 2);
	expect(states.start[1]).toBeCloseTo(states.before[1], 2);
	expect(states.middle[0]).toBeLessThan(states.before[0]);
	expect(states.middle[1]).toBeLessThan(states.before[1]);
	expect(states.end[0]).toBeCloseTo(states.before[0] * 0.96, 2);
	expect(states.end[1]).toBeCloseTo(0, 2);
});

test("a media hidden after its entrance only plays the exit", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto("/test/browser/overlay.html?popup&bounce");
	const popup = page.locator(".overlay-stack");
	await popup.evaluate((node) => Promise.all(node.getAnimations().map((item) => item.finished)));
	const running = await popup.evaluate(async (node) => {
		[...document.querySelectorAll("button")]
			.find((item) => item.textContent === "Hide media")
			?.click();
		await Promise.resolve();
		return [node, node.parentElement as Element]
			.flatMap((element) => element.getAnimations())
			.map((item) => (item as CSSAnimation).animationName);
	});
	expect(running).toEqual(["overlay-exit"]);
	await expect(popup).toHaveCount(0);
	await expect(page.locator("#exits")).toHaveText("1");
});

test("entrances still move in engines without linear() easing", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto("/test/browser/overlay.html?popup&bounce");
	const easings = await page.evaluate(() => {
		// Such an engine skips the @supports block, so remove it.
		for (const sheet of document.styleSheets) {
			for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
				const rule = sheet.cssRules[i];
				if (rule instanceof CSSSupportsRule && rule.conditionText.includes("linear(0"))
					sheet.deleteRule(i);
			}
		}
		return [".overlay-stack", ".overlay-avatar"].map((selector) => {
			const node = document.querySelector(selector);
			return node ? getComputedStyle(node).animationTimingFunction : "";
		});
	});
	for (const easing of easings) expect(easing).toMatch(/^cubic-bezier\(/);
});

test("the media spring starts at 0.3, overshoots and settles at 280 ms", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto("/test/browser/overlay.html?popup&bounce");
	const sample = await page.locator(".overlay-stack").evaluate((node) => {
		// Restart after navigation so slow runners can seek the same points deterministically.
		const element = node as HTMLElement;
		element.style.animationName = "none";
		void element.offsetWidth;
		element.style.animationName = "";
		const animation = element.getAnimations()[0];
		animation.pause();
		const scales = [0, 70, 160, 280].map((ms) => {
			animation.currentTime = ms;
			return new DOMMatrix(getComputedStyle(element).transform).a;
		});
		return { duration: animation.effect?.getTiming().duration, scales };
	});
	expect(sample.duration).toBe(280);
	for (const [index, value] of [0.3, 0.824, 1.0106, 1].entries())
		expect(sample.scales[index]).toBeCloseTo(value, 2);
});

test("each entrance setting plays its own animation, for its own duration", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	const running = () =>
		page.locator(".overlay-stack").evaluate((stack) =>
			[stack, stack.querySelector(".overlay-media") as Element].map((node) => {
				const { animationName, animationDuration } = getComputedStyle(node);
				return animationName === "none" ? null : `${animationName} ${animationDuration}`;
			}),
		);
	// The classic look too: only the media bursts out, between an author and a caption in place.
	await page.goto("/test/browser/overlay.html?popup");
	await expect(page.locator(".overlay-author-badge")).toBeVisible();
	await expect.poll(running).toEqual([null, "overlay-surge 0.16s"]);
	await page.goto("/test/browser/overlay.html?popup&bounce");
	await expect.poll(running).toEqual(["overlay-bounce 0.28s", null]);
	// A message has no media: it moves as a whole.
	await page.goto("/test/browser/overlay.html?popup&text");
	await expect
		.poll(() =>
			page.locator(".overlay-stack").evaluate((node) => getComputedStyle(node).animationName),
		)
		.toBe("overlay-surge");
});

for (const reducedMotion of ["reduce", "no-preference"] as const) {
	test(`surprise keeps the caption still while the media pops in (${reducedMotion})`, async ({
		page,
	}) => {
		await page.emulateMedia({ reducedMotion });
		await page.addInitScript(() => {
			const frames: number[][] = [];
			const framesSeen = new Promise<number[][]>((resolve) => {
				function record() {
					const media = document.querySelector(".overlay-media");
					const caption = document.querySelector(".overlay-caption");
					const last = document.querySelector(".overlay-author-name > span:last-child");
					// The media has a size before it is loaded, but stays hidden until then.
					if (media && caption && getComputedStyle(media).visibility === "visible")
						frames.push([
							media.getBoundingClientRect().width / media.clientWidth,
							caption.getBoundingClientRect().width,
							last ? Number(getComputedStyle(last).opacity) : 1,
							performance.now(),
						]);
					if (!frames.length || performance.now() - frames[0][3] < 1150)
						requestAnimationFrame(record);
					else resolve(frames);
				}
				requestAnimationFrame(record);
			});
			Object.assign(window, { framesSeen });
		});
		await page.goto("/test/browser/overlay.html?popup&surprise");
		await expect(page.locator(".overlay-author")).toBeVisible();
		await expect(page.locator(".overlay-caption")).toBeVisible();
		const frames = await page.evaluate(
			() => (window as unknown as { framesSeen: Promise<number[][]> }).framesSeen,
		);
		expect(frames[0][0]).toBeCloseTo(reducedMotion === "reduce" ? 1 : 0.02, 1);
		const settled = frames[frames.length - 1];
		expect(settled[0]).toBeCloseTo(1, 1);
		expect(settled[2]).toBe(1);
		if (reducedMotion === "reduce") {
			expect(frames.every((frame) => frame[2] === 1)).toBe(true);
		} else {
			expect(frames[0][2]).toBe(0);
			const halfway = frames.find((frame) => frame[0] >= 0.5);
			expect(halfway).toBeDefined();
			if (halfway) {
				expect(halfway[3] - frames[0][3]).toBeGreaterThan(35);
				expect(halfway[3] - frames[0][3]).toBeLessThan(150);
				expect(halfway[2]).toBe(0);
			}
		}
		expect(frames[0][1]).toBeGreaterThan(settled[1] * 0.85);

		await page.goto("/test/browser/overlay.html?popup&surprise&portrait&anonymous");
		await expect(page.locator(".overlay-media img")).toBeVisible();
		await expect(page.locator(".overlay-author")).toHaveCount(0);
	});
}

test("outlines stay behind the letters in engines that paint strokes over them", async ({
	page,
}) => {
	await page.goto("/test/browser/overlay.html?popup&surprise");
	const outline = () =>
		page.locator(".overlay-caption").evaluate((node) => {
			const { textShadow, webkitTextStrokeWidth } = getComputedStyle(node);
			return { shadows: textShadow.split("rgb(").length - 1, stroke: webkitTextStrokeWidth };
		});
	expect(await outline()).toEqual({ shadows: 1, stroke: "6px" });
	await page.evaluate(() => {
		// Such an engine skips the @supports block, so remove it.
		for (const sheet of document.styleSheets) {
			for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
				const rule = sheet.cssRules[i];
				if (rule instanceof CSSSupportsRule && rule.conditionText.includes("light-dark"))
					sheet.deleteRule(i);
			}
		}
	});
	expect(await outline()).toEqual({ shadows: 8, stroke: "0px" });
});
