import { getCurrentWindow } from "@tauri-apps/api/window";
import { resetOverlaySections } from "./components/overlay-form/components/overlay-sections-state";

// A cancelable request lets the active form intercept native window closure.
export const settingsCloseRequests = new EventTarget();

export async function requestSettingsClose(hide: () => Promise<void>) {
	if (settingsCloseRequests.dispatchEvent(new Event("close", { cancelable: true }))) {
		await hide();
	}
}

export async function hideSettingsWindow() {
	await getCurrentWindow().hide();
	// Tauri keeps the WebView alive in the tray after the person closes Settings.
	resetOverlaySections();
}
