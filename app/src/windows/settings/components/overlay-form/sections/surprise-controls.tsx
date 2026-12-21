import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { NbSwitch } from "@memeover/ui/components/branded/nb-switch";
import { Slider } from "@memeover/ui/components/ui/slider";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { defaultSurpriseStyle, surpriseRanges } from "@/shared/surprise-style";
import { ColorPicker } from "../../color-picker";
import { useOverlayFormContext } from "../form-hook";

const groups = [
	["entrance", "zoomMs", "delayMs", "startScale", "corners"],
	["author", "name", "caps", "nameSize", "nameColor", "waveMs", "staggerMs", "waveHeight"],
	["portrait", "avatar", "avatarSize", "ringWidth", "ringColor", "glow"],
	["lettering", "caption", "captionScale", "outline", "outlineColor"],
] as const;

export function SurpriseControls() {
	const { t } = useTranslation();
	const form = useOverlayFormContext();
	const [expanded, setExpanded] = useState(false);
	return (
		<form.Field name="surpriseStyle">
			{(field) => {
				const style = field.state.value;
				return (
					<div className="space-y-3">
						<NbButton
							type="button"
							size="sm"
							variant="outline"
							aria-expanded={expanded}
							onClick={() => setExpanded(!expanded)}
						>
							{t("surprise.customize")}
							<ChevronDown className="size-4 disclosure-chevron" />
						</NbButton>
						{expanded && (
							<>
								{groups.map(([group, ...keys]) => (
									<fieldset key={group} className="space-y-3 border-t border-border pt-3">
										<legend className="pr-3 text-xs font-display">{t(`surprise.${group}`)}</legend>
										{keys.map((key) => {
											const label = t(`surprise.${key}`);
											const value = style[key];
											function change(next: string | boolean | number) {
												field.handleChange({ ...style, [key]: next });
											}
											if (typeof value === "boolean")
												return (
													<div key={key} className="flex items-center justify-between text-sm">
														{label}
														<NbSwitch aria-label={label} checked={value} onCheckedChange={change} />
													</div>
												);
											if (typeof value === "string")
												return (
													<fieldset key={key} className="space-y-2 text-sm">
														<legend>{label}</legend>
														<ColorPicker
															value={value}
															onChange={change}
															onReset={() => change(defaultSurpriseStyle[key])}
														/>
													</fieldset>
												);
											const [min, max, step, , unit] =
												surpriseRanges[key as keyof typeof surpriseRanges];
											return (
												<div key={key} className="space-y-2">
													<div className="flex justify-between gap-2 text-sm">
														<span>{label}</span>
														<span className="tabular-nums text-muted-foreground">
															{value} {unit}
														</span>
													</div>
													<Slider
														aria-label={label}
														min={min}
														max={max}
														step={step}
														value={value}
														onValueChange={(v) => change(v ?? value)}
													/>
												</div>
											);
										})}
									</fieldset>
								))}
								<NbButton
									type="button"
									size="sm"
									variant="outline"
									onClick={() => field.handleChange(defaultSurpriseStyle)}
								>
									{t("surprise.reset")}
								</NbButton>
							</>
						)}
					</div>
				);
			}}
		</form.Field>
	);
}
