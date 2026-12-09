import { cn } from "@memeover/ui/lib/utils";
import {
	ScrollAreaContent,
	ScrollAreaCorner,
	ScrollArea as ScrollAreaPrimitive,
	ScrollAreaScrollbar,
	ScrollAreaThumb,
	ScrollAreaViewport,
} from "@ui-sdk/react/scroll-area";
import type { ComponentProps, ReactNode } from "react";

function ScrollArea({
	className,
	children,
	...props
}: Omit<ComponentProps<typeof ScrollAreaPrimitive>, "className" | "children"> & {
	className?: string;
	children?: ReactNode;
}) {
	return (
		<ScrollAreaPrimitive
			type="auto"
			className={cn("relative overflow-hidden", className)}
			{...props}
		>
			<ScrollAreaViewport className="focus-visible:ring-ring h-full w-full rounded-[inherit] transition-[color,box-shadow] focus-visible:outline-1 focus-visible:ring-[3px]">
				<ScrollAreaContent>{children}</ScrollAreaContent>
			</ScrollAreaViewport>
			<ScrollBar />
			<ScrollAreaCorner />
		</ScrollAreaPrimitive>
	);
}

function ScrollBar({
	className,
	orientation = "vertical",
	...props
}: Omit<ComponentProps<typeof ScrollAreaScrollbar>, "className"> & { className?: string }) {
	return (
		<ScrollAreaScrollbar
			orientation={orientation}
			className={cn(
				"invisible flex touch-none p-px transition-colors select-none data-[visible]:visible",
				orientation === "vertical" && "h-full w-2.5 border-l border-l-transparent",
				orientation === "horizontal" && "h-2.5 flex-col border-t border-t-transparent",
				className,
			)}
			{...props}
		>
			<ScrollAreaThumb className="bg-border relative flex-1 rounded-full" />
		</ScrollAreaScrollbar>
	);
}

export { ScrollArea, ScrollBar };
