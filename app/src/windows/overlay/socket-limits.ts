/** Every bot since 0.6.0 pings 30 s after the previous PONG and drops a client whose PONG is 10 s
 *  late: after 45 s without a message, the bot has already closed its side. */
export const SILENCE_LIMIT_MS = 45_000;

/** How long a connection may take to open after `failures` lost or failed ones. Short at first, as
 *  a swallowed attempt delays the next one. Then long enough for four round trips at the 10 s a bot
 *  tolerates, so a slow network that could work is not cut off every time. */
export function connectLimit(failures: number): number {
	return failures <= 1 ? 20_000 : SILENCE_LIMIT_MS;
}
