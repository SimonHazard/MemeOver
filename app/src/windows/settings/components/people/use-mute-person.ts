import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { addMutedAuthor, removeMutedAuthor } from "@/shared/muted-authors";
import { patchSettings } from "@/shared/settings";
import type { MutedAuthor } from "@/shared/types";

/** Hides someone on this device only. The bot and the person are not told. */
export function useMutePerson() {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const refresh = () => void queryClient.invalidateQueries({ queryKey: ["settings"] });
	const onError = () => toast.error(t("toast.settingsError"));

	const { mutate: unmute } = useMutation({
		mutationFn: (id: string) =>
			patchSettings((s) => ({ ...s, mutedAuthors: removeMutedAuthor(s.mutedAuthors, id) })),
		onSuccess: refresh,
		onError,
	});
	const { mutate: mute } = useMutation({
		mutationFn: (person: Omit<MutedAuthor, "mutedAt">) =>
			patchSettings((s) => ({
				...s,
				mutedAuthors: addMutedAuthor(s.mutedAuthors, person, Date.now()),
			})),
		onSuccess: (_settings, person) => {
			refresh();
			toast.success(t("toast.authorMuted", { name: person.username }), {
				action: { label: t("toast.undo"), onClick: () => unmute(person.id) },
			});
		},
		onError,
	});
	return { mute, unmute };
}
