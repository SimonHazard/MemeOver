import { emit } from "@tauri-apps/api/event";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useAppStore } from "@/shared/store";
import type { FilesRecovered } from "@/shared/types";

/** Says once per launch which damaged files were replaced. Each notice stays until it is closed. */
export function FilesRecoveredNotice() {
	const { t } = useTranslation();
	const recovered = useAppStore((state) => state.filesRecovered);

	useEffect(() => {
		for (const file of Object.keys(recovered) as (keyof FilesRecovered)[]) {
			const outcome = recovered[file];
			if (!outcome) continue;
			toast.warning(t(`filesRecovered.${file}.${outcome}Title`), {
				id: `recovered-${file}`,
				description: t(
					outcome === "backup"
						? "filesRecovered.backupDescription"
						: `filesRecovered.${file}.defaultsDescription`,
				),
				duration: Number.POSITIVE_INFINITY,
				// Closing settings destroys this page. The native snapshot remembers it for this launch.
				onDismiss: () => {
					const { [file]: _, ...others } = useAppStore.getState().filesRecovered;
					void emit("files-recovered", others);
				},
			});
		}
	}, [recovered, t]);

	return null;
}
