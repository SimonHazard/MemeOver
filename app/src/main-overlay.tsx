import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";

import React from "react";
import ReactDOM from "react-dom/client";
import { startDesktopBackground } from "./desktop-background";
import { initOverlayStore } from "./shared/store-init";
import { OverlayApp } from "./windows/overlay/OverlayApp";
import "./App.css";

// Click-through in production only.
// In dev, the overlay is a normal 800×600 window — click-through
// would make it impossible to inspect / debug. Always-on-top and the native window level
// are owned by Rust (window builder + overlay watcher).
if (import.meta.env.PROD) {
	void invoke("set_overlay_click_through", { ignore: true });
}

// Load settings + subscribe to events, then show the window.
// (visible: false at startup → window invisible during loading)
void initOverlayStore().then(() => {
	void getCurrentWebviewWindow().show();
	startDesktopBackground();
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
	<React.StrictMode>
		<OverlayApp />
	</React.StrictMode>,
);
