import { Toaster, type ToasterProps } from "@memeover/ui/components/ui/sonner";
import { EASE_OUT } from "@memeover/ui/lib/motion";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, Outlet, useLocation } from "@tanstack/react-router";
import { useLayoutEffect, useRef } from "react";
import { ThemeProvider, useTheme } from "@/components/theme";
import { TabNav } from "@/windows/settings/components/tab-nav";
import { WhatsNewOnUpdate } from "@/windows/settings/components/whats-new";
import { pageWork } from "@/windows/settings/settings-close";
import appCss from "../App.css?url";
import "./settings-toaster.css";

const ROUTE_ORDER = ["/", "/overlay", "/stream", "/server", "/settings"] as const;
const ROUTE_EASE = `cubic-bezier(${EASE_OUT.join(",")})`;

function routeIndex(pathname: string): number {
	return ROUTE_ORDER.indexOf(pathname as (typeof ROUTE_ORDER)[number]);
}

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

function RouteTransition() {
	const { pathname } = useLocation();
	const stageRef = useRef<HTMLDivElement>(null);
	const prevPath = useRef(pathname);
	const activeAnim = useRef<Animation | null>(null);

	useLayoutEffect(() => {
		const previous = prevPath.current;
		prevPath.current = pathname;
		if (previous === pathname) return;

		const prevIdx = routeIndex(previous);
		const nextIdx = routeIndex(pathname);
		if (prevIdx === -1 || nextIdx === -1 || prevIdx === nextIdx) return;

		const stage = stageRef.current;
		if (!stage) return;

		activeAnim.current?.cancel();
		const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (reduce) return;

		const dir = nextIdx > prevIdx ? 1 : -1;
		// Even a zero translate makes the stage the containing block for the fixed preview.
		// Match the floating dock breakpoint in settings-pages.css.
		const fixedPreview =
			pathname === "/overlay" &&
			window.matchMedia("(36rem <= width < 48rem) and (min-height: 28rem)").matches;
		const frames: PropertyIndexedKeyframes = { opacity: [0.88, 1] };
		if (!fixedPreview) frames.translate = [`${dir * 6}px 0`, "0px 0"];
		activeAnim.current = stage.animate(frames, { duration: 150, easing: ROUTE_EASE });
		return () => {
			activeAnim.current?.cancel();
			activeAnim.current = null;
		};
	}, [pathname]);

	return (
		<div ref={stageRef} className="flex-1">
			<Outlet />
		</div>
	);
}

function RootLayout() {
	return (
		<ThemeProvider>
			<QueryClientProvider client={queryClient}>
				<ThemedToaster richColors closeButton position="bottom-right" />
				<WhatsNewOnUpdate />
				<main className="flex min-h-screen flex-col bg-background">
					<TabNav />
					<RouteTransition />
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
