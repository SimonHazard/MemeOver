import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import type { TwitchAuth } from "./auth";

let saved: TwitchAuth | null = null;
const emitted: { name: string; payload: unknown }[] = [];
const listeners = new Map<string, (event: { payload: unknown }) => void>();
let overlayAnswers: () => boolean = () => true;
mock.module("./auth-store", () => ({ loadTwitchAuth: async () => saved }));
mock.module("@tauri-apps/api/event", () => ({
	listen: async (name: string, listener: (event: { payload: unknown }) => void) => {
		listeners.set(name, listener);
		return () => listeners.delete(name);
	},
	emit: async (name: string, payload: unknown) => {
		emitted.push({ name, payload });
		listeners.get("twitch-token-answer")?.({ payload: overlayAnswers() });
	},
}));
const { useAppStore } = await import("../store");
const { loadAccountRewards } = await import("./account-rewards");

const realFetch = globalThis.fetch;
const tokensTried: string[] = [];
beforeEach(() => {
	saved = {
		accessToken: "old",
		refreshToken: "refresh",
		expiresAt: 1_000,
		userId: "123",
		login: "streamer",
		scopes: [],
	};
	emitted.length = tokensTried.length = 0;
	overlayAnswers = () => {
		if (saved) saved = { ...saved, accessToken: "new", expiresAt: 2_000 };
		return true;
	};
	useAppStore.setState({ overlayHealth: "alive" });
	globalThis.fetch = (async (_url, init) => {
		const token = new Headers(init?.headers).get("Authorization") ?? "";
		tokensTried.push(token);
		return token === "Bearer new"
			? Response.json({ data: [] })
			: new Response(null, { status: 401 });
	}) as typeof fetch;
});
afterEach(() => {
	globalThis.fetch = realFetch;
});
const load = () => loadAccountRewards("123", new AbortController().signal);

test("an expired token is renewed by the overlay and the rewards load", async () => {
	expect(await load()).toEqual({ status: "ok", rewards: [] });
	expect(emitted).toEqual([{ name: "twitch-token-request", payload: { expiresAt: 1_000 } }]);
	expect(tokensTried).toEqual(["Bearer old", "Bearer new"]);
	expect(listeners.size).toBe(0);
});

test("a failed renewal asks to try again, not to reconnect the account", async () => {
	overlayAnswers = () => false;
	expect(await load()).toEqual({ status: "failed" });
});

test("a closed overlay is named, and nothing waits for its answer", async () => {
	useAppStore.setState({ overlayHealth: "closed" });
	expect(await load()).toEqual({ status: "overlay_closed" });
	expect(emitted).toEqual([]);
});

test("an account Twitch still refuses after a renewal has to reconnect", async () => {
	overlayAnswers = () => true;
	expect(await load()).toEqual({ status: "unauthorized" });
	expect(tokensTried).toHaveLength(2);
});
