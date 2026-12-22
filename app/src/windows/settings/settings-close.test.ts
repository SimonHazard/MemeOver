import { expect, test } from "bun:test";
import { downloadManualUpdate, useManualUpdate } from "./manual-update";
import { closeSettingsWindow, requestSettingsClose, settingsCloseRequests } from "./settings-close";

test("native close destroys the window when no form blocks it", async () => {
	let destroyed = false;
	await requestSettingsClose(async () => {
		destroyed = true;
	});
	expect(destroyed).toBe(true);
});

test("unsaved edits intercept closure; removing the guard restores closure", async () => {
	let closures = 0;
	const guard = (event: Event) => event.preventDefault();
	settingsCloseRequests.addEventListener("close", guard);
	try {
		await requestSettingsClose(async () => {
			closures++;
		});
		expect(closures).toBe(0);
	} finally {
		settingsCloseRequests.removeEventListener("close", guard);
	}
	await requestSettingsClose(async () => {
		closures++;
	});
	expect(closures).toBe(1);
});

test("close completion waits for the native destroy operation", async () => {
	let finish!: () => void;
	let completed = false;
	const pending = requestSettingsClose(
		() =>
			new Promise<void>((resolve) => {
				finish = resolve;
			}),
	).then(() => {
		completed = true;
	});
	expect(completed).toBe(false);
	finish();
	await pending;
	expect(completed).toBe(true);
});

const meta = { version: "2", currentVersion: "1", body: null, date: null };

test("manual download survives native close and confirmed form closure until installation", async () => {
	const actions: string[] = [];
	const win = {
		hide: async () => {
			actions.push("hide");
		},
		destroy: async () => {
			actions.push("destroy");
		},
	};
	const close = () => closeSettingsWindow(win);
	let finish!: () => void;
	const pending = downloadManualUpdate(
		{
			download: async (report) => {
				report?.({ event: "Started", data: { contentLength: 10 } });
				report?.({ event: "Progress", data: { chunkLength: 4 } });
				await new Promise<void>((resolve) => {
					finish = resolve;
				});
				report?.({ event: "Finished" });
			},
			install: async () => {
				actions.push("install");
			},
		},
		meta,
	);
	try {
		await requestSettingsClose(close);
		expect(actions).toEqual(["hide"]);
		expect(useManualUpdate.getState()).toMatchObject({ status: "downloading", progress: 40 });
		finish();
		await pending;
		settingsCloseRequests.addEventListener("close", (event) => event.preventDefault(), {
			once: true,
		});
		await requestSettingsClose(close);
		expect(actions).toEqual(["hide"]);
		await close();
		const ready = useManualUpdate.getState();
		if (ready?.status !== "ready-to-install") throw new Error("Missing installer on reopen");
		await ready.update.install();
		expect(actions).toEqual(["hide", "hide", "install"]);
	} finally {
		useManualUpdate.setState(null, true);
	}
	await requestSettingsClose(close);
	expect(actions[actions.length - 1]).toBe("destroy");
});

test("failed downloads allow normal window destruction", async () => {
	try {
		await downloadManualUpdate(
			{
				download: async () => {
					throw new Error("offline");
				},
				install: async () => {},
			},
			meta,
		);
		expect(useManualUpdate.getState()?.status).toBe("error");
		let destroyed = false;
		await closeSettingsWindow({
			hide: async () => {},
			destroy: async () => {
				destroyed = true;
			},
		});
		expect(destroyed).toBe(true);
	} finally {
		useManualUpdate.setState(null, true);
	}
});
