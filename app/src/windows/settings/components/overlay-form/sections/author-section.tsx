import { useTranslation } from "react-i18next";
import { AUTHOR_STYLES, STYLE_RANGES } from "@/shared/overlay-style";
import {
	ChoiceField,
	ColorField,
	FieldGroup,
	SliderField,
	SwitchField,
} from "../components/fields";
import { OverlaySection } from "../components/overlay-section";
import { useOverlayFormContext } from "../form-hook";

export function AuthorSection() {
	const form = useOverlayFormContext();
	const { t } = useTranslation();
	return (
		<OverlaySection name="author">
			<form.Field name="authorStyle">
				{(field) => (
					<ChoiceField
						label={t("display.author_style")}
						value={field.state.value}
						onChange={field.handleChange}
						options={AUTHOR_STYLES.map((value) => ({
							value,
							label: t(`display.author_style_${value}`),
						}))}
						hint={t(`display.author_style_${field.state.value}_hint`)}
					/>
				)}
			</form.Field>
			<form.Subscribe selector={(s) => s.values.authorStyle === "badge"}>
				{(badge) =>
					badge && (
						<>
							<ColorField
								name="badgeColor"
								label={t("display.badge_color")}
								needs={{ name: "badgeOpacity", label: t("display.badge_opacity") }}
							/>
							<SliderField
								name="badgeOpacity"
								label={t("display.badge_opacity")}
								range={STYLE_RANGES.badgeOpacity}
							/>
						</>
					)
				}
			</form.Subscribe>

			<FieldGroup title={t("display.name_group")}>
				<SwitchField name="nameVisible" label={t("display.name_visible")} />
				<form.Subscribe selector={(s) => s.values.nameVisible}>
					{(visible) =>
						visible && (
							<>
								<SliderField
									name="nameSize"
									label={t("display.name_size")}
									range={STYLE_RANGES.nameSize}
								/>
								<ColorField name="nameColor" label={t("display.name_color")} />
								<SliderField
									name="nameOutline"
									label={t("display.name_outline")}
									range={STYLE_RANGES.nameOutline}
								/>
								<ColorField
									name="nameOutlineColor"
									label={t("display.name_outline_color")}
									needs={{ name: "nameOutline", label: t("display.name_outline") }}
								/>
								<SwitchField name="nameUppercase" label={t("display.name_uppercase")} />
							</>
						)
					}
				</form.Subscribe>
			</FieldGroup>

			<FieldGroup title={t("display.avatar_group")}>
				<SwitchField name="avatarVisible" label={t("display.avatar_visible")} />
				<form.Subscribe selector={(s) => s.values.avatarVisible}>
					{(visible) =>
						visible && (
							<>
								<SliderField
									name="avatarSize"
									label={t("display.avatar_size")}
									range={STYLE_RANGES.avatarSize}
								/>
								<SliderField
									name="haloSize"
									label={t("display.halo_size")}
									range={STYLE_RANGES.haloSize}
								/>
								<ColorField
									name="haloColor"
									label={t("display.halo_color")}
									needs={{ name: "haloSize", label: t("display.halo_size") }}
								/>
								<SliderField
									name="ringWidth"
									label={t("display.ring_width")}
									range={STYLE_RANGES.ringWidth}
								/>
								<ColorField
									name="ringColor"
									label={t("display.ring_color")}
									needs={{ name: "ringWidth", label: t("display.ring_width") }}
								/>
							</>
						)
					}
				</form.Subscribe>
			</FieldGroup>
		</OverlaySection>
	);
}
