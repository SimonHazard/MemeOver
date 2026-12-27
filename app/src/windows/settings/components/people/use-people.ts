import { PEOPLE_FEATURE } from "@memeover/shared";
import type { PeopleState } from "@/shared/people";
import { useAppStore } from "@/shared/store";
import { DEFAULT_WS_URL } from "@/shared/types";

const LOADING: PeopleState = { status: "loading" };

/** Who is connected, or `null` when this bot cannot tell: self-hosted, offline or not updated yet. */
export function usePeople(wsUrl: string | undefined): PeopleState | null {
	const offered = useAppStore(
		(s) => s.wsStatus === "connected" && s.serverFeatures.includes(PEOPLE_FEATURE),
	);
	const people = useAppStore((s) => s.people);
	// A window that just opened waits for the overlay to answer.
	return offered && wsUrl === DEFAULT_WS_URL ? (people ?? LOADING) : null;
}
