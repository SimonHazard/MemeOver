import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/windows/settings/pages/settings";

export const Route = createFileRoute("/settings")({
	component: SettingsPage,
});
