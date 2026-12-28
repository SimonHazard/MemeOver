import type { Page } from "@playwright/test";

// What every spec does on the settings fixture, whose native side is app/test/browser/settings.ts.

/** Emits a native event on the page, as Rust or another window would. */
export function emit(page: Page, event: string, payload?: unknown) {
	return page.evaluate(
		([name, data]) =>
			(
				window as unknown as { testEmit: (event: unknown, payload: unknown) => Promise<void> }
			).testEmit(name, data),
		[event, payload],
	);
}

/** The settings as last written to the simulated store. */
export function savedSettings(page: Page) {
	return page.evaluate(
		() => JSON.parse(localStorage.getItem("test-store:settings.json") ?? "{}").settings,
	);
}

/** Changes the stored settings behind the page's back: it reads them on its next load. */
export function patchSettings(page: Page, patch: object) {
	return page.evaluate((patch) => {
		const key = "test-store:settings.json";
		const store = JSON.parse(localStorage.getItem(key) ?? "{}");
		Object.assign(store.settings, patch);
		localStorage.setItem(key, JSON.stringify(store));
	}, patch);
}
