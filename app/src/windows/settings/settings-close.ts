import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect } from "react";

// A cancelable request lets the active form intercept native window closure.
export const settingsCloseRequests = new EventTarget();

/** Work living in this page. While any check holds, closing hides the window instead of destroying it. */
export const pageWork = new Set<() => boolean>();

/** Keeps what the person has started in a component when they close the window. */
export function usePageWork(busy: boolean) {
	useEffect(() => {
		if (!busy) return;
		const check = () => true;
		pageWork.add(check);
		return () => {
			pageWork.delete(check);
		};
	}, [busy]);
}

export async function requestSettingsClose(close: () => Promise<void>) {
	// Let nested editors transfer drafts before the form checks for unsaved changes.
	settingsCloseRequests.dispatchEvent(new Event("before-close"));
	if (settingsCloseRequests.dispatchEvent(new Event("close", { cancelable: true }))) {
		await close();
	}
}

export async function closeSettingsWindow(
	win: Pick<ReturnType<typeof getCurrentWindow>, "hide" | "destroy"> = getCurrentWindow(),
) {
	settingsCloseRequests.dispatchEvent(new Event("closing"));
	if ([...pageWork].some((busy) => busy())) await win.hide();
	else await win.destroy();
}
