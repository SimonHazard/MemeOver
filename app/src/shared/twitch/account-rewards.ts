import { emit, listen } from "@tauri-apps/api/event";
import { useAppStore } from "../store";
import type { TwitchAuth } from "./auth";
import { loadTwitchAuth } from "./auth-store";
import { TWITCH_CLIENT_ID } from "./config";
import { listRewards, type RewardsResult } from "./helix";

export type AccountRewards = RewardsResult | { status: "overlay_closed" };

/** Longer than the overlay's own request to Twitch, so its answer always comes first. */
const RENEWAL_TIMEOUT_MS = 20_000;

export async function loadAccountRewards(
	userId: string,
	signal: AbortSignal,
): Promise<AccountRewards> {
	const auth = await loadTwitchAuth();
	if (auth?.userId !== userId) return { status: "unauthorized" };
	const result = await listWith(auth, signal);
	if (result.status !== "unauthorized") return result;

	// Twitch tokens last about four hours, and nothing renews them while its events are off.
	const renewal = await requestRenewal(auth, signal);
	if (renewal !== "renewed") return { status: renewal };
	const renewed = await loadTwitchAuth();
	if (renewed?.userId !== userId) return { status: "unauthorized" };
	return listWith(renewed, signal);
}

function listWith(auth: TwitchAuth, signal: AbortSignal): Promise<RewardsResult> {
	return listRewards(
		{ fetch, clientId: TWITCH_CLIENT_ID, accessToken: auth.accessToken, signal },
		auth.userId,
	);
}

/** Only the overlay window may spend the single-use refresh token (see auth-store.ts). */
async function requestRenewal(
	auth: TwitchAuth,
	signal: AbortSignal,
): Promise<"renewed" | "failed" | "overlay_closed"> {
	if (useAppStore.getState().overlayHealth === "closed") return "overlay_closed";
	const answer = Promise.withResolvers<boolean>();
	const giveUp = () => answer.resolve(false);
	const unlisten = await listen<boolean>("twitch-token-answer", ({ payload }) =>
		answer.resolve(payload),
	);
	const timer = setTimeout(giveUp, RENEWAL_TIMEOUT_MS);
	signal.addEventListener("abort", giveUp, { once: true });
	try {
		await emit("twitch-token-request", { expiresAt: auth.expiresAt });
		return (await answer.promise) ? "renewed" : "failed";
	} finally {
		clearTimeout(timer);
		signal.removeEventListener("abort", giveUp);
		unlisten();
	}
}
