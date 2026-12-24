import { NbSwitch } from "@memeover/ui/components/branded/nb-switch";
import { Label } from "@memeover/ui/components/ui/label";
import {
	Tooltip,
	TooltipContent,
	TooltipShortcut,
	TooltipTrigger,
} from "@memeover/ui/components/ui/tooltip";
import { cn } from "@memeover/ui/lib/utils";
import type { ReactNode } from "react";

// A dialog can open under a still pointer, which then enters a control without having moved. The
// tooltip nobody asked for would replace the one of the focused control and take the first Escape.
let pointer: PointerEvent | undefined;
window.addEventListener("pointermove", (event) => (pointer = event), {
	capture: true,
	passive: true,
});
window.addEventListener(
	"pointerenter",
	(event) => {
		if (
			event.target instanceof Element &&
			event.target.hasAttribute("data-hint") &&
			event.clientX === pointer?.clientX &&
			event.clientY === pointer.clientY
		)
			event.stopPropagation();
	},
	{ capture: true },
);

/**
 * Explains a control on hover and keyboard focus. The tooltip covers the whole wrapper, label
 * included, and also shows on a disabled control.
 */
export function Hint({
	text,
	shortcut,
	className,
	children,
}: {
	text: string;
	/** Keys the control answers to, like `mod+z`. */
	shortcut?: string;
	className?: string;
	/** Receives the id of the tooltip, for the `aria-describedby` of the control itself. */
	children: (describedBy: string | undefined) => ReactNode;
}) {
	return (
		<Tooltip type="label" shortcut={shortcut}>
			<TooltipTrigger
				// The wrapper only catches the pointer and the focus: its own ARIA would be read twice.
				render={({ type: _, "aria-labelledby": id, "aria-keyshortcuts": keys, ...props }) => (
					<div {...props} data-hint="" className={className}>
						{children(id)}
					</div>
				)}
			/>
			<TooltipContent className="max-w-64" collisionPadding={8}>
				{text}
				{shortcut && <TooltipShortcut className="ms-2 font-semibold" />}
			</TooltipContent>
		</Tooltip>
	);
}

/** Marks a label that explains itself on hover. */
export function HintLabel({ className, children }: { className?: string; children: ReactNode }) {
	return (
		<span
			className={cn(
				"underline decoration-dotted decoration-from-font underline-offset-4",
				className,
			)}
		>
			{children}
		</span>
	);
}

/** A switch whose whole row toggles it, and explains it when it needs explaining. */
export function SwitchRow({
	label,
	hint,
	...props
}: {
	label: string;
	hint?: string;
	checked: boolean;
	disabled?: boolean;
	onCheckedChange: (checked: boolean) => void;
}) {
	const row = (describedBy?: string) => (
		<Label className="flex cursor-pointer items-center gap-2 text-[0.8125rem] font-normal">
			<NbSwitch aria-label={label} aria-describedby={describedBy} {...props} />
			{hint ? <HintLabel>{label}</HintLabel> : label}
		</Label>
	);
	return hint ? <Hint text={hint}>{row}</Hint> : row();
}
