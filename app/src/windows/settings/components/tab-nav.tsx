import { Button } from "@memeover/ui/components/ui/button";
import { cn } from "@memeover/ui/lib/utils";
import type { FileRoutesByPath } from "@tanstack/react-router";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { isTauri } from "@tauri-apps/api/core";
import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { LayoutDashboard, Monitor, Radio, Server, Settings } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useAppStore } from "@/shared/store";
import "./tab-nav-chrome.css";

// ─── Types ────────────────────────────────────────────────────────────────────

type TabRoute = keyof FileRoutesByPath;

interface TabDef {
	route: TabRoute;
	icon: React.ComponentType<{ className?: string }>;
	labelKey: string;
}

// One shared layoutId spring glides between tabs and stays interruptible on rapid switches.
const PILL_SPRING = { type: "spring", duration: 0.34, bounce: 0.14 } as const;

// ─── Tab definitions ──────────────────────────────────────────────────────────

const TABS: TabDef[] = [
	{ route: "/", icon: LayoutDashboard, labelKey: "tabs.dashboard" },
	{ route: "/overlay", icon: Monitor, labelKey: "tabs.overlay" },
	{ route: "/stream", icon: Radio, labelKey: "tabs.stream" },
	{ route: "/server", icon: Server, labelKey: "tabs.server" },
	{ route: "/settings", icon: Settings, labelKey: "tabs.settings" },
];

// ─── Component ────────────────────────────────────────────────────────────────

export function TabNav() {
	const { pathname } = useLocation();
	const navigate = useNavigate();
	const { t } = useTranslation();
	const updateAvailable = useAppStore((s) => s.updateAvailable);
	const navRef = useRef<HTMLElement>(null);
	const reducedMotion = useReducedMotion() === true;
	const nativeTitlebar = isTauri() && navigator.userAgent.includes("Macintosh");

	useLayoutEffect(() => {
		const nav = navRef.current;
		if (!nav) return;
		const root = document.documentElement;
		const measure = () => root.style.setProperty("--memo-nav-height", `${nav.offsetHeight}px`);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(nav);
		return () => observer.disconnect();
	}, []);

	return (
		<nav
			ref={navRef}
			className="memo-tab-nav"
			data-tauri-drag-region={nativeTitlebar ? "deep" : undefined}
		>
			<LayoutGroup id="memo-tab-nav">
				<div className="memo-tab-group">
					{TABS.map((tab) => {
						const isActive = pathname === tab.route;
						const Icon = tab.icon;
						const showUpdateDot = tab.route === "/settings" && updateAvailable;
						return (
							<Button
								key={tab.route}
								variant="ghost"
								size="sm"
								onClick={() => navigate({ to: tab.route })}
								data-route={tab.route}
								aria-current={isActive ? "page" : undefined}
								className={cn(
									"relative h-9 gap-1.5 rounded-full border-transparent bg-transparent text-[13px] font-text font-semibold cursor-pointer active:scale-100",
									isActive
										? "memo-tab-active hover:bg-transparent dark:hover:bg-transparent"
										: "text-muted-foreground hover:text-foreground hover:bg-accent/80",
								)}
							>
								{isActive && (
									<motion.span
										layoutId="tab-nav-pill"
										transition={reducedMotion ? { duration: 0 } : PILL_SPRING}
										className="memo-tab-pill absolute inset-0 rounded-full"
										style={{ borderRadius: 9999 }}
										aria-hidden="true"
									/>
								)}
								<span className="memo-tab-content relative z-10 transition-transform duration-150 ease-out">
									<Icon className="h-3.5 w-3.5" aria-hidden="true" />
									{t(tab.labelKey)}
								</span>
								{showUpdateDot && (
									<span className="pointer-events-none absolute -top-1 -right-1 z-20 flex size-2.5">
										<span
											className="absolute inline-flex h-full w-full rounded-full bg-secondary-500 opacity-75 motion-safe:animate-ping"
											style={{ animationIterationCount: 2 }}
										/>
										<span className="relative inline-flex size-2.5 rounded-full bg-secondary-500 border border-foreground" />
									</span>
								)}
							</Button>
						);
					})}
				</div>
			</LayoutGroup>
		</nav>
	);
}
