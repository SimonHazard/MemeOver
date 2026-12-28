import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { addMutedAuthor, removeMutedAuthor } from "@/shared/muted-authors";
import { patchSettings } from "@/shared/settings";
import type { MutedAuthor } from "@/shared/types";
import { useSettingsMutation } from "@/windows/settings/hooks/use-settings-mutation";

/** Hides someone on this device only. The bot and the person are not told. */
export function useMutePerson() {
	const { t } = useTranslation();
	const { mutate: unmute } = useSettingsMutation((id: string) =>
		patchSettings((s) => ({ ...s, mutedAuthors: removeMutedAuthor(s.mutedAuthors, id) })),
	);
	const { mutate: mute } = useSettingsMutation(
		(person: Omit<MutedAuthor, "mutedAt">) =>
			patchSettings((s) => ({
				...s,
				mutedAuthors: addMutedAuthor(s.mutedAuthors, person, Date.now()),
			})),
		(_settings, person) =>
			toast.success(t("toast.authorMuted", { name: person.username }), {
				action: { label: t("toast.undo"), onClick: () => unmute(person.id) },
			}),
	);
	return { mute, unmute };
}
