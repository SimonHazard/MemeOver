import { Button } from "@memeover/ui/components/ui/button";
import { cn } from "@memeover/ui/lib/utils";
import {
	AlertDialog,
	AlertDialogBackdrop,
	AlertDialogClose,
	AlertDialogContent as AlertDialogPrimitiveContent,
	AlertDialogDescription as AlertDialogPrimitiveDescription,
	AlertDialogTitle as AlertDialogPrimitiveTitle,
	AlertDialogTrigger,
} from "@ui-sdk/react/alert-dialog";
import type * as React from "react";

function AlertDialogOverlay({
	className,
	...props
}: Omit<React.ComponentProps<typeof AlertDialogBackdrop>, "className"> & { className?: string }) {
	return (
		<AlertDialogBackdrop
			className={cn(
				"memo-dialog-motion fixed inset-0 isolate z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs",
				className,
			)}
			{...props}
		/>
	);
}

function AlertDialogContent({
	className,
	...props
}: Omit<React.ComponentProps<typeof AlertDialogPrimitiveContent>, "className"> & {
	className?: string;
}) {
	return (
		<>
			<AlertDialogOverlay />
			<AlertDialogPrimitiveContent
				className={cn(
					"memo-dialog-motion memo-dialog-zoom fixed top-1/2 left-1/2 z-50 grid w-full -translate-x-1/2 -translate-y-1/2 gap-6 rounded-lg border-2 border-foreground bg-popover p-6 text-popover-foreground shadow-[4px_4px_0px_0px_var(--nb-shadow)] outline-none max-w-xs sm:max-w-lg",
					className,
				)}
				{...props}
			/>
		</>
	);
}

function AlertDialogHeader({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="alert-dialog-header"
			className={cn(
				"grid grid-rows-[auto_1fr] place-items-center gap-1.5 text-center sm:place-items-start sm:text-left",
				className,
			)}
			{...props}
		/>
	);
}

function AlertDialogFooter({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="alert-dialog-footer"
			className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
			{...props}
		/>
	);
}

function AlertDialogTitle({
	className,
	...props
}: Omit<React.ComponentProps<typeof AlertDialogPrimitiveTitle>, "className"> & {
	className?: string;
}) {
	return (
		<AlertDialogPrimitiveTitle
			className={cn("font-display text-base tracking-wide", className)}
			{...props}
		/>
	);
}

function AlertDialogDescription({
	className,
	...props
}: Omit<React.ComponentProps<typeof AlertDialogPrimitiveDescription>, "className"> & {
	className?: string;
}) {
	return (
		<AlertDialogPrimitiveDescription
			className={cn(
				"text-sm text-balance text-muted-foreground md:text-pretty *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
				className,
			)}
			{...props}
		/>
	);
}

function AlertDialogCancel({
	className,
	...props
}: Omit<React.ComponentProps<typeof AlertDialogClose>, "className"> & { className?: string }) {
	return (
		<AlertDialogClose className={className} render={<Button variant="outline" />} {...props} />
	);
}

export {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogOverlay,
	AlertDialogTitle,
	AlertDialogTrigger,
};
