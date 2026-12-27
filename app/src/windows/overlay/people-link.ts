import type { Person } from "@memeover/shared";
import type { PeopleState } from "@/shared/people";

const RETRY_DELAYS_MS = [5_000, 15_000, 45_000, 120_000];

interface PeopleLinkOptions {
	/** Presents the Discord session for this connection. Rejects with the bot's error code. */
	identify: (guildId: string, connectionId: string) => Promise<{ id: string }>;
	publish: (state: PeopleState | null) => void;
	random?: () => number;
}

/** Puts the signed-in person's name on the overlay's connection and reports who else is there. */
export function createPeopleLink({ identify, publish, random = Math.random }: PeopleLinkOptions) {
	let connection: { guildId: string; connectionId: string } | null = null;
	let roster: { people: Person[]; guests: number } | null = null;
	let selfId: string | null = null;
	let attempt = 0;
	let failures = 0;
	let retry: ReturnType<typeof setTimeout> | undefined;

	/** The bot's answer and its first list travel separately and arrive in either order. */
	function publishWhenReady() {
		if (selfId !== null && roster) publish({ status: "ready", selfId, ...roster });
	}

	function fail(problem: unknown) {
		selfId = null;
		roster = null;
		if (problem === "session_expired") return publish({ status: "signed_out" });
		if (problem === "not_member") return publish({ status: "not_member" });
		// Every overlay asks at once after a bot restart, so a first refusal is ordinary.
		if (failures > 0) publish({ status: "unavailable" });
		const delay = RETRY_DELAYS_MS[Math.min(failures++, RETRY_DELAYS_MS.length - 1)];
		retry = setTimeout(ask, delay * (0.75 + random() * 0.5));
	}

	function ask() {
		clearTimeout(retry);
		if (!connection) return;
		const current = ++attempt;
		identify(connection.guildId, connection.connectionId).then(
			({ id }) => {
				if (current !== attempt) return;
				failures = 0;
				selfId = id;
				publishWhenReady();
			},
			(problem) => {
				if (current === attempt) fail(problem);
			},
		);
	}

	function close() {
		clearTimeout(retry);
		attempt++;
		failures = 0;
		connection = null;
		roster = null;
		selfId = null;
		publish(null);
	}

	return {
		open(guildId: string, connectionId: string) {
			close();
			connection = { guildId, connectionId };
			publish({ status: "loading" });
			ask();
		},
		close,
		/** Call when the Discord session opens, closes or changes account. */
		sessionChanged() {
			failures = 0;
			ask();
		},
		update(people: Person[], guests: number) {
			if (!connection) return;
			roster = { people, guests };
			publishWhenReady();
		},
	};
}
