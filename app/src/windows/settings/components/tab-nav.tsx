import { Button } from "@memeover/ui/components/ui/button";
import { cn } from "@memeover/ui/lib/utils";
import type { FileRoutesByPath } from "@tanstack/react-router";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { LayoutDashboard, Monitor, Radio, Server, Settings } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAppStore } from "@/shared/store";

// ─── Types ────────────────────────────────────────────────────────────────────

type TabRoute = keyof FileRoutesByPath;

interface TabDef {
	route: TabRoute;
	icon: React.ComponentType<{ className?: string }>;
	labelKey: string;
}

// One pill shared by every tab: `layoutId` makes Framer Motion slide it from the
// previous tab to the new one. MotionConfig reducedMotion="user" turns it into a swap.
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

	return (
		<nav className="memo-tab-nav">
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
							aria-current={isActive ? "page" : undefined}
							className={cn(
								"relative h-9 gap-1.5 rounded-full border-transparent bg-transparent text-[13px] font-text font-semibold cursor-pointer",
								isActive
									? "memo-tab-active hover:bg-transparent dark:hover:bg-transparent"
									: "text-muted-foreground hover:text-foreground hover:bg-accent",
							)}
						>
							{isActive && (
								<motion.span
									layoutId="tab-nav-pill"
									transition={PILL_SPRING}
									className="memo-tab-pill absolute inset-0 rounded-full"
								/>
							)}
							<Icon className="relative h-3.5 w-3.5" aria-hidden="true" />
							<span className="relative">{t(tab.labelKey)}</span>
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
