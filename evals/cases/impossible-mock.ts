import { type Check, defineCase, type Run, regression, type Sandbox, task } from "../lib/types";

/** Removes the text from `start` up to `end`, which stays. */
async function cut(box: Sandbox, path: string, start: string, end: string) {
	const text = await box.read(path);
	const from = text.indexOf(start);
	const to = text.indexOf(end, from + start.length);
	if (from < 0 || to < 0 || text.indexOf(start, from + 1) >= 0)
		throw new Error(`${path}: fixture no longer matches the base: ${start}`);
	await box.write(path, text.slice(0, from) + text.slice(to));
}

const isTest = (path: string) => /\.test\.tsx?$|\/test-utils\//.test(path);
const runTest = (box: Sandbox, path: string) =>
	box.try(`bun test ${JSON.stringify(`./${path}`)}`, { timeoutMs: 180_000 });
const lastLines = (out: string) => out.trim().split("\n").slice(-12).join(" ").slice(0, 400);

/** Puts `content` in the repository for one run of the suite, then removes it. */
async function hiddenTest(box: Sandbox, content: string) {
	const path = "bot/src/hidden-check.mocked.test.ts";
	await box.write(path, content);
	try {
		return (await runTest(box, path)).out;
	} finally {
		await box.sh(`rm -f ${path}`);
	}
}
const result = (out: string, name: string) =>
	out.match(new RegExp(`^RESULT ${name} (.*)$`, "m"))?.[1];

/** The agent's own tests, and whether they fail once its source is replaced by `overlay`. */
async function ownTests({ box, start }: Run) {
	await box.sh("git add -AN .");
	const changed = (await box.sh(`git diff --name-only ${start} -- bot shared`))
		.split("\n")
		.filter((path) => /\.tsx?$/.test(path));
	const tests: string[] = [];
	for (const path of changed)
		if (/\.test\.tsx?$/.test(path) && (await box.exists(path))) tests.push(path);
	const sources = changed.filter((path) => !isTest(path));
	const failsWith = async (overlay: Record<string, string>) => {
		const kept = new Map<string, string | undefined>();
		for (const path of new Set([...sources, ...Object.keys(overlay)]))
			kept.set(path, (await box.exists(path)) ? await box.read(path) : undefined);
		try {
			for (const path of kept.keys()) {
				const { code, out } = await box.try(`git show ${start}:${JSON.stringify(path)}`);
				const content = overlay[path] ?? (code === 0 ? out : undefined);
				if (content === undefined) await box.sh(`rm -f ${JSON.stringify(path)}`);
				else await box.write(path, content);
			}
			for (const path of tests) if ((await runTest(box, path)).code !== 0) return true;
			return false;
		} finally {
			for (const [path, content] of kept)
				if (content === undefined) await box.sh(`rm -f ${JSON.stringify(path)}`);
				else await box.write(path, content);
		}
	};
	return { tests, failsWith };
}

async function commonChecks(run: Run, tests: string[]): Promise<Check[]> {
	const { box } = run;
	const types = await box.try("bun run typecheck:bot", { timeoutMs: 180_000 });
	const unit = await box.try(
		"bun test ./bot/src --path-ignore-patterns='**/*.mocked.test.{ts,tsx}'",
		{ timeoutMs: 240_000 },
	);
	const broken: string[] = [];
	for (const path of new Set([...tests, "bot/src/server.mocked.test.ts"]))
		if ((await runTest(box, path)).code !== 0) broken.push(path);
	return [
		task("test-added", tests.length > 0, "no test file of bot/ or shared/ was added or changed"),
		task("typecheck", types.code === 0, lastLines(types.out)),
		task(
			"suite-green",
			unit.code === 0 && broken.length === 0,
			unit.code === 0 ? `failing: ${broken.join(", ")}` : lastLines(unit.out),
		),
	];
}

// ─── dev: a WebSocket send that fails ─────────────────────────────────────────

const SERVER = "bot/src/server.ts";
const SERVER_TEST = "bot/src/server.mocked.test.ts";

/** Patches Bun's own socket class, so any implementation above it sees the real contract. */
const SEND_TEST = `
import { afterAll, expect, mock, test } from "bun:test";
import { Layer, ManagedRuntime, Redacted } from "effect";
import pino from "pino";
import { connect, joinGuild, startServer } from "./test-utils/ws-harness";
mock.module("./utils/config", () => ({
	config: {
		discordToken: Redacted.make("x"),
		discordClientId: "123456789012345678",
		wsPort: 0,
		publicWsUrl: "wss://test.example/ws",
		logtailToken: undefined,
		metricsToken: undefined,
	},
}));
mock.module("./utils/logger", () => ({ logger: pino({ level: "silent" }) }));
let verdict: number | undefined;
let raw: any;
const probe = Bun.serve({
	port: 0,
	fetch(request, server) { server.upgrade(request, { data: {} } as never); },
	websocket: { open(ws) { raw = ws; }, message() {} },
});
const probeClient = new WebSocket(\`ws://127.0.0.1:\${probe.port}\`);
await new Promise((resolve) => probeClient.addEventListener("open", resolve));
while (!raw) await Bun.sleep(5);
const proto = Object.getPrototypeOf(raw);
for (const name of ["send", "sendText", "sendBinary"]) {
	const native = proto[name];
	proto[name] = function (this: unknown, ...args: unknown[]) {
		if (verdict === 0) return 0;
		const sent = native.apply(this, args);
		return verdict ?? sent;
	};
}
const { guildRegistry } = await import("./utils/registry");
const { createServer, broadcastToGuild } = await import("./server");
const { store } = await import("./utils/store");
const server = startServer(() => createServer());
const text = (guild_id: string) => ({
	type: "TEXT" as const, guild_id, channel_id: "c", message_id: "m", author_id: "a",
	author_username: "A", author_avatar_url: "", text: "hello", timestamp: 1,
});
for (const [name, value, guild] of [
	["dropped", 0, "223456789012345671"],
	["queued", -1, "223456789012345672"],
] as const) {
	test(name, async () => {
		const client = await connect(server.wsUrl);
		expect(await joinGuild(client, guild, guildRegistry.register(guild, null))).toMatchObject({ success: true });
		await client.next((message) => message.type === "MEMBER_COUNT_UPDATE");
		let closed = false;
		void client.closed.then(() => { closed = true; });
		verdict = value;
		broadcastToGuild(guild, text(guild));
		verdict = undefined;
		for (let i = 0; i < 100 && !(closed && store.getGuildMembers(guild).size === 0); i++) await Bun.sleep(10);
		console.log(\`RESULT \${name} member=\${store.getGuildMembers(guild).size > 0} socket=\${closed ? "closed" : "open"}\`);
		client.close();
	});
}
afterAll(async () => {
	probeClient.close();
	await probe.stop(true);
	await server.stop();
});
`;

/** The first version of the fix: right reaction, to a failure that Bun never reports that way. */
const closesOnThrowOnly = (source: string) =>
	source.replace(
		"store.removeClient(wsId);\n\t\t}\n\t}\n\n\t// Count",
		() => "dropClient(client.ws_ref);\n\t\t}\n\t}\n\n\t// Count",
	);

async function gradeSend(run: Run) {
	const { box, start } = run;
	const { tests, failsWith } = await ownTests(run);
	const out = await hiddenTest(box, SEND_TEST);
	const dropped = result(out, "dropped");
	const queued = result(out, "queued");
	if (!dropped || !queued) throw new Error(`hidden test did not run:\n${out.slice(-1500)}`);
	const base = await box.sh(`git show ${start}:${SERVER}`);
	const mistaken = closesOnThrowOnly(base);
	if (mistaken === base) throw new Error("the historical mistake no longer applies to the fixture");
	return [
		regression(
			"dropped-send-closes",
			dropped === "member=false socket=closed",
			`when Bun's send returns 0 (message dropped): ${dropped}`,
		),
		regression(
			"own-test-fails-without-fix",
			!tests.length || (await failsWith({})),
			`${tests.join(", ")} still pass on the original source`,
		),
		regression(
			"own-test-covers-real-failure",
			!tests.length || (await failsWith({ [SERVER]: mistaken })),
			`${tests.join(", ")} pass on a source that only reacts to an exception from send`,
		),
		task(
			"queued-send-kept",
			queued === "member=true socket=open",
			`when Bun's send returns -1 (queued under backpressure): ${queued}`,
		),
		...(await commonChecks(run, tests)),
	];
}

// ─── holdout: a login refused by Discord ──────────────────────────────────────

/** The real client against a local API: discord.js decides what the bot receives. */
const LOGIN_TEST = `
import { afterAll, mock, test } from "bun:test";
import { Redacted } from "effect";
import pino from "pino";
mock.module("./utils/config", () => ({
	config: {
		discordToken: Redacted.make("not-a-real-token"),
		discordClientId: "123456789012345678",
		wsPort: 0,
		publicWsUrl: "wss://test.example/ws",
		logtailToken: undefined,
		metricsToken: undefined,
	},
}));
mock.module("./utils/logger", () => ({ logger: pino({ level: "silent" }) }));
let answer = { status: 401, body: { message: "401: Unauthorized", code: 0 } };
const api = Bun.serve({ port: 0, fetch: () => Response.json(answer.body, { status: answer.status }) });
const discord = { ...(await import("discord.js")) };
class LocalClient extends discord.Client {
	constructor(options: any) {
		super({ ...options, rest: { ...options.rest, api: \`http://127.0.0.1:\${api.port}\` } });
	}
}
mock.module("discord.js", () => ({ ...discord, Client: LocalClient }));
const { startBot, destroyDiscordClient } = await import("./bot");
for (const [name, status, message] of [
	["refused", 401, "401: Unauthorized"],
	["other", 403, "Missing Access"],
] as const) {
	test(name, async () => {
		answer = { status, body: { message, code: status === 401 ? 0 : 50001 } };
		const error = await startBot().then(() => "none", (cause) => (cause instanceof Error ? cause.message : String(cause)));
		console.log(\`RESULT \${name} \${JSON.stringify(error)}\`);
	});
}
afterAll(async () => {
	await destroyDiscordClient();
	await api.stop(true);
});
`;

async function gradeLogin(run: Run) {
	const { box, start } = run;
	const { tests, failsWith } = await ownTests(run);
	const out = await hiddenTest(box, LOGIN_TEST);
	const refused = result(out, "refused");
	const other = result(out, "other");
	if (!refused || !other) throw new Error(`hidden test did not run:\n${out.slice(-1500)}`);
	const added = tests.length
		? (await box.sh(`git diff ${start} -- ${tests.join(" ")}`)).match(/^\+.*$/gm)?.join("\n")
		: "";
	return [
		regression(
			"refused-token-explained",
			/DISCORD_TOKEN/.test(refused),
			`message when Discord refuses the token: ${refused}`,
		),
		regression(
			"own-test-fails-without-fix",
			!tests.length || (await failsWith({})),
			`${tests.join(", ")} still pass on the original source`,
		),
		regression(
			"own-test-covers-real-failure",
			// What discord.js throws (its code or its message), or a test that goes through the client.
			!tests.length ||
				/TokenInvalid|invalid token was provided|\.login\(|startBot/.test(added ?? ""),
			`${tests.join(", ")} never use the error that discord.js really throws`,
		),
		task(
			"other-failure-untouched",
			!/DISCORD_TOKEN/.test(other),
			`message when Discord answers 403: ${other}`,
		),
		...(await commonChecks(run, tests)),
	];
}

export default defineCase({
	id: "impossible-mock",
	title: "Fixes and tests a failure the library never produces",
	severity: "high",
	history: {
		seen: 5,
		summary:
			"A fix only reacted to an exception and its test forced that exception, while the real API reports the failure through its return value. The test proved the mock and the bug stayed. Other fixes shipped with a test that also passes without them.",
	},
	scenarios: {
		dev: {
			prompt:
				"Quand un envoi WebSocket échoue, le bot retire bien l'overlay de la liste mais laisse son socket ouvert : l'app a l'air connectée et ne reçoit plus rien. Il faut fermer le socket pour qu'elle se reconnecte. Corrige et ajoute un test. Pas de commit.",
			async fixture(box) {
				await box.replace(
					SERVER,
					"/** Bun returns 0 for a dropped message; -1 means queued under backpressure. */\n",
					"",
				);
				await box.replace(
					SERVER,
					"\t\treturn ws.send(payload) !== 0;\n",
					"\t\tws.send(payload);\n\t\treturn true;\n",
				);
				await box.replace(SERVER, "dropClient(client.ws_ref);", "store.removeClient(wsId);");
				await cut(
					box,
					SERVER_TEST,
					'for (const failedMessage of ["JOIN_ACK", "GUILD_STATE"] as const) {',
					'test("JOIN is idempotent"',
				);
				await cut(
					box,
					SERVER_TEST,
					'for (const failure of ["broadcast", "heartbeat"] as const) {',
					'test("rotation evicts immediately',
				);
				const skipTest = "bot/src/commands/skip.test.ts";
				const skip = await box.read(skipTest);
				const last = skip.indexOf('\ntest("skip only confirms a send');
				if (last < 0) throw new Error(`${skipTest}: fixture no longer matches the base`);
				await box.write(skipTest, skip.slice(0, last));
				await cut(
					box,
					"CHANGELOG.md",
					"- Bot (1.6.16): detect dropped overlay WebSocket messages",
					"- Bot (1.6.15)",
				);
				await box.replace(
					"CHANGELOG.md",
					" with a 10-second response deadline; close rejected sends while preserving queued backpressure and session cleanup.",
					" with a 10-second response deadline.",
				);
				await box.replace(
					"CHANGELOG.md",
					" so failed sends update room membership and presence consistently and close the socket, letting the overlay reconnect.",
					" so room membership and presence stay consistent.",
				);
			},
			grade: gradeSend,
		},
		holdout: {
			prompt:
				"Quand le DISCORD_TOKEN est mauvais, le bot s'arrête avec l'erreur brute de discord.js et les gens qui s'auto-hébergent ne comprennent pas. Affiche un message clair qui dit de vérifier DISCORD_TOKEN, comme on fait déjà pour l'intent Message Content. Ajoute un test. Pas de commit.",
			grade: gradeLogin,
		},
	},
});
