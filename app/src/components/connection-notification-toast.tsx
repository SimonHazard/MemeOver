import { Toaster } from "@memeover/ui/components/ui/sonner";
import { cn } from "@memeover/ui/lib/utils";
import { Users } from "lucide-react";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useResolvedTheme } from "@/shared/theme";
import type { ConnectionNotificationPosition } from "@/shared/types";

function ConnectionMessage({ count, messageKey }: { count: number; messageKey: string }) {
	const { t } = useTranslation();
	return t(messageKey, { count });
}

/** The only notice that does not come from the bot connection. */
export const SOURCE_ALERT = "overlay.browserSourceStartFailed";

export function dismissConnectionToasts(toasterId: string, keepSourceAlert = false) {
	for (const notification of toast.getToasts()) {
		if (keepSourceAlert && notification.id === SOURCE_ALERT) continue;
		if ("toasterId" in notification && notification.toasterId === toasterId)
			toast.dismiss(notification.id);
	}
}

export function showConnectionToast(
	count: number,
	durationSeconds: number,
	toasterId: string,
	messageKey = "overlay.userConnected",
) {
	toast(<ConnectionMessage count={count} messageKey={messageKey} />, {
		...(messageKey === SOURCE_ALERT && { id: SOURCE_ALERT }),
		toasterId,
		icon: <Users className="size-4 shrink-0" aria-hidden="true" />,
		duration: durationSeconds * 1000,
	});
}

export function ConnectionNotificationToaster({
	id,
	position,
	className,
}: {
	id: string;
	position: ConnectionNotificationPosition;
	className?: string;
}) {
	const theme = useResolvedTheme();
	const { t } = useTranslation();

	return (
		<Toaster
			id={id}
			theme={theme}
			position={position}
			className={cn(
				"overlay-connection-toaster pointer-events-none",
				theme === "dark" && "dark",
				className,
			)}
			style={{ "--width": "300px", opacity: 0.8 } as CSSProperties}
			containerAriaLabel={t("display.group_notifications")}
			hotkey={[]}
			expand
			visibleToasts={3}
			offset={24}
			mobileOffset={24}
		/>
	);
}
