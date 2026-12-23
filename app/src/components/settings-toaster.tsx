import { Toaster, type ToasterProps } from "@memeover/ui/components/ui/sonner";
import { useTheme } from "@/components/theme";
import "./settings-toaster.css";

/** Must live inside ThemeProvider. A modal dialog covers it: the overlay editor mounts its own. */
export function SettingsToaster(props: Omit<ToasterProps, "theme" | "className">) {
	const { theme } = useTheme();
	return <Toaster theme={theme} className="settings-toaster" richColors closeButton {...props} />;
}
