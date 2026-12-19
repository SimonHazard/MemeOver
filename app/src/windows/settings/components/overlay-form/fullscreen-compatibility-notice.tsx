import { Alert, AlertDescription, AlertTitle } from "@memeover/ui/components/ui/alert";
import { Button } from "@memeover/ui/components/ui/button";
import { DURATION, EASE_OUT } from "@memeover/ui/lib/motion";
import { Gamepad2, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Collapsible } from "@/components/motion/collapsible";

const STORAGE_KEY = "memeover_fullscreen_notice_dismissed";

export function FullscreenCompatibilityNotice() {
	const { t } = useTranslation();

	const [dismissed, setDismissed] = useState(() => localStorage.getItem(STORAGE_KEY) === "true");

	function dismiss() {
		localStorage.setItem(STORAGE_KEY, "true");
		setDismissed(true);
	}

	return (
		<Collapsible
			open={!dismissed}
			keepMounted
			sizeTransition={{ duration: DURATION.modal, ease: EASE_OUT }}
		>
			<div className="memo-overlay-notice pb-5">
				<Alert className="relative border-border bg-card pr-10">
					<Gamepad2 />

					<AlertTitle className="font-display tracking-wide">
						{t("notice.fullscreen_title")}
					</AlertTitle>

					<AlertDescription className="block leading-relaxed">
						{t("notice.fullscreen_body")}{" "}
						<span className="text-foreground font-medium">{t("notice.fullscreen_fix")}</span>
					</AlertDescription>

					<Button
						type="button"
						variant="ghost"
						size="icon-xs"
						onClick={dismiss}
						aria-label={t("notice.fullscreen_dismiss")}
						className="absolute top-2 right-2 hover:bg-amber-100 dark:hover:bg-amber-900/40"
					>
						<X />
					</Button>
				</Alert>
			</div>
		</Collapsible>
	);
}
