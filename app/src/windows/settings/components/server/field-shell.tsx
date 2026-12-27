import { Label } from "@memeover/ui/components/ui/label";
import { type ReactNode, useId } from "react";

export function FieldShell({
	label,
	hint,
	children,
}: {
	label: string;
	hint?: string;
	/** Receives the id that links the label to its input. */
	children: (id: string) => ReactNode;
}) {
	const id = useId();
	return (
		<div className="flex flex-col gap-2">
			<Label htmlFor={id} className="font-display text-xs tracking-wide">
				{label}
			</Label>
			{children(id)}
			{hint && <p className="font-text text-xs text-muted-foreground">{hint}</p>}
		</div>
	);
}
