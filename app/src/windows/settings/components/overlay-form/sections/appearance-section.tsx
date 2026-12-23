import {
	NbAccordion,
	NbAccordionContent,
	NbAccordionItem,
	NbAccordionTrigger,
} from "@memeover/ui/components/branded/nb-accordion";
import { useTranslation } from "react-i18next";
import { STYLE_RANGES } from "@/shared/overlay-style";
import { ColorField, SliderField, SwitchField } from "../components/fields";
import { OverlaySection } from "../components/overlay-section";
import { useOverlayFormContext } from "../form-hook";

export function AppearanceSection() {
	const form = useOverlayFormContext();
	const { t } = useTranslation();

	return (
		<OverlaySection name="appearance">
			<SliderField
				name="mediaOpacity"
				label={t("display.opacity")}
				hint={t("display.opacity_hint")}
				range={[0, 100, 1, "%"]}
			/>
			<SliderField
				name="mediaRadius"
				label={t("display.media_radius")}
				range={STYLE_RANGES.mediaRadius}
			/>
			<SwitchField
				name="bgEnabled"
				label={t("display.bg_enabled")}
				hint={t("display.bg_enabled_hint")}
			/>
			<form.Subscribe selector={(s) => s.values.bgEnabled}>
				{(bgEnabled) =>
					bgEnabled ? (
						<NbAccordion multiple>
							<NbAccordionItem value="background">
								<NbAccordionTrigger>{t("display.customize_background")}</NbAccordionTrigger>
								<NbAccordionContent>
									<ColorField name="bgColor" label={t("display.bg_color")} />
									<SliderField
										name="bgOpacity"
										label={t("display.bg_opacity")}
										range={[0, 100, 1, "%"]}
									/>
									<SliderField
										name="bgPadding"
										label={t("display.bg_padding")}
										range={[0, 100, 1, "px"]}
									/>
									<SliderField
										name="bgBorderRadius"
										label={t("display.bg_border_radius")}
										range={[0, 30, 1, "px"]}
									/>
								</NbAccordionContent>
							</NbAccordionItem>
							<NbAccordionItem value="border">
								<NbAccordionTrigger>{t("display.customize_border")}</NbAccordionTrigger>
								<NbAccordionContent>
									<ColorField name="bgBorderColor" label={t("display.bg_border_color")} />
									<SliderField
										name="bgBorderWidth"
										label={t("display.bg_border_width")}
										range={[0, 20, 1, "px"]}
									/>
									<SliderField
										name="bgBorderOpacity"
										label={t("display.bg_border_opacity")}
										range={[0, 100, 1, "%"]}
									/>
								</NbAccordionContent>
							</NbAccordionItem>
						</NbAccordion>
					) : null
				}
			</form.Subscribe>
		</OverlaySection>
	);
}
