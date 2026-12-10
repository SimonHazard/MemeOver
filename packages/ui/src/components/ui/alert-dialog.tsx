"use client";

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
	size = "default",
	...props
}: Omit<React.ComponentProps<typeof AlertDialogPrimitiveContent>, "className"> & {
	className?: string;
	size?: "default" | "sm";
}) {
	return (
		<>
			<AlertDialogOverlay />
			<AlertDialogPrimitiveContent
				data-size={size}
				className={cn(
					"group/alert-dialog-content memo-dialog-motion memo-dialog-zoom fixed top-1/2 left-1/2 z-50 grid w-full -translate-x-1/2 -translate-y-1/2 gap-6 rounded-lg border-2 border-foreground bg-popover p-6 text-popover-foreground shadow-[4px_4px_0px_0px_var(--nb-shadow)] outline-none data-[size=default]:max-w-xs data-[size=sm]:max-w-xs data-[size=default]:sm:max-w-lg",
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
				"grid grid-rows-[auto_1fr] place-items-center gap-1.5 text-center has-data-[slot=alert-dialog-media]:grid-rows-[auto_auto_1fr] has-data-[slot=alert-dialog-media]:gap-x-6 sm:group-data-[size=default]/alert-dialog-content:place-items-start sm:group-data-[size=default]/alert-dialog-content:text-left sm:group-data-[size=default]/alert-dialog-content:has-data-[slot=alert-dialog-media]:grid-rows-[auto_1fr]",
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
			className={cn(
				"flex flex-col-reverse gap-2 group-data-[size=sm]/alert-dialog-content:grid group-data-[size=sm]/alert-dialog-content:grid-cols-2 sm:flex-row sm:justify-end",
				className,
			)}
			{...props}
		/>
	);
}

function AlertDialogMedia({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="alert-dialog-media"
			className={cn(
				"mb-2 inline-flex size-16 items-center justify-center rounded-md bg-muted sm:group-data-[size=default]/alert-dialog-content:row-span-2 *:[svg:not([class*='size-'])]:size-8",
				className,
			)}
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
			className={cn(
				"font-display text-base tracking-wide sm:group-data-[size=default]/alert-dialog-content:group-has-data-[slot=alert-dialog-media]/alert-dialog-content:col-start-2",
				className,
			)}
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

function AlertDialogAction({ className, ...props }: React.ComponentProps<typeof Button>) {
	return <Button className={className} {...props} />;
}

function AlertDialogCancel({
	className,
	variant = "outline",
	size = "default",
	...props
}: Omit<React.ComponentProps<typeof AlertDialogClose>, "className"> & { className?: string } & Pick<
		React.ComponentProps<typeof Button>,
		"variant" | "size"
	>) {
	return (
		<AlertDialogClose
			className={className}
			render={<Button variant={variant} size={size} />}
			{...props}
		/>
	);
}

export {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogMedia,
	AlertDialogOverlay,
	AlertDialogTitle,
	AlertDialogTrigger,
};
