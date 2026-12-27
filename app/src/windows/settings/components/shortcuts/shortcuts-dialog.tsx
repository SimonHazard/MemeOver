import { NbButton } from "@memeover/ui/components/branded/nb-button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@memeover/ui/components/ui/dialog";
import { NB_SHADOW_SM } from "@memeover/ui/lib/nb-classes";
import { Keyboard } from "lucide-react";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ShortcutsList } from "./shortcuts-list";

interface ShortcutsDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

/** Configures global shortcuts from the player Dock. */
export function ShortcutsDialog({ open, onOpenChange }: ShortcutsDialogProps) {
	const { t } = useTranslation();
	const [isRecording, setIsRecording] = useState(false);

	const handleOpenChange = useCallback(
		(nextOpen: boolean, details: { reason?: string; cancel: () => void }) => {
			// Dismiss one layer at a time: Escape cancels active recording before closing the dialog.
			if (!nextOpen && isRecording && details.reason === "escape-key") {
				details.cancel();
				return;
			}
			onOpenChange(nextOpen);
		},
		[isRecording, onOpenChange],
	);

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogContent closeLabel={t("connection.close")} className="sm:max-w-xl">
				<DialogHeader>
					<div className="flex items-center gap-3">
						<div
							className={`flex size-9 shrink-0 items-center justify-center rounded-lg border-2 border-foreground bg-primary ${NB_SHADOW_SM}`}
						>
							<Keyboard className="size-4 text-primary-foreground" aria-hidden="true" />
						</div>
						<div className="min-w-0 space-y-1">
							<DialogTitle>{t("shortcuts.dialogTitle")}</DialogTitle>
							<DialogDescription>{t("shortcuts.dialogDescription")}</DialogDescription>
						</div>
					</div>
				</DialogHeader>

				<div className="overflow-hidden rounded-md border border-border bg-card">
					<ShortcutsList onRecordingStateChange={setIsRecording} />
				</div>

				<DialogFooter>
					<DialogClose render={<NbButton variant="outline" size="sm" />}>
						{t("connection.close")}
					</DialogClose>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
