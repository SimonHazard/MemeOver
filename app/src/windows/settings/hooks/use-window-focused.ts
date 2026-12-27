import { useSyncExternalStore } from "react";

// Not document.hasFocus(): on macOS it is false in a window in use whose webview has no focus yet.
// Without a blur event, the window counts as in use.
let focused = true;

// Never removed. An event missed while no component listens would freeze a window in use.
globalThis.window?.addEventListener("focus", () => {
	focused = true;
});
globalThis.window?.addEventListener("blur", () => {
	focused = false;
});

function subscribe(notify: () => void) {
	window.addEventListener("focus", notify);
	window.addEventListener("blur", notify);
	return () => {
		window.removeEventListener("focus", notify);
		window.removeEventListener("blur", notify);
	};
}

/** Whether the person is using this window. It can stay on screen beside a game for hours. */
export function useWindowFocused() {
	return useSyncExternalStore(
		subscribe,
		() => focused,
		() => true,
	);
}
