import { cn } from "@memeover/ui/lib/utils";
import { TabsPanel, Tabs as TabsRoot } from "@ui-sdk/react/tabs";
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

function TabsContent({
	className,
	...props
}: Omit<ComponentProps<typeof TabsPanel>, "className"> & { className?: string }) {
	return <TabsPanel className={cn("flex-1 outline-none", className)} {...props} />;
}

export { Tabs, TabsContent };
