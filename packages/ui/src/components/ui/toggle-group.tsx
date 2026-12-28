import { type ToggleVariants, toggleVariants } from "@memeover/ui/components/ui/toggle";
import { cn } from "@memeover/ui/lib/utils";
import {
	ToggleGroup as ToggleGroupPrimitive,
	Toggle as TogglePrimitive,
} from "@ui-sdk/react/toggle";
import * as React from "react";

const SpacingContext = React.createContext(0);

// The outer trigger can supply its own slot when a toggle also opens a tooltip.
const ITEM_SELECTOR = "[aria-pressed]:not([data-disabled])";

function ToggleGroup<Value extends string>({
	className,
	spacing = 0,
	children,
	onFocus,
	onKeyDown,
	onPointerDown,
	...props
}: Omit<React.ComponentProps<typeof ToggleGroupPrimitive<Value>>, "className" | "children"> & {
	children?: React.ReactNode;
	className?: string;
	spacing?: number;
}) {
	// Single-choice groups return focus to the selected value on keyboard re-entry.
	// Up/Down also move within horizontal groups, matching the shipped shortcut.
	const pointerFocus = React.useRef(false);
	const handlePointerDown: typeof onPointerDown = (event) => {
		onPointerDown?.(event);
		pointerFocus.current = true;
		// Focus caused by the press happens in this same task.
		setTimeout(() => {
			pointerFocus.current = false;
		}, 0);
	};
	const handleFocus: typeof onFocus = (event) => {
		onFocus?.(event);
		if (props.multiple || pointerFocus.current) return;
		const group = event.currentTarget;
		if (group.contains(event.relatedTarget as Node | null)) return;
		const pressed = group.querySelector<HTMLElement>(`${ITEM_SELECTOR}[aria-pressed="true"]`);
		if (pressed && pressed !== event.target) pressed.focus();
	};
	const handleKeyDown: typeof onKeyDown = (event) => {
		onKeyDown?.(event);
		if (props.orientation === "vertical") return;
		if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
		const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(ITEM_SELECTOR));
		const index = items.indexOf(event.target as HTMLElement);
		if (index === -1) return;
		event.preventDefault();
		const next = index + (event.key === "ArrowDown" ? 1 : -1);
		if (props.loop === false && (next < 0 || next >= items.length)) return;
		items[(next + items.length) % items.length]?.focus();
	};

	return (
		<ToggleGroupPrimitive
			data-spacing={spacing}
			style={{ "--gap": spacing } as React.CSSProperties}
			className={cn(
				"group/toggle-group flex w-fit items-center gap-[--spacing(var(--gap))] rounded-md",
				className,
			)}
			onFocus={handleFocus}
			onKeyDown={handleKeyDown}
			onPointerDown={handlePointerDown}
			{...props}
		>
			<SpacingContext value={spacing}>{children}</SpacingContext>
		</ToggleGroupPrimitive>
	);
}

function ToggleGroupItem({
	className,
	children,
	size,
	...props
}: Omit<React.ComponentProps<typeof TogglePrimitive>, "className"> &
	ToggleVariants & { className?: string }) {
	const spacing = React.useContext(SpacingContext);

	return (
		<TogglePrimitive
			data-size={size}
			data-spacing={spacing}
			className={cn(
				toggleVariants({ size }),
				"w-auto min-w-0 shrink-0 px-3 focus:z-10 focus-visible:z-10",
				"data-[spacing=0]:rounded-none data-[spacing=0]:first:rounded-l-md data-[spacing=0]:last:rounded-r-md",
				className,
			)}
			{...props}
		>
			{children}
		</TogglePrimitive>
	);
}

export { ToggleGroup, ToggleGroupItem };
