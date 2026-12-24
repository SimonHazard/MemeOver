"use client";

import { cn } from "@memeover/ui/lib/utils";
import {
	SliderControl,
	SliderIndicator,
	Slider as SliderPrimitive,
	SliderThumb,
	SliderTrack,
} from "@ui-sdk/react/slider";
import * as React from "react";

function Slider<Value extends number | number[]>({
	className,
	"aria-label": ariaLabel,
	"aria-labelledby": ariaLabelledBy,
	"aria-describedby": ariaDescribedBy,
	defaultValue,
	value,
	min = 0,
	max = 100,
	...props
}: Omit<React.ComponentProps<typeof SliderPrimitive<Value>>, "className"> & {
	className?: string;
}) {
	const _values = React.useMemo(() => {
		const current = value ?? defaultValue;
		if (Array.isArray(current)) return current;
		return typeof current === "number" ? [current] : [min];
	}, [value, defaultValue, min]);

	return (
		<SliderPrimitive
			aria-label={ariaLabel}
			aria-labelledby={ariaLabelledBy}
			defaultValue={defaultValue}
			value={value}
			min={min}
			max={max}
			thumbAlignment="edge"
			className={cn(
				"data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full",
				className,
			)}
			{...props}
		>
			<SliderControl
				// Enter on the native range input must leave the settings draft unsaved.
				onKeyDown={(event) => {
					if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
						event.preventDefault();
					}
				}}
				className="relative flex w-full touch-none items-center select-none data-[disabled]:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-44 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col"
			>
				<SliderTrack className="bg-muted relative grow rounded-full data-[orientation=horizontal]:h-1.5 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1.5">
					<div className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
						<SliderIndicator className="bg-primary data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full" />
					</div>
					{Array.from({ length: _values.length }, (_, index) => (
						<SliderThumb
							key={index}
							index={index}
							aria-label={ariaLabel}
							aria-labelledby={ariaLabelledBy}
							// The focused control reads the hint, not the root around it.
							aria-describedby={ariaDescribedBy}
							className="border-primary ring-ring/50 block size-4 shrink-0 rounded-full border bg-white shadow-sm transition-[color,box-shadow,scale] duration-150 ease-out hover:scale-110 hover:ring-4 active:scale-105 has-focus-visible:ring-4 has-focus-visible:outline-hidden motion-reduce:transition-[color,box-shadow] motion-reduce:hover:scale-100 motion-reduce:active:scale-100 data-[disabled]:pointer-events-none data-[disabled]:opacity-50"
						/>
					))}
				</SliderTrack>
			</SliderControl>
		</SliderPrimitive>
	);
}

export { Slider };
