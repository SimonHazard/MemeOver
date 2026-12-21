import { cn } from "@memeover/ui/lib/utils";
import { Switch as SwitchPrimitive, SwitchThumb } from "@ui-sdk/react/switch";
import type { ComponentProps } from "react";

function Switch({
	className,
	size = "default",
	...props
}: Omit<ComponentProps<typeof SwitchPrimitive>, "className"> & {
	className?: string;
	size?: "sm" | "default";
}) {
	return (
		<SwitchPrimitive
			data-size={size}
			className={cn(
				"peer data-checked:bg-primary data-unchecked:bg-input focus-visible:border-ring focus-visible:ring-ring/50 dark:data-unchecked:bg-input/80 group/switch inline-flex shrink-0 items-center rounded-full border border-transparent shadow-xs transition-[background-color,border-color,box-shadow,opacity] duration-150 outline-none focus-visible:ring-[3px] data-disabled:cursor-not-allowed data-disabled:opacity-50 data-[size=default]:h-[1.15rem] data-[size=default]:w-8 data-[size=sm]:h-3.5 data-[size=sm]:w-6",
				className,
			)}
			{...props}
		>
			<SwitchThumb className="bg-background dark:data-unchecked:bg-foreground dark:data-checked:bg-primary-foreground pointer-events-none block rounded-full ring-0 transition-[translate,scale,background-color] duration-150 ease-out group-active/switch:scale-90 motion-reduce:transition-none motion-reduce:group-active/switch:scale-100 group-data-[size=default]/switch:size-4 group-data-[size=sm]/switch:size-3 data-checked:translate-x-[calc(100%-2px)] data-unchecked:translate-x-0" />
		</SwitchPrimitive>
	);
}

export { Switch };
