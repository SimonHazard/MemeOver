import { syncTrayLabels } from "./i18n/tray";
import { startHistoryAutoPurge } from "./shared/history";
import { initStreamControls } from "./shared/stream-controls";
import {
	BACKGROUND_UPDATE_INTERVAL_MS,
	checkForUpdatesInBackground,
} from "./windows/settings/hooks/useUpdater";

// Only the persistent desktop player owns these listeners and timers.
export function startDesktopBackground() {
	// The tray menu is created in English before this page loads (also on silent autostart).
	void syncTrayLabels().catch((err) => console.warn("[Tray] Could not translate labels:", err));

	void initStreamControls().catch((err) =>
		console.warn("[Stream] Could not restore controls:", err),
	);
	startHistoryAutoPurge();

	void checkForUpdatesInBackground();
	setInterval(() => void checkForUpdatesInBackground(), BACKGROUND_UPDATE_INTERVAL_MS);
}
