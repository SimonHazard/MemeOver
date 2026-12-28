import { expect, test } from "bun:test";
import { extractDefaults } from "../windows/settings/components/overlay-form/schema";
import { pickOverlayProfileSettings } from "./profile-settings";
import { DEFAULT_SETTINGS } from "./types";

// Profiles normalize what they hold: a default out of its range would come back changed.
test("the form starts from every display setting, with defaults inside their range", () => {
	expect(extractDefaults(DEFAULT_SETTINGS)).toEqual(pickOverlayProfileSettings(DEFAULT_SETTINGS));
});
