import { getCurrentWindow } from "@tauri-apps/api/window";
import { useManualUpdate } from "./manual-update";

// A cancelable request lets the active form intercept native window closure.
export const settingsCloseRequests = new EventTarget();

export async function requestSettingsClose(close: () => Promise<void>) {
	if (settingsCloseRequests.dispatchEvent(new Event("close", { cancelable: true }))) {
		await close();
	}
}

export async function closeSettingsWindow(
	win: Pick<ReturnType<typeof getCurrentWindow>, "hide" | "destroy"> = getCurrentWindow(),
) {
	const status = useManualUpdate.getState()?.status;
	if (status === "downloading" || status === "ready-to-install") await win.hide();
	else await win.destroy();
}
