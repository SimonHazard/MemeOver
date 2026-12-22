import { getCurrentWindow } from "@tauri-apps/api/window";

// A cancelable request lets the active form intercept native window closure.
export const settingsCloseRequests = new EventTarget();

/** Work living in this page. While any check holds, closing hides the window instead of destroying it. */
export const pageWork = new Set<() => boolean>();

export async function requestSettingsClose(close: () => Promise<void>) {
	if (settingsCloseRequests.dispatchEvent(new Event("close", { cancelable: true }))) {
		await close();
	}
}

export async function closeSettingsWindow(
	win: Pick<ReturnType<typeof getCurrentWindow>, "hide" | "destroy"> = getCurrentWindow(),
) {
	if ([...pageWork].some((busy) => busy())) await win.hide();
	else await win.destroy();
}
