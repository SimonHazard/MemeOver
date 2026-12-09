import { cn } from "@memeover/ui/lib/utils";
import type * as React from "react";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="skeleton"
			className={cn("memo-placeholder rounded-md motion-safe:animate-pulse", className)}
			{...props}
		/>
	);
}

export { Skeleton };
