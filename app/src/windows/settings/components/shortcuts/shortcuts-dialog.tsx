import { NbButton } from "@memeover/ui/components/branded/nb-button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@memeover/ui/components/ui/dialog";
import { NB_SHADOW_SM } from "@memeover/ui/lib/nb-classes";
import { Keyboard } from "lucide-react";
import { type ReactElement, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ShortcutsList } from "./shortcuts-list";

export interface ShortcutsDialogProps {
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	/** Custom trigger element. Pass `null` to omit the trigger when controlling `open` externally. */
	trigger?: ReactElement | null;
}

/** Reusable dialog for configuring global and in-app shortcuts from the Settings page or player Dock. */
export function ShortcutsDialog({ open, onOpenChange, trigger }: ShortcutsDialogProps) {
	const { t } = useTranslation();
	const [isRecording, setIsRecording] = useState(false);

	const handleOpenChange = useCallback(
		(nextOpen: boolean, details: { reason?: string; cancel: () => void }) => {
			// Dismiss one layer at a time: Escape cancels active recording before closing the dialog.
			if (!nextOpen && isRecording && details.reason === "escape-key") {
				details.cancel();
				return;
			}
			onOpenChange?.(nextOpen);
		},
		[isRecording, onOpenChange],
	);

	const defaultTrigger = (
		<NbButton variant="outline" size="sm" aria-label={t("shortcuts.openDialog")}>
			<Keyboard className="size-3.5" aria-hidden="true" />
			{t("shortcuts.open")}
		</NbButton>
	);

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			{trigger !== null && <DialogTrigger render={trigger ?? defaultTrigger} />}

			<DialogContent className="sm:max-w-xl">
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
