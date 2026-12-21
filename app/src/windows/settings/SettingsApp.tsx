import { TooltipProvider } from "@memeover/ui/components/ui/tooltip";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { isTauri } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect } from "react";
import { useLanguageSync } from "@/i18n/use-language-sync";
import { routeTree } from "@/routeTree.gen";
import { initSettingsShortcutsBridge, useInAppOverlayShortcuts } from "@/shared/shortcuts";
import { useAppStore } from "@/shared/store";
import { closeSettingsWindow, requestSettingsClose } from "./settings-close";

// ─── Router ───────────────────────────────────────────────────────────────────

// createMemoryHistory — Tauri has no URL bar, navigation is in-memory
const memoryHistory = createMemoryHistory({ initialEntries: ["/"] });
const router = createRouter({ routeTree, history: memoryHistory });

// ─── Type registration (required for route type-safety) ────────────────────────────

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}

// ─── Root ─────────────────────────────────────────────────────────────────────

export function SettingsApp() {
	useLanguageSync();
	const shortcuts = useAppStore((s) => s.settings.shortcuts);
	useInAppOverlayShortcuts(shortcuts);
	useEffect(() => {
		const stopShortcutsBridge = initSettingsShortcutsBridge();
		if (!isTauri()) return stopShortcutsBridge;
		const win = getCurrentWindow();
		const unlisten = win.listen<number>("settings-close-requested", ({ payload }) => {
			// Without this acknowledgement Rust destroys the window itself after a short delay.
			void emit("settings-close-ack", payload);
			void requestSettingsClose(closeSettingsWindow);
		});
		return () => {
			stopShortcutsBridge();
			void unlisten.then((stop) => stop());
		};
	}, []);
	return (
		<TooltipProvider>
			<RouterProvider router={router} />
		</TooltipProvider>
	);
}
