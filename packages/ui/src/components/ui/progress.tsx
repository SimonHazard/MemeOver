import { cn } from "@memeover/ui/lib/utils";
import {
	ProgressIndicator,
	Progress as ProgressPrimitive,
	ProgressTrack,
} from "@ui-sdk/react/progress";
import type { ComponentProps } from "react";

function Progress({
	className,
	...props
}: Omit<ComponentProps<typeof ProgressPrimitive>, "className"> & { className?: string }) {
	return (
		<ProgressPrimitive
			className={cn("bg-primary/20 relative h-2 w-full overflow-hidden rounded-full", className)}
			{...props}
		>
			<ProgressTrack className="size-full">
				<ProgressIndicator className="bg-primary h-full transition-[width] duration-300 ease-out motion-reduce:transition-none" />
			</ProgressTrack>
		</ProgressPrimitive>
	);
}

export { Progress };
