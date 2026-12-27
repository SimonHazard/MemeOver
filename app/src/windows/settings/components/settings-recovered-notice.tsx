import { emit } from "@tauri-apps/api/event";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useAppStore } from "@/shared/store";

/** Says once per launch that a damaged settings file was replaced. Stays until it is closed. */
export function SettingsRecoveredNotice() {
	const { t } = useTranslation();
	const recovered = useAppStore((state) => state.settingsRecovered);

	useEffect(() => {
		if (!recovered) return;
		toast.warning(t(`settingsRecovered.${recovered}Title`), {
			id: "settings-recovered",
			description: t(`settingsRecovered.${recovered}Description`),
			duration: Number.POSITIVE_INFINITY,
			// Closing settings destroys this page. The native snapshot remembers it for this launch.
			onDismiss: () => void emit("settings-recovered", null),
		});
	}, [recovered, t]);

	return null;
}
