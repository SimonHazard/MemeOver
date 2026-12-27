import { useEffect } from "react";
import {
	ConnectionNotificationToaster,
	dismissConnectionToasts,
	showConnectionToast,
} from "@/components/connection-notification-toast";
import { useAppStore } from "@/shared/store";

const TOASTER_ID = "overlay-connections";

/** For the bot connection: its changes leave the browser source alert on screen. */
export function dismissConnectionNotification() {
	dismissConnectionToasts(TOASTER_ID, true);
}

export function showConnectionNotification(count: number, messageKey?: string) {
	showConnectionToast(
		count,
		useAppStore.getState().settings.connectionNotificationDuration,
		TOASTER_ID,
		messageKey,
	);
}

export function ConnectionNotifications() {
	const enabled = useAppStore((s) => s.settings.connectionNotificationsEnabled);
	const position = useAppStore((s) => s.settings.connectionNotificationPosition);
	const health = useAppStore((s) => s.overlayHealth);
	const guildId = useAppStore((s) => s.settings.guildId);

	// Clear toasts on server changes, when hidden/disabled, and on unmount.
	useEffect(() => {
		const dismissAll = () => dismissConnectionToasts(TOASTER_ID);
		if (!enabled || health === "closed" || !guildId) dismissAll();
		return dismissAll;
	}, [enabled, health, guildId]);

	return <ConnectionNotificationToaster id={TOASTER_ID} position={position} />;
}
