import { cn } from "@memeover/ui/lib/utils";
import {
	AvatarFallback as AvatarFallbackPrimitive,
	AvatarImage as AvatarImagePrimitive,
	Avatar as AvatarPrimitive,
} from "@ui-sdk/react/avatar";
import type * as React from "react";

function Avatar({
	className,
	...props
}: Omit<React.ComponentProps<typeof AvatarPrimitive>, "className"> & {
	className?: string;
}) {
	return (
		<AvatarPrimitive
			className={cn(
				"relative flex size-8 shrink-0 overflow-hidden rounded-full select-none",
				className,
			)}
			{...props}
		/>
	);
}

function AvatarImage({
	className,
	src,
	srcSet,
	...props
}: Omit<React.ComponentProps<typeof AvatarImagePrimitive>, "className"> & { className?: string }) {
	if (!src && !srcSet) return null;

	return (
		<AvatarImagePrimitive
			src={src || undefined}
			srcSet={srcSet}
			className={cn("aspect-square size-full", className)}
			{...props}
		/>
	);
}

function AvatarFallback({
	className,
	...props
}: Omit<React.ComponentProps<typeof AvatarFallbackPrimitive>, "className"> & {
	className?: string;
}) {
	return (
		<AvatarFallbackPrimitive
			className={cn(
				"bg-muted text-muted-foreground flex size-full items-center justify-center rounded-full text-sm",
				className,
			)}
			{...props}
		/>
	);
}

export { Avatar, AvatarFallback, AvatarImage };
