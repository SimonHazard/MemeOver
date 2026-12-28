import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

/** Saves a preference, then refreshes the settings on screen. A failed save shows the usual toast. */
export function useSettingsMutation<Saved, Change = void>(
	save: (change: Change) => Promise<Saved>,
	onSaved?: (saved: Saved, change: Change) => void,
) {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: save,
		onSuccess: (saved, change) => {
			void queryClient.invalidateQueries({ queryKey: ["settings"] });
			onSaved?.(saved, change);
		},
		onError: () => toast.error(t("toast.settingsError")),
	});
}
