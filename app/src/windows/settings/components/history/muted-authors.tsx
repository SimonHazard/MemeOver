import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { NbSwitch } from "@memeover/ui/components/branded/nb-switch";
import { Avatar, AvatarFallback, AvatarImage } from "@memeover/ui/components/ui/avatar";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { formatDate, nameInitial } from "@/shared/helpers";
import { removeMutedAuthor } from "@/shared/muted-authors";
import { patchSettings } from "@/shared/settings";
import type { Settings } from "@/shared/types";
import { useSettingsMutation } from "@/windows/settings/hooks/use-settings-mutation";

export function MutedAuthors({ settings }: { settings: Settings }) {
	const { t, i18n } = useTranslation();
	const { mutate: unmute, isPending } = useSettingsMutation(
		(id: string) =>
			patchSettings((s) => ({ ...s, mutedAuthors: removeMutedAuthor(s.mutedAuthors, id) })),
		() => toast.success(t("toast.authorUnmuted")),
	);
	const { mutate: hideAnonymous, isPending: isSaving } = useSettingsMutation(
		(hideAnonymous: boolean) => patchSettings((s) => ({ ...s, hideAnonymous })),
	);

	return (
		<div className="space-y-3">
			<div>
				<h3 className="font-display text-sm tracking-wide">{t("history.mutedAuthorsTitle")}</h3>
				<p className="text-xs font-text text-muted-foreground">{t("history.mutedAuthorsHint")}</p>
			</div>
			{settings.mutedAuthors.length === 0 ? (
				<p className="text-sm font-text text-muted-foreground">{t("history.mutedAuthorsEmpty")}</p>
			) : (
				<ul className="space-y-2">
					{settings.mutedAuthors.map((a) => (
						<li key={a.id} className="flex items-center gap-3">
							<Avatar className="h-8 w-8">
								<AvatarImage src={a.avatarUrl} alt="" />
								<AvatarFallback>{nameInitial(a.username)}</AvatarFallback>
							</Avatar>
							<div className="min-w-0 flex-1">
								<p className="truncate font-display text-sm">{a.username || a.id}</p>
								<p className="text-xs text-muted-foreground">
									{t("history.mutedOn", { date: formatDate(a.mutedAt, i18n.language) })}
								</p>
							</div>
							<NbButton
								variant="outline"
								size="sm"
								disabled={isPending}
								onClick={() => unmute(a.id)}
							>
								{t("history.unmute")}
							</NbButton>
						</li>
					))}
				</ul>
			)}
			<div className="flex items-center justify-between gap-4">
				<div>
					<label htmlFor="hide-anonymous" className="cursor-pointer text-sm font-text">
						{t("history.hideAnonymous")}
					</label>
					<p className="text-xs text-muted-foreground">{t("history.hideAnonymousHint")}</p>
				</div>
				<NbSwitch
					id="hide-anonymous"
					checked={settings.hideAnonymous}
					disabled={isSaving}
					onCheckedChange={(checked) => hideAnonymous(checked)}
					className="shrink-0"
				/>
			</div>
		</div>
	);
}
