import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { MotionConfig } from "framer-motion";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import i18n from "../../src/i18n";
import { useAppStore } from "../../src/shared/store";
import { DEFAULT_SETTINGS } from "../../src/shared/types";
import { OverlayApp } from "../../src/windows/overlay/OverlayApp";
import "../../src/App.css";

if (import.meta.env.DEV) {
	const { default: OverlayTestControls } = await import("../../src/dev/overlay-test-controls");
	const language = new URLSearchParams(location.search).get("lang") === "fr" ? "fr" : "en";
	localStorage.setItem("lang", language);
	await i18n.changeLanguage(language);
	mockWindows("overlay");
	mockIPC(
		(command) => {
			if (command.startsWith("plugin:store|"))
				throw new Error("Simulation touched persistent storage");
			if (command.startsWith("server_creator_"))
				throw new Error("Simulation called the server creator");
			return null;
		},
		{ shouldMockEvents: true },
	);
	useAppStore.setState({ settings: { ...DEFAULT_SETTINGS, duration: 1 }, overlayHealth: "alive" });
	const root = document.getElementById("root");
	if (root)
		createRoot(root).render(
			<StrictMode>
				<MotionConfig reducedMotion="user">
					<div className="relative z-10 max-w-xl p-5">
						<OverlayTestControls />
						<div>
							<button
								type="button"
								onClick={() =>
									useAppStore.getState().updateSettings({ mediaSize: 70, mediaOpacity: 35 })
								}
							>
								Apply display settings
							</button>
							<button
								type="button"
								onClick={() =>
									useAppStore.getState().updateSettings({ connectionNotificationsEnabled: false })
								}
							>
								Disable notifications
							</button>
						</div>
					</div>
					<OverlayApp />
				</MotionConfig>
			</StrictMode>,
		);
}
