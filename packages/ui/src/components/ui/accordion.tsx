import { cn } from "@memeover/ui/lib/utils";
import {
	Accordion,
	AccordionHeader,
	AccordionItem as AccordionItemPrimitive,
	AccordionPanel,
	AccordionTrigger as AccordionTriggerPrimitive,
} from "@ui-sdk/react/accordion";
import { ChevronDownIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

function AccordionItem({
	className,
	...props
}: Omit<ComponentProps<typeof AccordionItemPrimitive>, "className"> & { className?: string }) {
	return (
		<AccordionItemPrimitive className={cn("border-b last:border-b-0", className)} {...props} />
	);
}

function AccordionTrigger({
	className,
	children,
	...props
}: Omit<ComponentProps<typeof AccordionTriggerPrimitive>, "className" | "children"> & {
	className?: string;
	children?: ReactNode;
}) {
	return (
		<AccordionHeader className="flex">
			<AccordionTriggerPrimitive
				className={cn(
					"flex flex-1 items-start justify-between gap-4 rounded-md py-4 text-left text-sm font-medium transition-[color,box-shadow] outline-none hover:underline focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&[data-open]>svg]:rotate-180",
					className,
				)}
				{...props}
			>
				{children}
				<ChevronDownIcon
					aria-hidden="true"
					className="pointer-events-none size-4 shrink-0 translate-y-0.5 text-muted-foreground transition-[rotate] duration-200 ease-out motion-reduce:transition-none"
				/>
			</AccordionTriggerPrimitive>
		</AccordionHeader>
	);
}

function AccordionContent({
	className,
	children,
	...props
}: Omit<ComponentProps<typeof AccordionPanel>, "className" | "children"> & {
	className?: string;
	children?: ReactNode;
}) {
	return (
		<AccordionPanel
			className="h-(--accordion-panel-height) overflow-hidden text-sm transition-[height] duration-200 ease-out data-[starting-style]:h-0 data-[ending-style]:h-0 motion-reduce:transition-none"
			{...props}
		>
			<div className={cn("pt-0 pb-4", className)}>{children}</div>
		</AccordionPanel>
	);
}

export { Accordion, AccordionContent, AccordionItem, AccordionTrigger };
