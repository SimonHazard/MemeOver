import type { DirectMeme, Person } from "@memeover/shared";
import type { DisplayQueueItem } from "./types";

/** Who is connected to the server, as the overlay last heard it. `null` when the bot has no list. */
export type PeopleState =
	/** `signed_out`: the list and targeted sends need a Discord session. */
	| { status: "loading" | "signed_out" | "not_member" | "unavailable" }
	| { status: "ready"; selfId: string; people: Person[]; guests: number };

/** Everyone except this account: the people who can receive a send. */
export function recipientsOf(state: PeopleState | null): Person[] {
	return state?.status === "ready"
		? state.people.filter((person) => person.id !== state.selfId)
		: [];
}

export function compareNames(a: Person, b: Person): number {
	return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
}

/** What the bot needs to play a history item for someone. The bot adds the sender itself. */
export function toDirectMeme(item: DisplayQueueItem, recipient: string): DirectMeme {
	return item.type === "TEXT"
		? { type: "TEXT", recipient, text: item.text }
		: {
				type: "MEDIA",
				recipient,
				media_url: item.media_url,
				media_type: item.media_type,
				width: item.width,
				height: item.height,
				text: item.text,
			};
}
