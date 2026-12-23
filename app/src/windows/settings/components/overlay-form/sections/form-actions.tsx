import { Button } from "@memeover/ui/components/ui/button";
import { NB_BTN_DISABLED, NB_BTN_SM } from "@memeover/ui/lib/nb-classes";
import { cn } from "@memeover/ui/lib/utils";
import { Save } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useOverlayFormContext } from "../form-hook";

interface FormActionsProps {
	isPending?: boolean;
	/** The form this button submits. The editor passes `onSave` instead to add its draft first. */
	formId?: string;
	onSave?: () => void;
	/** Changes that have not reached the form yet. */
	modified?: boolean;
}

export function FormActions({ isPending, formId, onSave, modified }: FormActionsProps) {
	const form = useOverlayFormContext();
	const { t } = useTranslation();
	const button = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		function shortcut(event: KeyboardEvent) {
			if (event.key.toLowerCase() !== "s" || !(event.ctrlKey || event.metaKey)) return;
			if (event.altKey || event.shiftKey) return;
			// Also keeps the web view from offering to save the page.
			event.preventDefault();
			const dialog = document.querySelector('[role="dialog"][data-open]');
			if (event.repeat || (dialog && !dialog.contains(button.current))) return;
			button.current?.click();
		}
		window.addEventListener("keydown", shortcut);
		return () => window.removeEventListener("keydown", shortcut);
	}, []);

	return (
		<form.Subscribe selector={(s) => [s.isDefaultValue, s.isSubmitting] as const}>
			{([isDefaultValue, isSubmitting]) => (
				<Button
					ref={button}
					type={onSave ? "button" : "submit"}
					size="sm"
					form={formId}
					title="Ctrl+S / ⌘S"
					aria-keyshortcuts="Control+S Meta+S"
					disabled={(isDefaultValue && !modified) || isSubmitting || isPending}
					onClick={onSave}
					className={cn(NB_BTN_SM, NB_BTN_DISABLED, "gap-1.5")}
				>
					<Save className="size-3.5" />
					{isSubmitting || isPending ? t("display.saving") : t("display.save")}
				</Button>
			)}
		</form.Subscribe>
	);
}
