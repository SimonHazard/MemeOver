import { Button } from "@memeover/ui/components/ui/button";
import { cn } from "@memeover/ui/lib/utils";
import type { FileRoutesByPath } from "@tanstack/react-router";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { isTauri } from "@tauri-apps/api/core";
import { motion, useReducedMotion } from "framer-motion";
import { LayoutDashboard, Monitor, Radio, Server, Settings } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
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

// The same spring follows route changes. A resized tab row is measured and snapped.
const PILL_SPRING = { type: "spring", duration: 0.3, bounce: 0.15 } as const;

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
	const groupRef = useRef<HTMLDivElement>(null);
	const reducedMotion = useReducedMotion();
	const nativeTitlebar = isTauri() && navigator.userAgent.includes("Macintosh");
	const [pill, setPill] = useState<{
		x: number;
		y: number;
		width: number;
		height: number;
		move: boolean;
		revision: number;
	}>();

	useLayoutEffect(() => {
		const group = groupRef.current;
		const nav = group?.parentElement;
		if (!group || !nav) return;
		const root = document.documentElement;
		function measure(move: boolean, force = false) {
			if (nav) root.style.setProperty("--memo-nav-height", `${nav.offsetHeight}px`);
			const active = group?.querySelector<HTMLButtonElement>(
				`button[data-route="${CSS.escape(pathname)}"]`,
			);
			if (!active) return;
			const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = active;
			setPill((current) =>
				!force &&
				current &&
				current.x === x &&
				current.y === y &&
				current.width === width &&
				current.height === height
					? current
					: { x, y, width, height, move, revision: (current?.revision ?? 0) + (move ? 0 : 1) },
			);
		}
		measure(document.hasFocus());
		// Font loading and wrapping can change the active tab without changing its route.
		const observer = new ResizeObserver(() => measure(false));
		observer.observe(nav);
		observer.observe(group);
		for (const tab of group.querySelectorAll("button")) observer.observe(tab);
		const snap = () => measure(false, true);
		window.addEventListener("resize", snap);
		return () => {
			observer.disconnect();
			window.removeEventListener("resize", snap);
		};
	}, [pathname]);

	return (
		<nav className="memo-tab-nav" data-tauri-drag-region={nativeTitlebar ? "deep" : undefined}>
			<div className="memo-tab-group" ref={groupRef}>
				{pill && (
					<motion.span
						key={pill.revision}
						initial={false}
						animate={{ x: pill.x, y: pill.y, width: pill.width, height: pill.height }}
						transition={pill.move && !reducedMotion ? PILL_SPRING : { duration: 0 }}
						className="memo-tab-pill absolute left-0 top-0 rounded-full"
						aria-hidden="true"
					/>
				)}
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
								"relative h-9 gap-1.5 rounded-full border-transparent bg-transparent text-[13px] font-text font-semibold cursor-pointer",
								isActive
									? "memo-tab-active hover:bg-transparent dark:hover:bg-transparent"
									: "text-muted-foreground hover:text-foreground hover:bg-accent",
							)}
						>
							<span className="memo-tab-content">
								<Icon className="h-3.5 w-3.5" aria-hidden="true" />
								{t(tab.labelKey)}
							</span>
							{showUpdateDot && (
								<span className="pointer-events-none absolute -top-1 -right-1 flex size-2.5">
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
		</nav>
	);
}
