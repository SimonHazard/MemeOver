import { NbSwitch } from "@memeover/ui/components/branded/nb-switch";
import { Input } from "@memeover/ui/components/ui/input";
import { Label } from "@memeover/ui/components/ui/label";
import { Slider } from "@memeover/ui/components/ui/slider";
import { ToggleGroup, ToggleGroupItem } from "@memeover/ui/components/ui/toggle-group";
import { NB_TOGGLE_ITEM } from "@memeover/ui/lib/nb-classes";
import { cn } from "@memeover/ui/lib/utils";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { DEFAULT_SETTINGS } from "@/shared/types";
import { ColorPicker } from "../../color-picker";
import { useOverlayFormContext } from "../form-hook";
import type { OverlaySettingsValues } from "../schema";

type KeysOf<V> = {
	[K in keyof OverlaySettingsValues]: OverlaySettingsValues[K] extends V ? K : never;
}[keyof OverlaySettingsValues];
type NumberKey = KeysOf<number>;
type SwitchKey = KeysOf<boolean>;

const LABEL = "font-display tracking-wide text-xs";

/** Related settings of one element, under its own heading. */
export function FieldGroup({ title, children }: { title: string; children: ReactNode }) {
	const titleId = useId();
	return (
		<section
			aria-labelledby={titleId}
			className="space-y-5 border-t border-border pt-4 first:border-t-0 first:pt-0"
		>
			<h3 id={titleId} className="font-display text-sm tracking-wide">
				{title}
			</h3>
			{children}
		</section>
	);
}

export function SliderField({
	name,
	label,
	hint,
	range: [min, max, step, unit],
}: {
	name: NumberKey;
	label: string;
	hint?: string;
	range: readonly [min: number, max: number, step: number, unit: string];
}) {
	const form = useOverlayFormContext();
	const hintId = useId();
	return (
		<form.Field name={name}>
			{(field) => (
				<div className="space-y-3">
					<div className="flex justify-between gap-3">
						<Label className={LABEL}>{label}</Label>
						<span className="shrink-0 text-sm tabular-nums text-muted-foreground">
							{field.state.value}
							{unit === "ms" ? " ms" : unit}
						</span>
					</div>
					<Slider
						aria-label={label}
						aria-describedby={hint ? hintId : undefined}
						min={min}
						max={max}
						step={step}
						value={field.state.value}
						onValueChange={(value) => field.handleChange(value ?? DEFAULT_SETTINGS[name])}
					/>
					{hint && (
						<p id={hintId} className="text-xs text-muted-foreground">
							{hint}
						</p>
					)}
				</div>
			)}
		</form.Field>
	);
}

/** Typed value of a slider: the digits stay as typed, and the range applies on blur or Enter. */
export function NumberInput({
	label,
	min,
	max,
	value,
	fallback,
	onChange,
}: {
	label: string;
	min: number;
	max: number;
	value: number;
	/** Used when the box is left empty. */
	fallback: number;
	onChange: (value: number) => void;
}) {
	const [draft, setDraft] = useState<string | null>(null);

	function commit() {
		if (draft === null) return;
		const typed = Number.parseInt(draft, 10);
		onChange(Number.isNaN(typed) ? fallback : Math.max(min, Math.min(max, typed)));
		setDraft(null);
	}

	return (
		<Input
			type="number"
			min={min}
			max={max}
			step={1}
			value={draft ?? value}
			onChange={(event) => {
				setDraft(event.target.value);
				// Below the minimum, the number may still be unfinished: "3" on the way to "36".
				const typed = Number.parseInt(event.target.value, 10);
				if (typed >= min) onChange(Math.min(max, typed));
			}}
			onBlur={commit}
			onKeyDown={(event) => {
				if (event.key === "Enter") commit();
			}}
			autoComplete="off"
			className="w-20 text-sm"
			aria-label={label}
		/>
	);
}

export function SwitchField({
	name,
	label,
	hint,
}: {
	name: SwitchKey;
	label: string;
	hint?: string;
}) {
	const form = useOverlayFormContext();
	return (
		<form.Field name={name}>
			{(field) => (
				// The whole row toggles the switch.
				<Label className="flex cursor-pointer items-start justify-between gap-4">
					<span className="space-y-0.5">
						<span className={cn(LABEL, "block")}>{label}</span>
						{hint && (
							<span className="block text-xs font-normal text-muted-foreground">{hint}</span>
						)}
					</span>
					<NbSwitch
						aria-label={label}
						checked={field.state.value}
						onCheckedChange={(checked) => field.handleChange(checked)}
						className="shrink-0 mt-0.5"
					/>
				</Label>
			)}
		</form.Field>
	);
}

export function ColorField({
	name,
	label,
	needs,
}: {
	name: KeysOf<string> & `${string}olor`;
	label: string;
	/** Setting that makes the color visible, when it can be 0. */
	needs?: { name: NumberKey; label: string };
}) {
	const form = useOverlayFormContext();
	const { t } = useTranslation();
	return (
		<form.Field name={name}>
			{(field) => (
				<fieldset className="space-y-2">
					<legend className={LABEL}>{label}</legend>
					<ColorPicker
						value={field.state.value}
						onChange={field.handleChange}
						onReset={() => field.handleChange(DEFAULT_SETTINGS[name])}
					/>
					{needs && (
						<form.Subscribe selector={(s) => s.values[needs.name] === 0}>
							{(unseen) =>
								unseen && (
									<p className="text-xs text-muted-foreground">
										{t("display.color_needs", { setting: needs.label })}
									</p>
								)
							}
						</form.Subscribe>
					)}
				</fieldset>
			)}
		</form.Field>
	);
}

/** One choice among a few, each written out. */
export function ChoiceField<T extends string>({
	label,
	value,
	options,
	onChange,
	hint,
}: {
	label: string;
	value: T;
	options: ReadonlyArray<{ value: T; label: string }>;
	onChange: (value: T) => void;
	hint?: string;
}) {
	return (
		<div className="space-y-3">
			<Label className={LABEL}>{label}</Label>
			<ToggleGroup
				aria-label={label}
				value={[value]}
				onValueChange={([next]) => {
					if (next) onChange(next as T);
				}}
				spacing={1.5}
				className="flex-wrap justify-start"
			>
				{options.map((option) => (
					<ToggleGroupItem
						key={option.value}
						value={option.value}
						size="sm"
						className={NB_TOGGLE_ITEM}
					>
						{option.label}
					</ToggleGroupItem>
				))}
			</ToggleGroup>
			{hint && <p className="text-xs text-muted-foreground">{hint}</p>}
		</div>
	);
}
