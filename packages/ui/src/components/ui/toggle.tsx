import { cn } from "@memeover/ui/lib/utils";
import { Toggle as TogglePrimitive } from "@ui-sdk/react/toggle";
import type { ComponentProps } from "react";

const toggleSize = {
	default: "h-9 px-2 min-w-9",
	sm: "h-8 px-1.5 min-w-8",
	lg: "h-10 px-2.5 min-w-10",
};

export type ToggleVariants = {
	size?: keyof typeof toggleSize;
};

function toggleVariants({
	size = "default",
	className,
}: ToggleVariants & {
	className?: string;
}) {
	return cn(
		"inline-flex items-center justify-center gap-2 rounded-md bg-transparent text-sm font-medium hover:bg-muted hover:text-muted-foreground data-disabled:pointer-events-none data-disabled:opacity-50 data-pressed:bg-accent data-pressed:text-accent-foreground [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none transition-[color,box-shadow] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive whitespace-nowrap",
		toggleSize[size],
		className,
	);
}

function Toggle({
	className,
	size,
	...props
}: Omit<ComponentProps<typeof TogglePrimitive>, "className"> &
	ToggleVariants & { className?: string }) {
	return <TogglePrimitive className={toggleVariants({ size, className })} {...props} />;
}

export { Toggle, toggleVariants };
