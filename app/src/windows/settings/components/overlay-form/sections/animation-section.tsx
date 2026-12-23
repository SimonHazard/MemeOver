import { useReducedMotion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { changeEntrance, ENTRANCES, STYLE_RANGES } from "@/shared/overlay-style";
import { ChoiceField, FieldGroup, SliderField, SwitchField } from "../components/fields";
import { OverlaySection } from "../components/overlay-section";
import { useOverlayFormContext } from "../form-hook";

export function AnimationSection() {
	const form = useOverlayFormContext();
	const { t } = useTranslation();
	const reduced = useReducedMotion();
	return (
		<OverlaySection name="animation">
			{reduced && (
				<p className="text-xs text-muted-foreground">{t("display.reduced_motion_hint")}</p>
			)}
			<form.Field name="entrance">
				{(field) => (
					<ChoiceField
						label={t("display.entrance")}
						value={field.state.value}
						onChange={(entrance) => {
							const next = changeEntrance(form.state.values, entrance);
							form.setFieldValue("entranceMs", next.entranceMs);
							form.setFieldValue("entranceScale", next.entranceScale);
							field.handleChange(entrance);
						}}
						options={ENTRANCES.map((value) => ({ value, label: t(`display.entrance_${value}`) }))}
						hint={t(`display.entrance_${field.state.value}_hint`)}
					/>
				)}
			</form.Field>
			<form.Subscribe selector={(s) => s.values.entrance}>
				{(entrance) => (
					<>
						{entrance !== "none" && (
							<SliderField
								name="entranceMs"
								label={t("display.entrance_duration")}
								range={STYLE_RANGES.entranceMs}
							/>
						)}
						{(entrance === "surge" || entrance === "bounce") && (
							<SliderField
								name="entranceScale"
								label={t("display.entrance_scale")}
								hint={t("display.entrance_scale_hint")}
								range={STYLE_RANGES.entranceScale}
							/>
						)}
					</>
				)}
			</form.Subscribe>
			<SliderField name="exitMs" label={t("display.exit_duration")} range={STYLE_RANGES.exitMs} />

			<form.Subscribe selector={(s) => s.values.nameVisible}>
				{(visible) =>
					visible && (
						<FieldGroup title={t("display.wave_group")}>
							<SwitchField
								name="nameWave"
								label={t("display.wave_enabled")}
								hint={t("display.wave_enabled_hint")}
							/>
							<form.Subscribe selector={(s) => s.values.nameWave}>
								{(wave) =>
									wave && (
										<>
											<SliderField
												name="waveMs"
												label={t("display.wave_duration")}
												range={STYLE_RANGES.waveMs}
											/>
											<SliderField
												name="waveHeight"
												label={t("display.wave_height")}
												range={STYLE_RANGES.waveHeight}
											/>
											<SliderField
												name="waveDelay"
												label={t("display.wave_delay")}
												range={STYLE_RANGES.waveDelay}
											/>
										</>
									)
								}
							</form.Subscribe>
						</FieldGroup>
					)
				}
			</form.Subscribe>
		</OverlaySection>
	);
}
