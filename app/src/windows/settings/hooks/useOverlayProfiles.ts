import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
	BEFORE_SURPRISE_PROFILE_ID,
	SURPRISE_PROFILE_ID,
	withBuiltInProfiles,
} from "@/shared/built-in-profiles";
import { loadOverlayProfiles } from "@/shared/profiles";

/** The two MemeOver profiles, then the user's own. Those MemeOver creates have a localized name. */
export function useOverlayProfiles() {
	const { t } = useTranslation();
	const { data = [], isLoading } = useQuery({
		queryKey: ["overlayProfiles"],
		queryFn: loadOverlayProfiles,
	});
	const names: Record<string, string> = {
		[SURPRISE_PROFILE_ID]: t("display.surprise"),
		[BEFORE_SURPRISE_PROFILE_ID]: t("display.profile_before_surprise"),
	};
	const [surprise, classic, ...own] = withBuiltInProfiles(data).map((profile) => ({
		...profile,
		name: names[profile.id] ?? profile.name,
	}));
	return { surprise, classic, own, isLoading };
}
