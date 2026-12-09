import { cn } from "@memeover/ui/lib/utils";
import { TabsList, TabsTab } from "@ui-sdk/react/tabs";
import type * as React from "react";

/**
 * Folder tabs: each tab is a lip of the panel it opens. The active tab shares the panel's
 * surface and covers the panel's top border, so tab and content read as one object.
 *
 * Give the active tab and its panel the same background, e.g.
 * `data-[selected]:bg-secondary-600` on the tab and `bg-secondary-600` on `NbTabsFrame`.
 */
function NbTabsList({
	className,
	...props
}: Omit<React.ComponentProps<typeof TabsList>, "className"> & { className?: string }) {
	return (
		<TabsList
			data-variant="nb"
			// Overlaps the frame's 2px top border so the active tab can cover it.
			className={cn("relative z-10 -mb-0.5 flex items-end gap-1.5", className)}
			{...props}
		/>
	);
}

function NbTabsTrigger({
	className,
	...props
}: Omit<React.ComponentProps<typeof TabsTab>, "className"> & { className?: string }) {
	return (
		<TabsTab
			data-variant="nb"
			className={cn(
				"inline-flex h-9 cursor-pointer items-center gap-2 rounded-t-lg border-2 border-b-0 px-3.5 font-display text-xs tracking-wide whitespace-nowrap select-none",
				// Inactive tabs stop above the frame's border and stay recessed.
				"mb-0.5 border-foreground/25 bg-muted text-muted-foreground",
				"hover:border-foreground/60 hover:text-foreground",
				"data-[selected]:mb-0 data-[selected]:h-10 data-[selected]:border-foreground data-[selected]:bg-card data-[selected]:text-foreground",
				"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
				"data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
				// Only hover colours ease: the surface swaps with the panel content, which is instant.
				"transition-[color,border-color] duration-150 ease-out [&_svg]:size-4 [&_svg]:shrink-0",
				className,
			)}
			{...props}
		/>
	);
}

/** The bordered surface under the tabs. Square the corner the first tab sits on. */
function NbTabsFrame({
	className,
	firstTabActive = true,
	...props
}: React.ComponentProps<"div"> & { firstTabActive?: boolean }) {
	return (
		<div
			data-slot="nb-tabs-frame"
			className={cn(
				"rounded-lg border-2 border-foreground",
				firstTabActive && "rounded-tl-none",
				className,
			)}
			{...props}
		/>
	);
}

export { NbTabsFrame, NbTabsList, NbTabsTrigger };
