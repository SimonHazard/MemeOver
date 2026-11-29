import { NbSwitch } from "@memeover/ui/components/branded/nb-switch";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

// Autostart is an immediate system action (registry entry or LaunchAgent), not a value saved with
// other settings, so it reads and writes the plugin directly instead of going through a form.
export function AutostartSwitch({ id }: { id: string }) {
	const { t } = useTranslation();
	const [enabled, setEnabled] = useState(false);
	useEffect(() => {
		void isEnabled().then(setEnabled);
	}, []);

	async function change(checked: boolean) {
		try {
			await (checked ? enable() : disable());
			setEnabled(checked);
		} catch {
			toast.error(t("toast.autostartError"));
		}
	}

	return (
		<NbSwitch
			id={id}
			checked={enabled}
			onCheckedChange={(checked) => void change(checked)}
			className="shrink-0"
		/>
	);
}
