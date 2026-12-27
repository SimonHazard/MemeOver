import { expect, spyOn, test } from "bun:test";
import { DiscordAPIError, HTTPError } from "discord.js";
import { Cause, Effect, Exit, Fiber, ManagedRuntime } from "effect";
import { TestClock } from "effect/testing";
import {
	type BotLifecycleSteps,
	BotStartError,
	createShutdownDeadline,
	lifecycleExitCode,
	runBot,
	SHUTDOWN_TIMEOUT_MS,
} from "./lifecycle";

function gate() {
	let resolve: () => void = () => {};
	const promise = new Promise<void>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

function fixture() {
	const events: string[] = [];
	const failures: Array<{ event: string; error: unknown; message: string }> = [];
	const registered = gate();
	const steps: BotLifecycleSteps = {
		listen: () => {
			events.push("listen");
			return () => {
				events.push("stop");
			};
		},
		rearmPauses: () => {
			events.push("rearm");
		},
		loginDiscord: async () => {
			events.push("login");
		},
		registerCommands: async () => {
			events.push("register");
			registered.resolve();
		},
		destroyDiscord: () => {
			events.push("destroy");
		},
		flushRegistry: () => {
			events.push("flush");
		},
		notifyClientsOfShutdown: () => {
			events.push("notify");
		},
		disposeRuntime: () => {
			events.push("dispose");
		},
		beginShutdown: () => {
			events.push("deadline");
		},
		logFailure: (event, error, message) => {
			events.push(event);
			failures.push({ event, error, message });
		},
	};
	return { steps, events, failures, registered };
}

const startup = ["listen", "rearm", "login", "register"];
const cleanup = ["notify", "flush", "destroy", "stop", "dispose"];

test("startup order and repeated interruption release resources once in reverse order", async () => {
	const f = fixture();
	const fiber = Effect.runFork(runBot(f.steps));
	await f.registered.promise;
	expect(f.events).toEqual(startup);
	fiber.interruptUnsafe();
	fiber.interruptUnsafe();
	const exit = await Effect.runPromise(Fiber.await(fiber));
	expect(f.events).toEqual([...startup, ...cleanup]);
	expect(lifecycleExitCode(exit)).toBe(0);
	expect(f.failures).toEqual([]);
});

for (const phase of ["login", "register"] as const) {
	test(`${phase} failure is logged before complete cleanup and exits with failure`, async () => {
		const f = fixture();
		const error = new Error(`${phase} fixture failure`);
		const action = async () => {
			f.events.push(phase);
			throw error;
		};
		if (phase === "login") f.steps.loginDiscord = action;
		else f.steps.registerCommands = action;
		const exit = await Effect.runPromiseExit(runBot(f.steps));
		expect(f.events).toEqual([
			...startup.slice(0, phase === "login" ? 3 : 4),
			"bot_start_failed",
			"deadline",
			...cleanup,
		]);
		expect(f.failures).toEqual([{ event: "bot_start_failed", error, message: error.message }]);
		expect(lifecycleExitCode(exit)).toBe(1);
		expect(Exit.isFailure(exit) && Cause.squash(exit.cause)).toBeInstanceOf(BotStartError);
	});
}

function registerFixture(outcomes: Array<Error | "hang" | undefined>) {
	const f = fixture();
	const runtime = ManagedRuntime.make(TestClock.layer());
	const attempts: number[] = [];
	let elapsed = 0;
	f.steps.registerCommands = async () => {
		const outcome = outcomes[attempts.length];
		attempts.push(elapsed);
		if (outcome === "hang") await new Promise(() => {});
		if (outcome instanceof Error) throw outcome;
	};
	const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
	return {
		...f,
		attempts,
		async start() {
			const fiber = runtime.runFork(runBot(f.steps));
			await settle();
			return fiber;
		},
		async advance(seconds: number, step = 1) {
			for (let i = 0; i < seconds; i += step) {
				elapsed += step;
				await runtime.runPromise(TestClock.adjust(step * 1000));
				await settle();
			}
		},
		dispose: () => runtime.dispose(),
	};
}

const commandsUrl = "https://discord.com/api/v10/applications/1/commands";
const unavailable = () =>
	new HTTPError(503, "Service Unavailable", "PUT", commandsUrl, { body: [], files: undefined });
const unreachable = () => Object.assign(new TypeError("getaddrinfo"), { code: "ENOTFOUND" });
const timedOut = () => new DOMException("The operation was aborted.", "AbortError");

test("a Discord outage during command registration is retried less and less often, without a restart", async () => {
	const f = registerFixture([
		unavailable(),
		unreachable(),
		timedOut(),
		...Array.from({ length: 5 }, unavailable),
		undefined,
	]);
	const fiber = await f.start();
	try {
		await f.advance(2000, 5);
		expect(f.attempts).toEqual([0, 5, 15, 35, 75, 155, 315, 615, 915]);
		expect(f.failures.map(({ event }) => event)).toEqual(Array(8).fill("commands_register_retry"));
		expect(f.events).not.toContain("destroy");
		await Effect.runPromise(Fiber.interrupt(fiber));
		expect(f.events.slice(-cleanup.length)).toEqual(cleanup);
	} finally {
		await f.dispose();
	}
});

test("a refused registration stops the bot, even after an outage", async () => {
	const refused = new DiscordAPIError(
		{ message: "401: Unauthorized", code: 0 },
		0,
		401,
		"PUT",
		commandsUrl,
		{ body: [], files: undefined },
	);
	for (const outcomes of [[refused], [unavailable(), refused]]) {
		const f = registerFixture(outcomes);
		const fiber = await f.start();
		try {
			await f.advance(5);
			const exit = await Effect.runPromise(Fiber.await(fiber));
			expect(f.attempts).toHaveLength(outcomes.length);
			expect(f.failures.slice(-1)).toEqual([
				{ event: "bot_start_failed", error: refused, message: refused.message },
			]);
			expect(f.events.slice(-cleanup.length)).toEqual(cleanup);
			expect(lifecycleExitCode(exit)).toBe(1);
		} finally {
			await f.dispose();
		}
	}
});

for (const [phase, outcomes] of [
	["wait before a retry", [unavailable()]],
	["pending retry", [unavailable(), "hang"]],
] as const) {
	test(`shutdown during a ${phase} is immediate and clean`, async () => {
		const f = registerFixture([...outcomes]);
		const fiber = await f.start();
		try {
			await f.advance(outcomes.length === 1 ? 4 : 5);
			fiber.interruptUnsafe();
			const exit = await Effect.runPromise(Fiber.await(fiber));
			expect(lifecycleExitCode(exit)).toBe(0);
			expect(f.events.slice(-cleanup.length)).toEqual(cleanup);
			await f.advance(60);
			expect(f.attempts).toHaveLength(outcomes.length);
		} finally {
			await f.dispose();
		}
	});
}

test("listen failure releases only the runtime and never calls an unacquired stop", async () => {
	const f = fixture();
	f.steps.listen = () => {
		f.events.push("listen");
		throw new Error("bind failed");
	};
	const exit = await Effect.runPromiseExit(runBot(f.steps));
	expect(f.events).toEqual(["listen", "bot_start_failed", "deadline", "dispose"]);
	expect(lifecycleExitCode(exit)).toBe(1);
});

test("synchronous rearm failure still releases all resources protected before startup", async () => {
	const f = fixture();
	f.steps.rearmPauses = () => {
		f.events.push("rearm");
		throw new Error("write failed");
	};
	const exit = await Effect.runPromiseExit(runBot(f.steps));
	expect(f.events).toEqual(["listen", "rearm", "bot_start_failed", "deadline", ...cleanup]);
	expect(lifecycleExitCode(exit)).toBe(1);
});

test("signal during pending login destroys the partially initialized client", async () => {
	const f = fixture();
	const loginStarted = gate();
	const loginFinished = gate();
	f.steps.loginDiscord = () => {
		f.events.push("login");
		loginStarted.resolve();
		return loginFinished.promise;
	};
	const fiber = Effect.runFork(runBot(f.steps));
	await loginStarted.promise;
	fiber.interruptUnsafe();
	const exit = await Effect.runPromise(Fiber.await(fiber));
	expect(f.events).toEqual(["listen", "rearm", "login", ...cleanup]);
	expect(lifecycleExitCode(exit)).toBe(0);
});

const releases = [
	[
		"notifyClientsOfShutdown",
		"notify",
		"shutdown_notify_failed",
		"Failed to notify clients during shutdown",
	],
	["flushRegistry", "flush", "shutdown_flush_failed", "Failed to flush registry during shutdown"],
	["destroyDiscord", "destroy", "shutdown_discord_failed", "Failed to destroy Discord client"],
	["listen", "stop", "shutdown_stop_failed", "Failed to stop server during shutdown"],
	["disposeRuntime", "dispose", "shutdown_runtime_failed", "Failed to dispose Effect runtime"],
] as const;

for (const [key, event, logEvent, message] of releases) {
	test(`${event} failure is logged and does not skip another finalizer`, async () => {
		const f = fixture();
		const error = new Error(`${event} failure`);
		const action = () => {
			f.events.push(event);
			return Promise.reject(error);
		};
		if (key === "listen")
			f.steps.listen = () => {
				f.events.push("listen");
				return action;
			};
		else f.steps[key] = action;
		const fiber = Effect.runFork(runBot(f.steps));
		await f.registered.promise;
		await Effect.runPromise(Fiber.interrupt(fiber));
		expect(f.events.filter((item) => !item.startsWith("shutdown_"))).toEqual([
			...startup,
			...cleanup,
		]);
		expect(f.failures).toEqual([{ event: logEvent, error, message }]);
	});
}

test("exit classification preserves failures and defects combined with interruption", () => {
	expect(lifecycleExitCode(Exit.succeed(undefined))).toBe(0);
	expect(lifecycleExitCode(Exit.interrupt())).toBe(0);
	expect(lifecycleExitCode(Exit.fail("startup"))).toBe(1);
	expect(lifecycleExitCode(Exit.die("defect"))).toBe(1);
	expect(
		lifecycleExitCode(Exit.failCause(Cause.combine(Cause.fail("startup"), Cause.interrupt()))),
	).toBe(1);
	expect(
		lifecycleExitCode(Exit.failCause(Cause.combine(Cause.die("defect"), Cause.interrupt()))),
	).toBe(1);
});

test("a shutdown request while a startup failure is being handled cannot turn it into success", async () => {
	const f = fixture();
	f.steps.loginDiscord = async () => {
		throw new Error("startup failed before shutdown");
	};
	let fiber: Fiber.Fiber<never, BotStartError>;
	f.steps.beginShutdown = () => {
		fiber.interruptUnsafe();
	};
	fiber = Effect.runFork(runBot(f.steps));
	const exit = await Effect.runPromise(Fiber.await(fiber));
	expect(lifecycleExitCode(exit)).toBe(1);
	expect(f.failures[0]?.event).toBe("bot_start_failed");
	expect(f.events.slice(-cleanup.length)).toEqual(cleanup);
});

function fakeDeadline() {
	let time = 0;
	let scheduled: { at: number; callback: () => void } | undefined;
	let unrefs = 0;
	let schedules = 0;
	const timer = {
		unref: () => {
			unrefs++;
		},
	} as ReturnType<typeof setTimeout>;
	// Narrow the Node/Bun timer overload; the same global object is restored below.
	const timers: {
		setTimeout: (callback: () => void, delay?: number) => ReturnType<typeof setTimeout>;
		clearTimeout: (timer: ReturnType<typeof setTimeout>) => void;
	} = globalThis;
	const set = spyOn(timers, "setTimeout").mockImplementation((callback, delay) => {
		schedules++;
		scheduled = { at: time + (delay ?? 0), callback };
		return timer;
	});
	const clear = spyOn(timers, "clearTimeout").mockImplementation(() => {
		scheduled = undefined;
	});
	const exits: number[] = [];
	const deadline = createShutdownDeadline(() => {
		exits.push(1);
	});
	return {
		deadline,
		exits,
		counts: () => ({ schedules, unrefs }),
		advance(ms: number) {
			time += ms;
			if (scheduled && time >= scheduled.at) {
				const callback = scheduled.callback;
				scheduled = undefined;
				callback();
			}
		},
		restore() {
			set.mockRestore();
			clear.mockRestore();
		},
	};
}

test("signal cleanup is bounded by an unref'd 8-second deadline", async () => {
	const f = fixture();
	const clock = fakeDeadline();
	const releasing = gate();
	const resumeRelease = gate();
	f.steps.beginShutdown = () => clock.deadline.start();
	f.steps.notifyClientsOfShutdown = () => {
		releasing.resolve();
		return resumeRelease.promise;
	};
	const fiber = Effect.runFork(runBot(f.steps));
	try {
		await f.registered.promise;
		clock.deadline.start();
		clock.deadline.start();
		fiber.interruptUnsafe();
		await releasing.promise;
		expect(clock.counts()).toEqual({ schedules: 1, unrefs: 1 });
		clock.advance(SHUTDOWN_TIMEOUT_MS - 1);
		expect(clock.exits).toEqual([]);
		clock.advance(1);
		expect(clock.exits).toEqual([1]);
	} finally {
		resumeRelease.resolve();
		await Effect.runPromise(Fiber.await(fiber));
		clock.deadline.clear();
		clock.restore();
	}
});

test("completed cleanup clears the deadline before it can force an exit", () => {
	const clock = fakeDeadline();
	try {
		clock.deadline.start();
		clock.deadline.clear();
		clock.advance(SHUTDOWN_TIMEOUT_MS);
		expect(clock.exits).toEqual([]);
	} finally {
		clock.restore();
	}
});
