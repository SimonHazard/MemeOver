import { type ReactNode, useLayoutEffect, useRef } from "react";
import { PauseIndicator } from "@/windows/overlay/components/pause-indicator";
import { OverlayControls, QueueBadge, SkipButton } from "./overlay-controls";
import { OverlaySamples } from "./overlay-samples";

const HEIGHT_VAR = "--memo-overlay-bar-height";

/** Live overlay status and commands on one side, profiles and save on the other. */
export function OverlayToolbar({
	children,
	desktopEnabled,
}: {
	children: ReactNode;
	desktopEnabled: boolean;
}) {
	const bar = useRef<HTMLDivElement>(null);
	const actions = useRef<HTMLDivElement>(null);

	// The pinned part depends on the window size (see settings-pages.css). The preview, the dock
	// and focus scrolling all have to stay clear of it.
	useLayoutEffect(() => {
		const root = document.documentElement;
		function measure() {
			const pinned = [bar.current, actions.current].find(
				(element) => element && getComputedStyle(element).position === "sticky",
			);
			root.style.setProperty(HEIGHT_VAR, `${pinned?.offsetHeight ?? 0}px`);
		}
		measure();
		const observer = new ResizeObserver(measure);
		if (bar.current) observer.observe(bar.current);
		if (actions.current) observer.observe(actions.current);
		window.addEventListener("resize", measure);
		return () => {
			observer.disconnect();
			window.removeEventListener("resize", measure);
			root.style.removeProperty(HEIGHT_VAR);
		};
	}, []);

	return (
		<div ref={bar} className="memo-overlay-bar">
			<div className="memo-overlay-bar-group">
				<OverlayControls />
				<div className="memo-overlay-bar-playback">
					<SkipButton />
					<QueueBadge />
				</div>
				<OverlaySamples desktopEnabled={desktopEnabled} />
			</div>
			<div ref={actions} className="memo-overlay-bar-group memo-overlay-bar-actions">
				{children}
			</div>
			<div className="memo-overlay-bar-pause">
				<PauseIndicator inline />
			</div>
		</div>
	);
}
