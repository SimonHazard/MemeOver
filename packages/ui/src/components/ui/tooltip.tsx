"use client";

import { cn } from "@memeover/ui/lib/utils";
import {
	TooltipArrow,
	TooltipContent as TooltipPrimitiveContent,
	Tooltip as TooltipRoot,
	TooltipShortcut,
	TooltipTrigger,
} from "@ui-sdk/react/tooltip";
import { type ComponentProps, createContext, type ReactNode, useContext } from "react";

const TooltipDelay = createContext(325);

function TooltipProvider({ children, delay = 325 }: { children: ReactNode; delay?: number }) {
	return <TooltipDelay value={delay}>{children}</TooltipDelay>;
}

function Tooltip(props: ComponentProps<typeof TooltipRoot>) {
	const delay = useContext(TooltipDelay);
	return <TooltipRoot delay={delay} type="description" {...props} />;
}

function TooltipContent({
	className,
	side = "top",
	sideOffset = 0,
	align = "center",
	alignOffset = 0,
	children,
	...props
}: Omit<ComponentProps<typeof TooltipPrimitiveContent>, "className" | "children"> & {
	className?: string;
	children?: ReactNode;
}) {
	return (
		<TooltipPrimitiveContent
			side={side}
			sideOffset={sideOffset}
			align={align}
			alignOffset={alignOffset}
			className={cn(
				"memo-tooltip-motion bg-foreground text-background z-50 w-fit overflow-visible origin-(--transform-origin) rounded-md px-3 py-1.5 text-xs text-balance",
				className,
			)}
			{...props}
		>
			{children}
			<TooltipArrow className="bg-foreground fill-foreground z-50 size-2.5 translate-y-[calc(-50%-2px)] rotate-45 rounded-[2px] data-[side=bottom]:top-1 data-[side=left]:top-1/2! data-[side=left]:-right-1 data-[side=left]:-translate-y-1/2 data-[side=right]:top-1/2! data-[side=right]:-left-1 data-[side=right]:-translate-y-1/2 data-[side=top]:-bottom-2.5" />
		</TooltipPrimitiveContent>
	);
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipShortcut, TooltipTrigger };
