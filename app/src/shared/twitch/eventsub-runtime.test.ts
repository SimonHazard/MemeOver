import { expect, test } from "bun:test";
import type { TwitchAuth } from "./auth";
import { renewSavedAuth, startTwitchRuntime } from "./eventsub-runtime";
import type { TwitchStatus } from "./status";

class FakeSocket {
	onopen: WebSocket["onopen"] = null;
	onmessage: WebSocket["onmessage"] = null;
	onclose: WebSocket["onclose"] = null;
	onerror: WebSocket["onerror"] = null;
	closed = false;
	constructor(readonly url: string) {}
	close() {
		this.closed = true;
	}
	message(type: string, payload: unknown = {}, id: string = crypto.randomUUID()) {
		this.onmessage?.call(
			this as unknown as WebSocket,
			{
				data: JSON.stringify({
					metadata: {
						message_id: id,
						message_type: type,
						subscription_type: "channel.chat.message",
					},
					payload,
				}),
			} as MessageEvent<string>,
		);
	}
	welcome() {
		this.message("session_welcome", { session: { id: "session", keepalive_timeout_seconds: 30 } });
	}
}
async function flush() {
	for (let i = 0; i < 40; i++) await Promise.resolve();
}

function harness(
	options: {
		expiresAt?: number;
		response?: (
			url: string,
			init?: RequestInit,
		) => Promise<Response | undefined> | Response | undefined;
	} = {},
) {
	let time = 100;
	let stored: TwitchAuth | null = {
		accessToken: "access-original",
		refreshToken: "refresh-original",
		expiresAt: options.expiresAt ?? 14_400_100,
		userId: "123",
		login: "streamer",
		scopes: ["user:read:chat", "channel:read:redemptions"],
	};
	const sockets: FakeSocket[] = [];
	const statuses: TwitchStatus[] = [];
	const notifications: unknown[] = [];
	let accountClears = 0;
	const calls: string[] = [];
	const saves: TwitchAuth[] = [];
	const timers: { callback: () => void; delay: number; active: boolean }[] = [];
	const intervals = new Map<number, () => void>();
	const deps = {
		clientId: "client",
		now: () => time,
		fetch: (async (url, init) => {
			const path = String(url);
			calls.push(path);
			const custom = await options.response?.(path, init);
			if (custom) return custom;
			if (path.endsWith("/validate"))
				return Response.json({
					client_id: "client",
					user_id: "123",
					login: "streamer",
					scopes: ["user:read:chat", "channel:read:redemptions"],
					expires_in: 14_400,
				});
			if (path.endsWith("/token"))
				return Response.json({
					access_token: "access-new",
					refresh_token: "refresh-new",
					expires_in: 14_400,
					scope: ["user:read:chat", "channel:read:redemptions"],
				});
			return new Response(null, { status: 202 });
		}) as typeof fetch,
		createSocket: (url: string) => {
			const socket = new FakeSocket(url);
			sockets.push(socket);
			return socket as unknown as WebSocket;
		},
		loadAuth: async () => stored,
		saveAuth: async (auth: TwitchAuth, previous: TwitchAuth) => {
			if (stored?.refreshToken !== previous.refreshToken) return false;
			saves.push(auth);
			stored = auth;
			return true;
		},
		clearAuth: async (previous: TwitchAuth) => {
			if (stored?.refreshToken !== previous.refreshToken) return false;
			stored = null;
			return true;
		},
		onStatus: (status: TwitchStatus) => {
			statuses.push(status);
		},
		onAccountCleared: () => {
			accountClears++;
		},
		onNotification: (_type: string, event: unknown) => {
			notifications.push(event);
		},
		reconnectDelay: () => 1000,
		later: (callback: () => void, delay: number) => {
			const timer = { callback, delay, active: true };
			timers.push(timer);
			return () => {
				timer.active = false;
			};
		},
		every: (callback: () => void, delay: number) => {
			intervals.set(delay, callback);
			return () => {
				intervals.delete(delay);
			};
		},
	};
	return {
		deps,
		sockets,
		statuses,
		calls,
		saves,
		notifications,
		intervals,
		stored: () => stored,
		accountClears: () => accountClears,
		setStored: (auth: TwitchAuth | null) => {
			stored = auth;
		},
		setTime: (value: number) => {
			time = value;
		},
		pendingRetries: () => timers.filter((timer) => timer.active && timer.delay === 1000),
		pendingRechecks: () => timers.filter((timer) => timer.active && timer.delay === 60_000),
		fire: (delay: number) => {
			for (const timer of timers.filter((timer) => timer.active && timer.delay === delay)) {
				timer.active = false;
				timer.callback();
			}
		},
	};
}

test("subscribes in parallel, publishes connected status, cleans all resources", async () => {
	const h = harness();
	const runtime = startTwitchRuntime(h.deps);
	await flush();
	expect(h.sockets).toHaveLength(1);
	h.sockets[0].welcome();
	await flush();
	expect(h.calls.filter((url) => url.endsWith("/eventsub/subscriptions"))).toHaveLength(6);
	expect(h.statuses[h.statuses.length - 1]).toBe("connected");
	runtime.stop();
	expect(h.sockets[0].closed).toBe(true);
	expect(h.intervals.size).toBe(0);
});

test("error followed by close schedules a single reconnect", async () => {
	const h = harness();
	const runtime = startTwitchRuntime(h.deps);
	await flush();
	const handler = h.sockets[0].onerror;
	handler?.call(h.sockets[0] as unknown as WebSocket, new Event("error"));
	handler?.call(h.sockets[0] as unknown as WebSocket, new Event("close"));
	expect(h.pendingRetries()).toHaveLength(1);
	runtime.stop();
});

test("handover keeps the old socket until welcome and deduplicates across both", async () => {
	const h = harness();
	const runtime = startTwitchRuntime(h.deps);
	await flush();
	const old = h.sockets[0];
	old.welcome();
	await flush();
	old.message("notification", { event: { message: "one" } }, "shared-id");
	old.message("session_reconnect", {
		session: { reconnect_url: "wss://eventsub.wss.twitch.tv/ws?resume=1" },
	});
	expect(h.sockets).toHaveLength(2);
	expect(old.closed).toBe(false);
	const replacement = h.sockets[1];
	replacement.welcome();
	expect(old.closed).toBe(true);
	replacement.message("notification", { event: { message: "one" } }, "shared-id");
	expect(h.notifications).toHaveLength(1);
	expect(h.calls.filter((url) => url.endsWith("/eventsub/subscriptions"))).toHaveLength(6);
	runtime.stop();
});

test("single-use refresh is shared across remounts and saved before failing validation", async () => {
	let release: ((response: Response) => void) | undefined;
	const h = harness({
		expiresAt: 0,
		response: (url) => {
			if (url.endsWith("/token"))
				return new Promise<Response>((resolve) => {
					release = resolve;
				});
			if (url.endsWith("/validate")) throw new Error("offline");
			return new Response(null, { status: 202 });
		},
	});
	const first = startTwitchRuntime(h.deps);
	await flush();
	first.stop();
	const second = startTwitchRuntime(h.deps);
	await flush();
	expect(h.calls.filter((url) => url.endsWith("/token"))).toHaveLength(1);
	release?.(
		Response.json({
			access_token: "rotated",
			refresh_token: "rotated-refresh",
			expires_in: 14_400,
			scope: ["user:read:chat", "channel:read:redemptions"],
		}),
	);
	await flush();
	expect(h.saves).toHaveLength(1);
	expect(h.stored()?.refreshToken).toBe("rotated-refresh");
	expect(h.pendingRetries()).toHaveLength(1);
	second.stop();
});

test("disconnect while refresh is pending cannot restore the signed-out account", async () => {
	let release: ((response: Response) => void) | undefined;
	const h = harness({
		expiresAt: 0,
		response: (url) =>
			url.endsWith("/token")
				? new Promise<Response>((resolve) => {
						release = resolve;
					})
				: new Response(null, { status: 202 }),
	});
	const runtime = startTwitchRuntime(h.deps);
	await flush();
	h.setStored(null);
	const changed = runtime.authChanged();
	release?.(
		Response.json({
			access_token: "late",
			refresh_token: "late-refresh",
			expires_in: 14_400,
			scope: [],
		}),
	);
	await changed;
	await flush();
	expect(h.stored()).toBeNull();
	expect(h.sockets).toHaveLength(0);
	expect(h.saves).toHaveLength(0);
	runtime.stop();
});

test("a second unauthorized subscription stops after one refresh", async () => {
	const h = harness({
		response: (url) =>
			url.endsWith("/eventsub/subscriptions") ? new Response(null, { status: 401 }) : undefined,
	});
	const runtime = startTwitchRuntime(h.deps);
	await flush();
	h.sockets[0].welcome();
	await flush();
	expect(h.sockets).toHaveLength(2);
	h.sockets[1].welcome();
	await flush();
	expect(h.calls.filter((url) => url.endsWith("/token"))).toHaveLength(1);
	expect(h.statuses[h.statuses.length - 1]).toBe("reauth_required");
	expect(h.stored()).toBeNull();
	expect(h.pendingRetries()).toHaveLength(0);
	runtime.stop();
});

test("disconnect closes an active session immediately while hourly refresh is pending", async () => {
	let validates = 0;
	let release: ((response: Response) => void) | undefined;
	const h = harness({
		response: (url) => {
			if (url.endsWith("/validate") && ++validates === 2)
				return new Response(null, { status: 401 });
			if (url.endsWith("/token"))
				return new Promise<Response>((resolve) => {
					release = resolve;
				});
		},
	});
	const runtime = startTwitchRuntime(h.deps);
	await flush();
	h.sockets[0].welcome();
	await flush();
	h.intervals.get(3_600_000)?.();
	await flush();
	expect(release).toBeDefined();
	h.setStored(null);
	await runtime.authChanged();
	expect(h.accountClears()).toBe(1);
	expect(h.sockets[0].closed).toBe(true);
	expect(h.statuses[h.statuses.length - 1]).toBe("signed_out");
	release?.(
		Response.json({
			access_token: "late",
			refresh_token: "late-pair",
			expires_in: 14_400,
			scope: [],
		}),
	);
	await flush();
	expect(h.stored()).toBeNull();
	expect(h.sockets).toHaveLength(1);
	runtime.stop();
});

test("reopening settings can request the current connected status, and silence retries", async () => {
	const h = harness();
	const runtime = startTwitchRuntime(h.deps);
	await flush();
	h.sockets[0].welcome();
	await flush();
	const count = h.statuses.length;
	runtime.requestStatus();
	expect(h.statuses.slice(count)).toEqual(["connected"]);
	h.setTime(35_101);
	h.intervals.get(5_000)?.();
	expect(h.sockets[0].closed).toBe(true);
	expect(h.pendingRetries()).toHaveLength(1);
	runtime.stop();
});

test("hourly invalidation refreshes and reconnects, then late callbacks after stop do nothing", async () => {
	let validates = 0;
	const h = harness({
		response: (url) =>
			url.endsWith("/validate") && ++validates === 2
				? new Response(null, { status: 401 })
				: undefined,
	});
	const runtime = startTwitchRuntime(h.deps);
	await flush();
	h.sockets[0].welcome();
	await flush();
	h.intervals.get(3_600_000)?.();
	await flush();
	expect(h.calls.filter((url) => url.endsWith("/token"))).toHaveLength(1);
	expect(h.sockets).toHaveLength(2);
	const callback = h.sockets[1].onmessage;
	runtime.stop();
	callback?.call(
		h.sockets[1] as unknown as WebSocket,
		{
			data: JSON.stringify({
				metadata: {
					message_id: "late",
					message_type: "notification",
					subscription_type: "channel.chat.message",
				},
				payload: { event: {} },
			}),
		} as MessageEvent<string>,
	);
	expect(h.notifications).toHaveLength(0);
});

/** A connected runtime whose token service then answers with `validate` and `token`. */
async function connected(options: { expiresAt?: number } = {}) {
	const service: { validate?: () => Response | Promise<Response>; token?: () => Response } = {};
	const h = harness({
		...options,
		response: (url, init) => {
			if (url.endsWith("/token")) return service.token?.();
			if (!url.endsWith("/validate") || !service.validate) return undefined;
			return new Promise((resolve, reject) => {
				init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
				Promise.resolve(service.validate?.()).then(resolve, reject);
			});
		},
	});
	const runtime = startTwitchRuntime(h.deps);
	await flush();
	h.sockets[0].welcome();
	await flush();
	return {
		...h,
		runtime,
		service,
		validations: () => h.calls.filter((url) => url.endsWith("/validate")).length,
		renewals: () => h.calls.filter((url) => url.endsWith("/token")).length,
		hourly: async () => {
			h.intervals.get(3_600_000)?.();
			await flush();
		},
		recheck: async () => {
			h.fire(60_000);
			await flush();
		},
	};
}
const validToken = () =>
	Response.json({
		client_id: "client",
		user_id: "123",
		login: "streamer",
		scopes: ["user:read:chat", "channel:read:redemptions"],
		expires_in: 14_400,
	});
const unavailable = () => new Response(null, { status: 503 });
const rejected = () => new Response(null, { status: 401 });
const unanswered = () => new Promise<Response>(() => {});

for (const [name, validate, settle] of [
	["an error", unavailable, () => {}],
	["an unreadable answer", () => new Response("<html>"), () => {}],
	[
		"no network",
		() => {
			throw new Error("offline");
		},
		() => {},
	],
	["a timeout", unanswered, (h: { fire: (delay: number) => void }) => h.fire(8_000)],
] as const)
	test(`${name} during the token check keeps the live session and checks again`, async () => {
		const h = await connected();
		const statuses = h.statuses.length;
		h.service.validate = validate;
		await h.hourly();
		settle(h);
		await flush();
		expect(h.pendingRechecks()).toHaveLength(1);
		expect(h.pendingRetries()).toHaveLength(0);
		h.sockets[0].message("notification", { event: { message: "still here" } });
		expect(h.notifications).toEqual([{ message: "still here" }]);

		await h.recheck();
		settle(h);
		await flush();
		expect(h.pendingRechecks()).toHaveLength(1);

		h.service.validate = undefined;
		await h.recheck();
		expect(h.validations()).toBe(4);
		expect(h.pendingRechecks()).toHaveLength(0);
		expect(h.sockets).toHaveLength(1);
		expect(h.sockets[0].closed).toBe(false);
		expect(h.statuses).toHaveLength(statuses);
		h.runtime.stop();
	});

test("the hourly check and a recheck never overlap or pile up", async () => {
	const h = await connected();
	h.service.validate = unavailable;
	await h.hourly();
	await h.hourly();
	expect(h.validations()).toBe(3);
	expect(h.pendingRechecks()).toHaveLength(1);
	h.service.validate = unanswered;
	await h.recheck();
	await h.hourly();
	expect(h.validations()).toBe(4);
	expect(h.pendingRechecks()).toHaveLength(0);
	h.runtime.stop();
	await flush();
	expect(h.pendingRechecks()).toHaveLength(0);
});

test("a token rejected by a recheck is renewed, or signs out when Twitch refuses", async () => {
	for (const refused of [false, true]) {
		const h = await connected();
		h.service.validate = unavailable;
		await h.hourly();
		let checks = 0;
		h.service.validate = () => (++checks === 1 ? rejected() : validToken());
		if (refused) h.service.token = () => new Response(null, { status: 400 });
		await h.recheck();
		expect(h.renewals()).toBe(1);
		expect(h.sockets[0].closed).toBe(true);
		expect(h.pendingRechecks()).toHaveLength(0);
		expect(h.sockets).toHaveLength(refused ? 1 : 2);
		expect(h.stored()?.accessToken).toBe(refused ? undefined : "access-new");
		expect(h.statuses[h.statuses.length - 1]).toBe(refused ? "reauth_required" : "connecting");
		h.runtime.stop();
	}
});

test("a rejected or expiring token that cannot be renewed still reconnects", async () => {
	for (const expiring of [false, true]) {
		const h = await connected();
		if (expiring) h.setTime(14_400_100 - 5 * 60 * 1000);
		else h.service.validate = rejected;
		h.service.token = unavailable;
		await h.hourly();
		expect(h.renewals()).toBe(1);
		expect(h.sockets[0].closed).toBe(true);
		expect(h.pendingRetries()).toHaveLength(1);
		expect(h.pendingRechecks()).toHaveLength(0);
		h.runtime.stop();
	}
});

test("a renewed token that cannot be checked still reconnects", async () => {
	const h = await connected();
	let checks = 0;
	h.service.validate = () => (++checks === 1 ? rejected() : unavailable());
	await h.hourly();
	expect(h.saves).toHaveLength(1);
	expect(h.sockets[0].closed).toBe(true);
	expect(h.pendingRetries()).toHaveLength(1);
	expect(h.pendingRechecks()).toHaveLength(0);
	h.runtime.stop();
});

for (const [name, end] of [
	["stop", (h) => h.runtime.stop()],
	[
		"sign-out",
		(h) => {
			h.setStored(null);
			return h.runtime.authChanged();
		},
	],
	[
		"an account change",
		(h) => {
			const auth = h.stored();
			if (auth) h.setStored({ ...auth, accessToken: "other", refreshToken: "pair", userId: "9" });
			return h.runtime.authChanged();
		},
	],
	[
		"a dropped socket",
		(h) => h.sockets[0].onclose?.call(h.sockets[0] as never, new Event("close") as CloseEvent),
	],
	[
		"a revocation",
		(h) =>
			h.sockets[0].message("revocation", {
				subscription: { type: "channel.chat.message", status: "authorization_revoked" },
			}),
	],
] as [string, (h: Awaited<ReturnType<typeof connected>>) => unknown][])
	test(`${name} cancels the recheck, waiting or in flight`, async () => {
		for (const inFlight of [false, true]) {
			const h = await connected();
			h.service.validate = unavailable;
			await h.hourly();
			expect(h.pendingRechecks()).toHaveLength(1);
			if (inFlight) {
				h.service.validate = unanswered;
				await h.recheck();
			}
			h.service.validate = undefined;
			await end(h);
			await flush();
			expect(h.sockets[0].closed).toBe(true);
			expect(h.pendingRechecks()).toHaveLength(0);
			h.runtime.stop();
		}
	});

test("renews the saved token on request, once, even with events off", async () => {
	const h = harness({ expiresAt: 50 });
	await Promise.all([renewSavedAuth(h.deps, 50), renewSavedAuth(h.deps, 50)]);
	expect(h.stored()).toMatchObject({ accessToken: "access-new", refreshToken: "refresh-new" });
	expect(h.saves).toHaveLength(1);
	// A late request about the replaced token must not spend the new refresh token.
	await renewSavedAuth(h.deps, 50);
	expect(h.saves).toHaveLength(1);
	expect(h.sockets).toHaveLength(0);
});

for (const [name, response] of [
	["renew the token", (url: string) => url.endsWith("/token")],
	["accept a subscription", (url: string) => url.endsWith("/eventsub/subscriptions")],
] as const)
	test(`an account Twitch refuses to ${name} for is not reported as a sign-out`, async () => {
		const h = harness({
			expiresAt: name === "renew the token" ? 0 : undefined,
			response: (url) => (response(url) ? new Response(null, { status: 401 }) : undefined),
		});
		// As in the app, removing the saved account tells the runtime right away.
		const { clearAuth } = h.deps;
		h.deps.clearAuth = async (previous) => {
			const cleared = await clearAuth(previous);
			void runtime.authChanged();
			return cleared;
		};
		const runtime = startTwitchRuntime(h.deps);
		await flush();
		for (const socket of [0, 1]) {
			h.sockets[socket]?.welcome();
			await flush();
		}
		expect(h.stored()).toBeNull();
		expect(h.statuses[h.statuses.length - 1]).toBe("reauth_required");
		runtime.stop();
	});
