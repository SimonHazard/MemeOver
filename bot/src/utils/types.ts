import type { Person } from "@memeover/shared";

// ─── WebSocket connection interface ───────────────────────────────────────────

/** Socket ID and transport operations used by the bot. */
export interface WSConnection {
	readonly id: string;
	send(data: string | BufferSource): unknown;
	close(code?: number, reason?: string): void;
}

// ─── Internal state ───────────────────────────────────────────────────────────

export interface ClientState {
	ws_id: string;
	ws_ref: WSConnection;
	joined_guilds: Set<string>;
	/** Stable app install id from JOIN, shared by a reconnecting install's old and new sockets. */
	client_id?: string;
	/** Secret of this socket, sent in JOIN_ACK. A Discord session presents it to name the connection. */
	connection_id: string;
	/** Who is behind this socket in each guild, once a Discord session has proved it. */
	identities: Map<string, Identity>;
}

export interface Identity {
	person: Person;
	/** Fingerprint of the Discord session, so signing out removes the name. */
	session: string;
}
