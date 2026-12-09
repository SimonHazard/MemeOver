"use client";

import { cn } from "@memeover/ui/lib/utils";
import { Separator as SeparatorPrimitive } from "@ui-sdk/react/separator";
import type { ComponentProps } from "react";

function Separator({
	className,
	orientation = "horizontal",
	...props
}: Omit<ComponentProps<typeof SeparatorPrimitive>, "className"> & { className?: string }) {
	return (
		<SeparatorPrimitive
			orientation={orientation}
			className={cn(
				"bg-border shrink-0 data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-px",
				className,
			)}
			{...props}
		/>
	);
}

export { Separator };
