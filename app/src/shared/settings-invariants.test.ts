import { expect, test } from "bun:test";
import {
	extractDefaults,
	OverlaySettingsSchema,
} from "../windows/settings/components/overlay-form/schema";
import { pickOverlayProfileSettings } from "./profile-settings";
import { DEFAULT_SETTINGS, OVERLAY_PROFILE_FIELDS } from "./types";

// Update Settings, defaults/profile fields, form schema and extractDefaults together.
test("all display settings agree across the four places", () => {
	expect(Object.keys(OverlaySettingsSchema.shape).sort()).toEqual(
		[...OVERLAY_PROFILE_FIELDS].sort(),
	);
	expect(extractDefaults(DEFAULT_SETTINGS)).toEqual(pickOverlayProfileSettings(DEFAULT_SETTINGS));
	expect(OverlaySettingsSchema.safeParse(extractDefaults(DEFAULT_SETTINGS)).success).toBe(true);
});
