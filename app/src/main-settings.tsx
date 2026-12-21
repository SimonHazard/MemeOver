import { MotionConfig } from "framer-motion";
import React from "react";
import ReactDOM from "react-dom/client";
import { initSettingsStore } from "./shared/store-init";
import { getTheme } from "./shared/theme";
import { SettingsApp } from "./windows/settings/SettingsApp";
import "./App.css";
import "./windows/settings/settings-theme.css";
import "./windows/settings/settings-pages.css";
import "./i18n";

document.documentElement.classList.toggle("dark", getTheme() === "dark");

// Render the first frame with the live player status, including on reopen.
void initSettingsStore()
	.catch((error) => console.warn("[Settings] Runtime subscription failed", error))
	.then(() => {
		ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
			<React.StrictMode>
				<MotionConfig reducedMotion="user">
					<SettingsApp />
				</MotionConfig>
			</React.StrictMode>,
		);
	});
