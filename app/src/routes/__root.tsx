import { Toaster, type ToasterProps } from "@memeover/ui/components/ui/sonner";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, Outlet } from "@tanstack/react-router";
import { ThemeProvider, useTheme } from "@/components/theme";
import { TabNav } from "@/windows/settings/components/tab-nav";
import { WhatsNewOnUpdate } from "@/windows/settings/components/whats-new";
import { pageWork } from "@/windows/settings/settings-close";
import appCss from "../App.css?url";
import "./settings-toaster.css";

// ─── Themed toaster — must live inside ThemeProvider ──────────────────────────

function ThemedToaster(props: Omit<ToasterProps, "theme">) {
	const { theme } = useTheme();
	return <Toaster theme={theme} className="settings-toaster" {...props} />;
}

// ─── Query client ─────────────────────────────────────────────────────────────

const queryClient = new QueryClient({
	defaultOptions: {
		queries: { retry: 1, staleTime: 10_000 },
	},
});
// Only this page can report the outcome, for example of a server install or start.
pageWork.add(() => queryClient.isMutating() > 0);

// ─── Root layout ──────────────────────────────────────────────────────────────

function RootLayout() {
	return (
		<ThemeProvider>
			<QueryClientProvider client={queryClient}>
				<ThemedToaster richColors closeButton position="bottom-right" />
				<WhatsNewOnUpdate />
				<main className="flex min-h-screen flex-col bg-background">
					<TabNav />
					<div className="flex-1">
						<Outlet />
					</div>
				</main>
			</QueryClientProvider>
		</ThemeProvider>
	);
}

export const Route = createRootRoute({
	head: () => ({
		meta: [],
		links: [{ rel: "stylesheet", href: appCss }],
	}),
	component: RootLayout,
});
