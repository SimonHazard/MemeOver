import { cn } from "@memeover/ui/lib/utils";
import {
	TabsPanel,
	TabsList as TabsPrimitiveList,
	Tabs as TabsRoot,
	TabsTab,
} from "@ui-sdk/react/tabs";
import type { ComponentProps } from "react";

function Tabs<Value extends string>({
	className,
	orientation = "horizontal",
	...props
}: Omit<ComponentProps<typeof TabsRoot<Value>>, "className"> & { className?: string }) {
	return (
		<TabsRoot
			activation="manual"
			loop
			orientation={orientation}
			className={cn("group/tabs flex gap-2 data-[orientation=horizontal]:flex-col", className)}
			{...props}
		/>
	);
}

function TabsList({
	className,
	variant = "default",
	...props
}: Omit<ComponentProps<typeof TabsPrimitiveList>, "className"> & {
	className?: string;
	variant?: "default" | "line";
}) {
	return (
		<TabsPrimitiveList
			data-variant={variant}
			className={cn(
				"rounded-lg p-[3px] group-data-[orientation=horizontal]/tabs:h-9 data-[variant=line]:rounded-none group/tabs-list text-muted-foreground inline-flex w-fit items-center justify-center group-data-[orientation=vertical]/tabs:h-fit group-data-[orientation=vertical]/tabs:flex-col",
				variant === "line" ? "gap-1 bg-transparent" : "bg-muted",
				className,
			)}
			{...props}
		/>
	);
}

function TabsTrigger({
	className,
	...props
}: Omit<ComponentProps<typeof TabsTab>, "className"> & { className?: string }) {
	return (
		<TabsTab
			className={cn(
				"focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:outline-ring text-foreground/60 hover:text-foreground dark:text-muted-foreground dark:hover:text-foreground relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow] group-data-[orientation=vertical]/tabs:w-full group-data-[orientation=vertical]/tabs:justify-start focus-visible:ring-[3px] focus-visible:outline-1 data-[disabled]:pointer-events-none data-[disabled]:opacity-50 group-data-[variant=default]/tabs-list:data-[selected]:shadow-sm group-data-[variant=line]/tabs-list:data-[selected]:shadow-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
				"group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-[selected]:bg-transparent dark:group-data-[variant=line]/tabs-list:data-[selected]:border-transparent dark:group-data-[variant=line]/tabs-list:data-[selected]:bg-transparent",
				"data-[selected]:bg-background dark:data-[selected]:text-foreground dark:data-[selected]:border-input dark:data-[selected]:bg-input/30 data-[selected]:text-foreground",
				"after:bg-foreground after:absolute after:opacity-0 after:transition-opacity group-data-[orientation=horizontal]/tabs:after:inset-x-0 group-data-[orientation=horizontal]/tabs:after:bottom-[-5px] group-data-[orientation=horizontal]/tabs:after:h-0.5 group-data-[orientation=vertical]/tabs:after:inset-y-0 group-data-[orientation=vertical]/tabs:after:-right-1 group-data-[orientation=vertical]/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:data-[selected]:after:opacity-100",
				className,
			)}
			{...props}
		/>
	);
}

function TabsContent({
	className,
	...props
}: Omit<ComponentProps<typeof TabsPanel>, "className"> & { className?: string }) {
	return <TabsPanel className={cn("flex-1 outline-none", className)} {...props} />;
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
