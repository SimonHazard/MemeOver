import { cn } from "@memeover/ui/lib/utils";
import {
	SelectContent as SelectContentPrimitive,
	SelectGroup,
	SelectGroupLabel,
	SelectItemIndicator,
	SelectItem as SelectItemPrimitive,
	SelectItemText,
	SelectList,
	Select as SelectPrimitive,
	SelectScrollDownArrow,
	SelectScrollUpArrow,
	SelectSeparator as SelectSeparatorPrimitive,
	SelectTrigger as SelectTriggerPrimitive,
	SelectValue,
} from "@ui-sdk/react/select";
import { CheckIcon, ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

function Select<Value = string, Multiple extends boolean | undefined = false>(
	props: ComponentProps<typeof SelectPrimitive<Value, Multiple>>,
) {
	return <SelectPrimitive<Value, Multiple> modal={true} {...props} />;
}

function SelectTrigger({
	className,
	size = "default",
	children,
	...props
}: Omit<ComponentProps<typeof SelectTriggerPrimitive>, "className" | "children"> & {
	children?: ReactNode;
	className?: string;
	size?: "sm" | "default";
}) {
	return (
		<SelectTriggerPrimitive
			data-size={size}
			className={cn(
				"group/select-trigger border-input data-[placeholder]:text-muted-foreground [&_svg:not([class*='text-'])]:text-muted-foreground focus-visible:border-foreground focus-visible:shadow-[2px_2px_0px_0px_var(--nb-shadow)] data-open:border-foreground aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:bg-input/30 dark:hover:bg-input/50 flex w-fit items-center justify-between gap-2 rounded-md border-2 bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs transition-[color,border-color,box-shadow] duration-150 ease-out outline-none disabled:cursor-not-allowed disabled:opacity-50 data-[size=default]:h-9 data-[size=sm]:h-8 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-2 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
				className,
			)}
			{...props}
		>
			{children}
			<span aria-hidden="true">
				<ChevronDownIcon className="size-4 opacity-50 transition-transform duration-150 ease-out group-data-open/select-trigger:rotate-180 motion-reduce:transition-none" />
			</span>
		</SelectTriggerPrimitive>
	);
}

function SelectContent({
	className,
	children,
	side = "bottom",
	sideOffset = 4,
	align = "center",
	alignOffset = 0,
	alignItemWithTrigger = true,
	container = typeof document === "undefined" ? undefined : document.body,
	...props
}: Omit<ComponentProps<typeof SelectContentPrimitive>, "className"> & { className?: string }) {
	return (
		<SelectContentPrimitive
			side={side}
			sideOffset={sideOffset}
			align={align}
			alignOffset={alignOffset}
			alignItemWithTrigger={alignItemWithTrigger}
			container={container}
			className={cn(
				"memo-select-content bg-popover text-popover-foreground z-50 flex max-h-(--available-height) min-w-[max(8rem,var(--anchor-width))] flex-col origin-(--transform-origin) overflow-hidden rounded-md border shadow-md",
				className,
			)}
			{...props}
		>
			<SelectScrollUpButton />
			<SelectList className="min-h-0 overflow-x-hidden overflow-y-auto p-1">{children}</SelectList>
			<SelectScrollDownButton />
		</SelectContentPrimitive>
	);
}

function SelectLabel({
	className,
	...props
}: Omit<ComponentProps<typeof SelectGroupLabel>, "className"> & { className?: string }) {
	return (
		<SelectGroupLabel
			className={cn("text-muted-foreground px-2 py-1.5 text-xs", className)}
			{...props}
		/>
	);
}

function SelectItem<T = string>({
	className,
	children,
	...props
}: Omit<ComponentProps<typeof SelectItemPrimitive<T>>, "className" | "children"> & {
	children?: ReactNode;
	className?: string;
}) {
	return (
		<SelectItemPrimitive
			className={cn(
				"data-highlighted:bg-accent data-highlighted:text-accent-foreground [&_svg:not([class*='text-'])]:text-muted-foreground relative flex w-full cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-sm outline-hidden select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2",
				className,
			)}
			{...props}
		>
			<span className="absolute right-2 flex size-3.5 items-center justify-center">
				<SelectItemIndicator>
					<CheckIcon aria-hidden="true" className="size-4" />
				</SelectItemIndicator>
			</span>
			<SelectItemText>{children}</SelectItemText>
		</SelectItemPrimitive>
	);
}

function SelectSeparator({
	className,
	...props
}: Omit<ComponentProps<typeof SelectSeparatorPrimitive>, "className"> & { className?: string }) {
	return (
		<SelectSeparatorPrimitive
			className={cn("bg-border pointer-events-none -mx-1 my-1 h-px", className)}
			{...props}
		/>
	);
}

function SelectScrollUpButton({
	className,
	...props
}: Omit<ComponentProps<typeof SelectScrollUpArrow>, "className"> & { className?: string }) {
	return (
		<SelectScrollUpArrow
			className={cn(
				"bg-popover absolute inset-x-0 top-0 z-10 flex w-full cursor-default items-center justify-center py-1",
				className,
			)}
			{...props}
		>
			<ChevronUpIcon aria-hidden="true" className="size-4" />
		</SelectScrollUpArrow>
	);
}

function SelectScrollDownButton({
	className,
	...props
}: Omit<ComponentProps<typeof SelectScrollDownArrow>, "className"> & { className?: string }) {
	return (
		<SelectScrollDownArrow
			className={cn(
				"bg-popover absolute inset-x-0 bottom-0 z-10 flex w-full cursor-default items-center justify-center py-1",
				className,
			)}
			{...props}
		>
			<ChevronDownIcon aria-hidden="true" className="size-4" />
		</SelectScrollDownArrow>
	);
}

export {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectScrollDownButton,
	SelectScrollUpButton,
	SelectSeparator,
	SelectTrigger,
	SelectValue,
};
