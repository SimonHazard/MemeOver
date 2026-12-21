import { getCurrentWindow } from "@tauri-apps/api/window";

// A cancelable request lets the active form intercept native window closure.
export const settingsCloseRequests = new EventTarget();

export async function requestSettingsClose(destroy: () => Promise<void>) {
	if (settingsCloseRequests.dispatchEvent(new Event("close", { cancelable: true }))) {
		await destroy();
	}
}

export async function destroySettingsWindow() {
	await getCurrentWindow().destroy();
}
