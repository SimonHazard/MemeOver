import { useQuery } from "@tanstack/react-query";
import { sameMonitorPosition } from "@/shared/helpers";
import { useAvailableMonitors } from "@/shared/hooks/useAvailableMonitors";
import { loadSettings } from "@/shared/settings";

/**
 * Logical size of the screen that shows the overlay, whichever one holds the settings window.
 * The overlay goes back to the primary screen when the saved one is missing.
 * Returns `null` until the screens are known.
 */
export function useMonitor(): { width: number; height: number } | null {
	const monitors = useAvailableMonitors();
	const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: loadSettings });
	const saved = settings?.overlayMonitor;
	const monitor =
		(saved && monitors.find((m) => sameMonitorPosition(m.position, saved))) ??
		monitors.find((m) => m.isPrimary);
	return monitor?.logicalSize ?? null;
}
