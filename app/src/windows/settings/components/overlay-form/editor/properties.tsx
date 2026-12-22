import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { DURATION } from "@memeover/ui/lib/motion";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import {
	defaultPartStyle,
	type OverlayPart,
	PART_ALIGNS,
	PART_FONTS,
	PART_WEIGHTS,
	type PartStyle,
} from "@/shared/overlay-layout";
import { parts } from "./geometry";

export function Properties({
	selected,
	select,
	style,
	update,
	baseColor,
	surprise,
}: {
	selected: OverlayPart;
	select: (part: OverlayPart) => void;
	style: PartStyle;
	update: (patch: Partial<PartStyle>, merge?: boolean) => void;
	baseColor: string;
	surprise: boolean;
}) {
	const { t } = useTranslation();
	const picking = useRef(false);
	const adjusting = useRef(false);
	function range(
		key:
			| "x"
			| "y"
			| "scale"
			| "opacity"
			| "width"
			| "outline"
			| "shadow"
			| "radius"
			| "enterMs"
			| "delayMs"
			| "amplitude"
			| "exitMs",
		min: number,
		max: number,
		unit = "%",
		fallback = 0,
	) {
		return (
			<label className="grid gap-1">
				<span className="flex justify-between">
					{t(`editor.${key}`)}
					<b className="tabular-nums">
						{style[key] ?? fallback}
						{unit}
					</b>
				</span>
				<input
					type="range"
					min={min}
					max={max}
					aria-label={t(`editor.${key}`)}
					value={style[key] ?? fallback}
					onPointerDown={() => {
						adjusting.current = false;
					}}
					onLostPointerCapture={() => {
						adjusting.current = false;
					}}
					onChange={(event) => {
						update({ [key]: event.target.valueAsNumber }, adjusting.current);
						adjusting.current = event.target.matches(":active");
					}}
				/>
			</label>
		);
	}
	function color(key: "color" | "outlineColor" | "shadowColor", fallback: string) {
		return (
			<div className="flex items-center gap-2">
				<label className="flex flex-1 items-center justify-between">
					{t(`editor.${key}`)}
					<input
						type="color"
						value={style[key] || fallback}
						onClick={() => {
							picking.current = false;
						}}
						onBlur={() => {
							picking.current = false;
						}}
						onChange={(e) => {
							update({ [key]: e.target.value }, picking.current);
							picking.current = true;
						}}
					/>
				</label>
				<button
					type="button"
					className="text-xs underline disabled:opacity-40"
					disabled={!style[key]}
					onClick={() => update({ [key]: "" })}
				>
					{t("editor.inherit")}
				</button>
			</div>
		);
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
				<label>
					<input
						type="checkbox"
						checked={!style.hidden}
						disabled={style.locked}
						onChange={() => update({ hidden: !style.hidden })}
					/>{" "}
					{t("editor.visible")}
				</label>
				<label>
					<input
						type="checkbox"
						checked={style.locked}
						onChange={() => update({ locked: !style.locked })}
					/>{" "}
					{t("editor.locked")}
				</label>
			</div>
			<fieldset disabled={style.locked} className="min-w-0 space-y-3 disabled:opacity-50">
				{range("scale", 10, 400)}
				{range("x", -100, 100)}
				{range("y", -100, 100)}
				{range("opacity", 0, 100)}
				{(selected === "name" || selected === "caption") && (
					<>
						{color("color", baseColor)}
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
						<label>
							{t("editor.lineHeight")}
							<select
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
					</>
				)}
				{(selected === "avatar" || selected === "media") &&
					range("radius", 0, 50, "%", selected === "avatar" ? 50 : 3)}
				{range("outline", 0, 10, " px")}
				{color("outlineColor", "#000000")}
				{range("shadow", 0, 30, " px")}
				{color("shadowColor", "#000000")}
				{((surprise && selected === "name") || selected === "media") && (
					<details className="space-y-2">
						<summary className="cursor-pointer font-semibold">{t("editor.motion")}</summary>
						{surprise && (
							<>
								{range("enterMs", 0, 800, " ms", selected === "name" ? 320 : 160)}
								{range("delayMs", 0, 300, " ms")}
								{range("amplitude", 0, 100, "%", selected === "name" ? 16 : 98)}
							</>
						)}
						{selected === "media" && range("exitMs", 0, 800, " ms", DURATION.exit * 1000)}
					</details>
				)}
				<NbButton
					type="button"
					size="sm"
					variant="outline"
					onClick={() =>
						update({
							...defaultPartStyle,
							radius: undefined,
							enterMs: undefined,
							delayMs: undefined,
							amplitude: undefined,
							exitMs: undefined,
						})
					}
				>
					{t("editor.reset")}
				</NbButton>
			</fieldset>
		</div>
	);
}
