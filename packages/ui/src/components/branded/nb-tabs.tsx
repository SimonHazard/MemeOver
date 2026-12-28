import { cn } from "@memeover/ui/lib/utils";
import { TabsList, TabsTab } from "@ui-sdk/react/tabs";
import type * as React from "react";

/** Pill tabs. Their surfaces come from `.memo-connection-methods` in settings-theme.css. */
function NbTabsList({
	className,
	...props
}: Omit<React.ComponentProps<typeof TabsList>, "className"> & { className?: string }) {
	return (
		<TabsList
			data-variant="nb"
			className={cn("relative z-10 flex gap-1.5", className)}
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
				"inline-flex cursor-pointer items-center gap-2 tracking-wide select-none",
				"text-muted-foreground hover:text-foreground",
				"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
				"data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
				// Only hover colours ease: the panel content swaps instantly.
				"transition-[color,border-color] duration-150 ease-out [&_svg]:size-4 [&_svg]:shrink-0",
				className,
			)}
			{...props}
		/>
	);
}

/** The bordered surface under the tabs. */
function NbTabsFrame({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="nb-tabs-frame"
			className={cn("rounded-lg border-2 border-foreground", className)}
			{...props}
		/>
	);
}

export { NbTabsFrame, NbTabsList, NbTabsTrigger };
