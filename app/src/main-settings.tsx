import { MotionConfig } from "framer-motion";
import React from "react";
import ReactDOM from "react-dom/client";
import { startHistoryAutoPurge } from "./shared/history";
import { initSettingsStore } from "./shared/store-init";
import { initStreamControls } from "./shared/stream-controls";
import { getTheme } from "./shared/theme";
import {
	BACKGROUND_UPDATE_INTERVAL_MS,
	checkForUpdatesInBackground,
} from "./windows/settings/hooks/useUpdater";
import { SettingsApp } from "./windows/settings/SettingsApp";
import "./App.css";
import "./windows/settings/settings-theme.css";
import "./windows/settings/settings-pages.css";
import "./windows/settings/settings-placeholders.css";
import "./i18n";
import { syncTrayLabels } from "./i18n/tray";

document.documentElement.classList.toggle("dark", getTheme() === "dark");

// The tray menu is created in English before this page loads (also on silent autostart).
void syncTrayLabels().catch((err) => console.warn("[Tray] Could not translate labels:", err));

void initSettingsStore();
void initStreamControls().catch((err) => console.warn("[Stream] Could not restore controls:", err));
startHistoryAutoPurge();

void checkForUpdatesInBackground();
setInterval(() => void checkForUpdatesInBackground(), BACKGROUND_UPDATE_INTERVAL_MS);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
	<React.StrictMode>
		<MotionConfig reducedMotion="user">
			<SettingsApp />
		</MotionConfig>
	</React.StrictMode>,
);
