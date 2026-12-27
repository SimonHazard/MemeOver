import { type Client, Events, SimpleShardingStrategy } from "discord.js";
import { logger } from "./logger";

const log = logger.child({ module: "resume-address" });

const FAILING_MS = 10_000;
const CHECK_EVERY_MS = 10_000;
const CHECK_TIMEOUT_MS = 3_000;
// Discord may answer a resume on the main address by asking for a new session, and it resets the
// token of a bot that starts more than 1,000 a day. This allows 480.
const SWITCH_EVERY_MS = 3 * 60_000;

interface Shard {
	/** When the last working connection was lost, undefined while connected. */
	downSince: number | undefined;
	checkedAt: number;
	switchedAt: number;
	/** `answers`: only the main address does. `next`: the coming connection uses it. */
	main: "unknown" | "answers" | "next";
}

/** Whether a shard has been failing for long enough to compare its two addresses. */
export function isCheckDue(
	{ downSince, checkedAt, switchedAt }: Pick<Shard, "downSince" | "checkedAt" | "switchedAt">,
	now: number,
): boolean {
	return (
		downSince !== undefined &&
		now - downSince >= FAILING_MS &&
		now - checkedAt >= CHECK_EVERY_MS &&
		now - switchedAt >= SWITCH_EVERY_MS
	);
}

/** Connects until the gateway's first message. discord.js's handshakeTimeout has no effect in Bun. */
function gatewayAnswers(url: string): Promise<boolean> {
	return new Promise((resolve) => {
		const socket = new WebSocket(url);
		const finish = (answered: boolean) => {
			clearTimeout(timer);
			socket.onmessage = socket.onerror = socket.onclose = null;
			socket.close();
			resolve(answered);
		};
		const timer = setTimeout(finish, CHECK_TIMEOUT_MS, false);
		socket.onmessage = () => finish(true);
		socket.onerror = socket.onclose = () => finish(false);
	});
}

/**
 * After a cut, discord.js retries the session's own address forever, even when only that address is
 * down. Discord asks apps to go back to the main address when a reconnect fails, so this resumes the
 * same session there. Call it before `client.login()`.
 */
export function resumeThroughMainAddress(client: Client): void {
	const shards = new Map<number, Shard>();

	const markConnected = (shardId: number) => {
		const shard = shards.get(shardId);
		if (shard) Object.assign(shard, { downSince: undefined, main: "unknown" });
	};
	client.on(Events.ShardReady, markConnected);
	client.on(Events.ShardResume, markConnected);

	client.options.ws = {
		...client.options.ws,
		buildStrategy(manager) {
			const { retrieveSessionInfo, version, encoding } = manager.options;
			const mainAddress = () => client.ws.gateway?.replace(/\/+$/, "");

			async function onlyMainAnswers(shardId: number): Promise<boolean> {
				const main = mainAddress();
				const session = await retrieveSessionInfo(shardId);
				if (!main || !session) return false;
				const query = `?v=${version}&encoding=${encoding}`;
				// In this order: when the whole network returns, the session's own address must win.
				return (
					(await gatewayAnswers(main + query)) && !(await gatewayAnswers(session.resumeURL + query))
				);
			}

			client.on(Events.ShardReconnecting, (shardId) => {
				const shard = shards.get(shardId) ?? {
					downSince: undefined,
					checkedAt: Number.NEGATIVE_INFINITY,
					switchedAt: Number.NEGATIVE_INFINITY,
					main: "unknown",
				};
				shards.set(shardId, shard);
				shard.downSince ??= performance.now();
				if (shard.main === "answers") shard.main = "next";
				if (!isCheckDue(shard, performance.now())) return;

				// Not awaited: discord.js keeps retrying at its own pace meanwhile.
				const { downSince } = shard;
				shard.checkedAt = performance.now();
				onlyMainAnswers(shardId).then(
					(answers) => {
						if (answers && shard.downSince === downSince) shard.main = "answers";
					},
					() => {},
				);
			});

			async function moveToMainAddress(shardId: number, shard: Shard) {
				shard.main = "unknown";
				const main = mainAddress();
				const session = await retrieveSessionInfo(shardId);
				if (!main || !session) return session;
				shard.switchedAt = performance.now();
				log.warn(
					{ event: "resume_address_unreachable", shard_id: shardId },
					"Discord's resume address does not answer; resuming through its main address",
				);
				return { ...session, resumeURL: main };
			}

			// Also read on every event and heartbeat, but `next` only lasts from a failed try to the
			// following one. The stored session keeps its own address, tried first after another cut.
			manager.options.retrieveSessionInfo = (shardId) => {
				const shard = shards.get(shardId);
				return shard?.main === "next"
					? moveToMainAddress(shardId, shard)
					: retrieveSessionInfo(shardId);
			};

			return new SimpleShardingStrategy(manager);
		},
	};
}
