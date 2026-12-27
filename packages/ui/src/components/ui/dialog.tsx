"use client";

import { Button } from "@memeover/ui/components/ui/button";
import { cn } from "@memeover/ui/lib/utils";
import {
	Dialog,
	DialogBackdrop,
	DialogClose,
	DialogContent as DialogPrimitiveContent,
	DialogDescription as DialogPrimitiveDescription,
	DialogTitle as DialogPrimitiveTitle,
	DialogTrigger,
} from "@ui-sdk/react/dialog";
import { XIcon } from "lucide-react";
import type * as React from "react";

function DialogOverlay({
	className,
	...props
}: Omit<React.ComponentProps<typeof DialogBackdrop>, "className"> & { className?: string }) {
	return (
		<DialogBackdrop
			className={cn(
				"memo-dialog-motion fixed inset-0 isolate z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs",
				className,
			)}
			{...props}
		/>
	);
}

function DialogContent({
	className,
	children,
	showCloseButton = true,
	closeLabel,
	keepMounted = false,
	...props
}: Omit<React.ComponentProps<typeof DialogPrimitiveContent>, "className" | "children"> & {
	className?: string;
	children?: React.ReactNode;
	/** Keep the closed content in the DOM so its local state survives. */
	keepMounted?: boolean;
} & (
		| { showCloseButton: false; closeLabel?: undefined }
		/** Accessible name of the corner button, in the language of the interface. */
		| { showCloseButton?: boolean; closeLabel: string }
	)) {
	return (
		<>
			<DialogOverlay />
			<DialogPrimitiveContent
				keepMounted={keepMounted}
				className={cn(
					"memo-dialog-motion memo-dialog-zoom fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-6 rounded-lg border-2 border-foreground bg-popover p-6 text-sm text-popover-foreground shadow-[4px_4px_0px_0px_var(--nb-shadow)] outline-none sm:max-w-md",
					className,
				)}
				{...props}
			>
				{children}
				{showCloseButton && (
					<DialogClose
						render={<Button variant="ghost" className="absolute top-4 right-4" size="icon-sm" />}
					>
						<XIcon aria-hidden="true" />
						<span className="sr-only">{closeLabel}</span>
					</DialogClose>
				)}
			</DialogPrimitiveContent>
		</>
	);
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div data-slot="dialog-header" className={cn("flex flex-col gap-2", className)} {...props} />
	);
}

function DialogFooter({
	className,
	showCloseButton = false,
	children,
	...props
}: React.ComponentProps<"div"> & {
	showCloseButton?: boolean;
}) {
	return (
		<div
			data-slot="dialog-footer"
			className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
			{...props}
		>
			{children}
			{showCloseButton && <DialogClose render={<Button variant="outline" />}>Close</DialogClose>}
		</div>
	);
}

function DialogTitle({
	className,
	...props
}: Omit<React.ComponentProps<typeof DialogPrimitiveTitle>, "className"> & { className?: string }) {
	return (
		<DialogPrimitiveTitle
			className={cn("font-display text-base leading-none tracking-wide", className)}
			{...props}
		/>
	);
}

function DialogDescription({
	className,
	...props
}: Omit<React.ComponentProps<typeof DialogPrimitiveDescription>, "className"> & {
	className?: string;
}) {
	return (
		<DialogPrimitiveDescription
			className={cn(
				"text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
				className,
			)}
			{...props}
		/>
	);
}

export {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogOverlay,
	DialogTitle,
	DialogTrigger,
};
