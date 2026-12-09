import { cn } from "@memeover/ui/lib/utils";
import { Button as ButtonPrimitive } from "@ui-sdk/react/button";
import type { ComponentProps, MouseEvent, MouseEventHandler } from "react";

const buttonBase =
	"active:scale-[0.97] motion-reduce:active:scale-100 inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-[color,background-color,border-color,box-shadow,transform,translate,scale,opacity] duration-150 ease-out disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive";

const buttonVariants = {
	default: "bg-primary text-primary-foreground hover:bg-primary/90",
	destructive:
		"bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60",
	outline:
		"border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/50",
	secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
	ghost: "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50",
	link: "text-primary underline-offset-4 hover:underline active:scale-100",
};

const buttonSizes = {
	default: "h-9 px-4 py-2 has-[>svg]:px-3",
	xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
	sm: "h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5",
	lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
	icon: "size-9",
	"icon-xs": "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
	"icon-sm": "size-8",
	"icon-lg": "size-10",
};

function Button({
	className,
	variant = "default",
	size = "default",
	onClick,
	...props
}: Omit<ComponentProps<typeof ButtonPrimitive>, "onClick" | "className"> & {
	className?: string;
	variant?: keyof typeof buttonVariants | null;
	size?: keyof typeof buttonSizes | null;
	onClick?: MouseEventHandler<HTMLButtonElement>;
}) {
	return (
		<ButtonPrimitive
			// WebKit needs an explicit tab stop to reach buttons in dialogs.
			tabIndex={0}
			data-variant={variant}
			data-size={size}
			className={cn(
				buttonBase,
				variant && buttonVariants[variant],
				size && buttonSizes[size],
				className,
			)}
			// Callers already own async pending state; the SDK infers it from the return value.
			onClick={
				onClick
					? (event) => {
							onClick(event as MouseEvent<HTMLButtonElement>);
						}
					: undefined
			}
			{...props}
		/>
	);
}

export { Button };
