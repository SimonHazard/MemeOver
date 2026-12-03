import { Button } from "@memeover/ui/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@memeover/ui/components/ui/dialog";
import { X } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";

interface OverlayDialogProps {
	title: string;
	description?: string;
	/** Button element opening the dialog. */
	trigger: ReactElement;
	triggerContent: ReactNode;
	className?: string;
	/** Pass both to close the dialog from a command inside it. */
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	children: ReactNode;
}

/** Commands reached from the overlay toolbar. Closing keeps their local state. */
export function OverlayDialog({
	title,
	description,
	trigger,
	triggerContent,
	className,
	open,
	onOpenChange,
	children,
}: OverlayDialogProps) {
	const { t } = useTranslation();

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogTrigger render={trigger}>{triggerContent}</DialogTrigger>
			<DialogContent keepMounted showCloseButton={false} className={className}>
				<DialogHeader className="pr-8">
					<DialogTitle>{title}</DialogTitle>
					{description && <DialogDescription>{description}</DialogDescription>}
				</DialogHeader>
				{children}
				<DialogClose
					// Names the dialog: "Close" alone is also the command that closes the overlay.
					aria-label={`${t("overlay.close")} · ${title}`}
					render={<Button variant="ghost" size="icon-sm" className="absolute top-4 right-4" />}
				>
					<X aria-hidden="true" />
				</DialogClose>
			</DialogContent>
		</Dialog>
	);
}
