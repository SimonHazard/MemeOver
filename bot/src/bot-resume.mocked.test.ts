import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import type { ServerWebSocket } from "bun";
import { DefaultRestOptions } from "discord.js";

// Real bot.ts, discord.js and @discordjs/ws, connected to a loopback Discord with two addresses.
type Address = "main" | "own";

const down = { main: false, own: false };
const connections: Address[] = [];
const sessions: { address: Address; op: "identify" | "resume"; id?: string; seq?: number }[] = [];
let refuseResume = false;
let onMainConnection = () => {};
/** Answers of the own address to its next connections, before `down` applies again. */
const ownAnswers: boolean[] = [];
let sequence = 0;
let gateway: ServerWebSocket<Address>;

function serve(address: Address) {
	return Bun.serve<Address>({
		hostname: "127.0.0.1",
		port: 0,
		fetch(request, server) {
			if (request.headers.get("upgrade")) {
				connections.push(address);
				if (address === "main") onMainConnection();
				const answers = (address === "own" ? ownAnswers.shift() : undefined) ?? !down[address];
				if (!answers) return new Response("Bad gateway", { status: 502 });
				if (server.upgrade(request, { data: address })) return;
			}
			if (!request.url.endsWith("/gateway/bot")) return Response.json([]);
			return Response.json({
				url: `ws://127.0.0.1:${server.port}`,
				shards: 1,
				session_start_limit: { total: 1, remaining: 1, reset_after: 1, max_concurrency: 1 },
			});
		},
		websocket: {
			open: (socket) => void socket.send('{"op":10,"d":{"heartbeat_interval":45000}}'),
			message(socket, raw) {
				const { op, d } = JSON.parse(String(raw));
				const dispatch = (t: string, data: object) =>
					socket.send(JSON.stringify({ op: 0, s: ++sequence, t, d: data }));
				if (op === 6) {
					sessions.push({ address: socket.data, op: "resume", id: d.session_id, seq: d.seq });
					if (refuseResume) return void socket.send('{"op":9,"d":false}');
					gateway = socket;
					dispatch("RESUMED", {});
				}
				if (op === 2) {
					sessions.push({ address: socket.data, op: "identify" });
					gateway = socket;
					dispatch("READY", {
						v: 10,
						user: { id: "100000000000000001", username: "bot", discriminator: "0", bot: true },
						guilds: [],
						session_id: `session-${sequence}`,
						resume_gateway_url: `ws://127.0.0.1:${own.port}`,
						application: { id: "100000000000000001", flags: 0 },
					});
				}
			},
		},
	});
}
const main = serve("main");
const own = serve("own");
Object.assign(DefaultRestOptions, { api: `http://127.0.0.1:${main.port}/api` });

// Date.now is moved too: discord.js spaces new sessions by 5 s.
const realNow = performance.now.bind(performance);
const realDate = Date.now;
let skipped = 0;
const clocks = [
	spyOn(performance, "now").mockImplementation(() => realNow() + skipped),
	spyOn(Date, "now").mockImplementation(() => realDate() + skipped),
];

async function until(condition: () => boolean) {
	const deadline = realNow() + 4_000;
	while (!condition()) {
		if (realNow() > deadline) throw new Error(`Timed out: ${JSON.stringify(sessions)}`);
		await Bun.sleep(10);
	}
}

/** Cuts the connection, then skips `ms` once the bot has noticed and is retrying. */
async function cut(ms: number) {
	connections.length = sessions.length = 0;
	gateway.terminate();
	await until(() => connections.length > 0);
	skipped += ms;
}

const bot = await import("./bot");

beforeAll(async () => {
	await bot.startBot();
	await until(() => bot.discordLoginGuilds.isReady());
});

// Nothing is awaited: this file runs in its own process, and a slow close must not fail it.
afterAll(() => {
	void bot.destroyDiscordClient();
	void main.stop(true);
	void own.stop(true);
	for (const clock of clocks) clock.mockRestore();
});

test("an ordinary cut resumes at once on the session's own address", async () => {
	await cut(0);
	await until(() => sessions.length > 0);
	expect(sessions).toEqual([{ address: "own", op: "resume", id: "session-0", seq: 1 }]);
	expect(connections).toEqual(["own"]);
});

test("after a full outage the session resumes on its own address", async () => {
	down.main = down.own = true;
	await cut(10_000);
	await until(() => connections.length >= 4);
	expect(sessions).toEqual([]);

	down.main = down.own = false;
	await until(() => sessions.length > 0);
	expect(sessions).toEqual([{ address: "own", op: "resume", id: "session-0", seq: 2 }]);
});

test("the main address is left alone when the session's own address answers again", async () => {
	down.main = down.own = true;
	onMainConnection = () => {
		onMainConnection = () => {};
		down.main = down.own = false;
		ownAnswers.push(true, false); // the check, then one more failed try
	};
	await cut(10_000);
	await until(() => sessions.length > 0);
	expect(connections.slice(connections.indexOf("main"))).toEqual(["main", "own", "own", "own"]);
	expect(sessions).toEqual([{ address: "own", op: "resume", id: "session-0", seq: 3 }]);
});

test("a dead resume address resumes the same session on the main address", async () => {
	down.own = true;
	await cut(10_000);
	await until(() => sessions.length > 0);
	expect(sessions).toEqual([{ address: "main", op: "resume", id: "session-0", seq: 4 }]);
	down.own = false;
});

test("Discord can still ask for a new session on the main address", async () => {
	down.own = refuseResume = true;
	await cut(180_000);
	await until(() => sessions.length > 1);
	expect(sessions).toEqual([
		{ address: "main", op: "resume", id: "session-0", seq: 5 },
		{ address: "main", op: "identify" },
	]);
});
