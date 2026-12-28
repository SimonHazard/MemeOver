import { OVERLAY_PROFILE_FIELDS, type OverlayProfileSettings, type Settings } from "@/shared/types";

export type OverlaySettingsValues = OverlayProfileSettings;

export function extractDefaults(settings: Settings): OverlaySettingsValues {
	return OVERLAY_PROFILE_FIELDS.reduce((values, key) => {
		values[key] = settings[key] as never;
		return values;
	}, {} as OverlaySettingsValues);
}
