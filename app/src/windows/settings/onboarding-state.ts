import type { Settings } from "@/shared/types";

const ONBOARDING_DONE_KEY = "onboarding-done";

export function isFirstInstall(settings: Pick<Settings, "guildId">) {
	return !settings.guildId && localStorage.getItem(ONBOARDING_DONE_KEY) === null;
}

export function markOnboardingDone() {
	localStorage.setItem(ONBOARDING_DONE_KEY, "1");
}
