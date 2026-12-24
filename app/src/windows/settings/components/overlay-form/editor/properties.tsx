import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { Slider } from "@memeover/ui/components/ui/slider";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { CLASSIC_LOOK, PART_FIELDS, SURPRISE_LOOK } from "@/shared/built-in-profiles";
import {
	defaultPartStyle,
	type OverlayPart,
	PART_ALIGNS,
	PART_FONTS,
	PART_WEIGHTS,
	type PartStyle,
} from "@/shared/overlay-layout";
import { ENTRANCE_TIMING, STYLE_RANGES, type StyleRange } from "@/shared/overlay-style";
import { Hint, HintLabel, SwitchRow } from "../components/hint";
import type { OverlaySettingsValues } from "../schema";
import { parts } from "./geometry";

const VISIBILITY = {
	avatar: "avatarVisible",
	name: "nameVisible",
	caption: "captionVisible",
} as const;

type ColorField = Extract<(typeof PART_FIELDS)[OverlayPart][number], `${string}olor`>;

/**
 * Properties of the selected part. Colors, outlines, visibility and animations are the settings of
 * the form; place and lettering are stored in `overlayLayout`.
 */
export function Properties({
	selected,
	select,
	values,
	change,
}: {
	selected: OverlayPart;
	select: (part: OverlayPart) => void;
	values: OverlaySettingsValues;
	change: (patch: Partial<OverlaySettingsValues>, merge?: boolean) => void;
}) {
	const { t } = useTranslation();
	const picking = useRef(false);
	const adjusting = useRef(false);
	const style = values.overlayLayout[selected];
	const look = values.authorStyle === "lettering" ? SURPRISE_LOOK : CLASSIC_LOOK;
	const shown = selected === "media" ? !style.hidden : values[VISIBILITY[selected]];

	function update(patch: Partial<PartStyle>, merge?: boolean) {
		change(
			{ overlayLayout: { ...values.overlayLayout, [selected]: { ...style, ...patch } } },
			merge,
		);
	}
	function slider(
		label: string,
		value: number,
		[min, max, step, unit]: readonly [number, number, number, string],
		onChange: (value: number, merge: boolean) => void,
		hint?: string,
	) {
		const field = (describedBy?: string) => (
			<>
				<span className="flex justify-between">
					{hint ? <HintLabel>{label}</HintLabel> : label}
					<b className="tabular-nums">
						{value}
						{unit === "%" ? unit : ` ${unit}`}
					</b>
				</span>
				<Slider
					min={min}
					max={max}
					step={step}
					disabled={style.locked}
					aria-label={label}
					aria-describedby={describedBy}
					value={value}
					// A canceled drag never commits, so each press starts a new undo step too.
					onPointerDownCapture={() => {
						adjusting.current = false;
					}}
					onValueChange={(next) => {
						onChange(next, adjusting.current);
						adjusting.current = true;
					}}
					onValueCommit={() => {
						adjusting.current = false;
					}}
				/>
			</>
		);
		return hint ? (
			<Hint text={hint} className="grid gap-2">
				{field}
			</Hint>
		) : (
			<div className="grid gap-2">{field()}</div>
		);
	}
	function range(
		key: "x" | "y" | "scale" | "opacity" | "width" | "outline" | "shadow" | "radius",
		min: number,
		max: number,
		unit = "%",
		fallback = 0,
	) {
		return slider(
			t(`editor.${key}`),
			style[key] ?? fallback,
			[min, max, 1, unit],
			(value, merge) => update({ [key]: value }, merge),
			key === "scale" || key === "width" ? t(`editor.${key}Hint`) : undefined,
		);
	}
	function setting(name: StyleRange, label: string) {
		return slider(label, values[name], STYLE_RANGES[name], (value, merge) =>
			change({ [name]: value }, merge),
		);
	}
	function picker(
		label: string,
		value: string,
		unchanged: boolean,
		onChange: (color: string, merge?: boolean) => void,
		reset: () => void,
	) {
		return (
			<div className="flex items-center gap-2">
				<label className="flex flex-1 items-center justify-between">
					{label}
					<input
						type="color"
						value={value}
						onClick={() => {
							picking.current = false;
						}}
						onBlur={() => {
							picking.current = false;
						}}
						onChange={(e) => {
							onChange(e.target.value, picking.current);
							picking.current = true;
						}}
					/>
				</label>
				<button
					type="button"
					className="text-xs underline disabled:opacity-40"
					disabled={unchanged}
					onClick={reset}
				>
					{t("editor.inherit")}
				</button>
			</div>
		);
	}
	function partColor(key: "outlineColor" | "shadowColor") {
		return picker(
			t(`editor.${key}`),
			style[key] || "#000000",
			!style[key],
			(color, merge) => update({ [key]: color }, merge),
			() => update({ [key]: "" }),
		);
	}
	function settingColor(name: ColorField, label: string) {
		return picker(
			label,
			values[name],
			values[name].toLowerCase() === look[name].toLowerCase(),
			(color, merge) => change({ [name]: color }, merge),
			() => change({ [name]: look[name] }),
		);
	}
	function reset() {
		change({
			...Object.fromEntries(PART_FIELDS[selected].map((name) => [name, look[name]])),
			// The entrance is chosen in the form, so its timing returns to what suits it.
			...(selected === "media" && ENTRANCE_TIMING[values.entrance]),
			overlayLayout: { ...values.overlayLayout, [selected]: { ...defaultPartStyle } },
		});
	}

	return (
		<div className="editor-properties space-y-3">
			<div className="grid grid-cols-2 gap-2">
				{parts.map((part) => (
					<NbButton
						key={part}
						type="button"
						size="sm"
						variant={selected === part ? "default" : "outline"}
						aria-pressed={selected === part}
						onClick={() => select(part)}
					>
						{t(`editor.${part}`)}
					</NbButton>
				))}
			</div>
			<div className="flex flex-wrap gap-3">
				<SwitchRow
					label={t("editor.visible")}
					checked={shown}
					disabled={style.locked}
					onCheckedChange={(visible) =>
						selected === "media"
							? update({ hidden: !visible })
							: change({ [VISIBILITY[selected]]: visible })
					}
				/>
				<SwitchRow
					label={t("editor.locked")}
					hint={t("editor.lockedHint")}
					checked={style.locked}
					onCheckedChange={(locked) => update({ locked })}
				/>
			</div>
			<fieldset disabled={style.locked} className="min-w-0 space-y-3 disabled:opacity-50">
				{range("scale", 10, 400)}
				{range("x", -100, 100)}
				{range("y", -100, 100)}
				{range("opacity", 0, 100)}
				{(selected === "name" || selected === "caption") && (
					<>
						{settingColor(selected === "name" ? "nameColor" : "textColor", t("editor.color"))}
						<label>
							{t("editor.font")}
							<select
								value={style.font}
								onChange={(e) => update({ font: e.target.value as PartStyle["font"] })}
							>
								{PART_FONTS.map((font) => (
									<option key={font} value={font}>
										{font === "inherit" ? t("editor.inherit") : font}
									</option>
								))}
							</select>
						</label>
						<label>
							{t("editor.weight")}
							<select
								value={style.weight}
								onChange={(e) => update({ weight: Number(e.target.value) as PartStyle["weight"] })}
							>
								{PART_WEIGHTS.map((weight, i) => (
									<option key={weight} value={weight}>
										{
											[
												t("editor.inherit"),
												t("editor.regular"),
												t("editor.bold"),
												t("editor.black"),
											][i]
										}
									</option>
								))}
							</select>
						</label>
						{range("width", 10, 200)}
						<label>
							{t("editor.align")}
							<select
								value={style.align}
								onChange={(e) => update({ align: e.target.value as PartStyle["align"] })}
							>
								{PART_ALIGNS.map((value) => (
									<option key={value} value={value}>
										{t(`editor.${value}`)}
									</option>
								))}
							</select>
						</label>
						<Hint text={t("editor.lineHeightHint")}>
							{(describedBy) => (
								<label>
									<HintLabel>{t("editor.lineHeight")}</HintLabel>
									<select
										aria-label={t("editor.lineHeight")}
										aria-describedby={describedBy}
										value={style.lineHeight}
										onChange={(e) => update({ lineHeight: Number(e.target.value) })}
									>
										{[0, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2].map((value) => (
											<option key={value} value={value}>
												{value || t("editor.inherit")}
											</option>
										))}
									</select>
								</label>
							)}
						</Hint>
						{setting(selected === "name" ? "nameOutline" : "captionOutline", t("editor.outline"))}
						{settingColor(
							selected === "name" ? "nameOutlineColor" : "captionOutlineColor",
							t("editor.outlineColor"),
						)}
					</>
				)}
				{selected === "media" && (
					<>
						{setting("mediaRadius", t("editor.radius"))}
						{range("outline", 0, 10, "px")}
						{partColor("outlineColor")}
					</>
				)}
				{selected === "avatar" && (
					<>
						{range("radius", 0, 50, "%", 50)}
						{setting("ringWidth", t("display.ring_width"))}
						{settingColor("ringColor", t("display.ring_color"))}
						{setting("haloSize", t("display.halo_size"))}
						{settingColor("haloColor", t("display.halo_color"))}
					</>
				)}
				{range("shadow", 0, 30, "px")}
				{partColor("shadowColor")}
				{(selected === "media" || (selected === "name" && values.nameWave)) && (
					<details className="space-y-2">
						<summary className="cursor-pointer font-semibold">{t("editor.motion")}</summary>
						{selected === "name" ? (
							<>
								{setting("waveMs", t("display.wave_duration"))}
								{setting("waveHeight", t("display.wave_height"))}
								{setting("waveDelay", t("display.wave_delay"))}
							</>
						) : (
							<>
								{values.entrance !== "none" &&
									setting("entranceMs", t("display.entrance_duration"))}
								{(values.entrance === "surge" || values.entrance === "bounce") &&
									setting("entranceScale", t("display.entrance_scale"))}
								{setting("exitMs", t("display.exit_duration"))}
							</>
						)}
					</details>
				)}
				<NbButton
					type="button"
					size="sm"
					variant="outline"
					className="h-auto min-h-8 max-w-full whitespace-normal"
					onClick={reset}
				>
					{t("editor.reset")}
				</NbButton>
			</fieldset>
		</div>
	);
}
