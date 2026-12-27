import { PEOPLE_LIMIT, type Person } from "@memeover/shared";
import type { ClientState, Identity, WSConnection } from "./types";

// wsId → client state
const clients = new Map<string, ClientState>();

// connection_id → wsId
const connections = new Map<string, string>();

// guildId → Set<wsId> (inverse index for O(1) broadcast lookup)
const guildRooms = new Map<string, Set<string>>();

// Number of distinct sockets that have joined at least one guild.
let joinedClientCount = 0;

function removeRoomMember(guildId: string, wsId: string): void {
	const room = guildRooms.get(guildId);
	if (!room) return;

	room.delete(wsId);
	if (room.size === 0) {
		guildRooms.delete(guildId);
	}
}

/** One install can hold several sockets: a reconnecting overlay, or an overlay and its browser source. */
function installOf(client: ClientState): string {
	return client.client_id ? `client:${client.client_id}` : `ws:${client.ws_id}`;
}

function clientsIn(guildId: string): ClientState[] {
	return [...(guildRooms.get(guildId) ?? [])].flatMap((wsId) => clients.get(wsId) ?? []);
}

export const store = {
	addClient(wsId: string, wsRef: WSConnection): void {
		const connectionId = crypto.randomUUID();
		connections.set(connectionId, wsId);
		clients.set(wsId, {
			ws_id: wsId,
			ws_ref: wsRef,
			joined_guilds: new Set(),
			connection_id: connectionId,
			identities: new Map(),
		});
	},

	removeClient(wsId: string): void {
		const client = clients.get(wsId);
		if (!client) return;

		if (client.joined_guilds.size > 0) joinedClientCount--;
		for (const guildId of client.joined_guilds) {
			removeRoomMember(guildId, wsId);
		}

		connections.delete(client.connection_id);
		clients.delete(wsId);
	},

	joinGuild(wsId: string, guildId: string): void {
		const client = clients.get(wsId);
		if (!client) return;

		if (client.joined_guilds.size === 0) joinedClientCount++;
		client.joined_guilds.add(guildId);

		let room = guildRooms.get(guildId);
		if (!room) {
			room = new Set();
			guildRooms.set(guildId, room);
		}
		room.add(wsId);
	},

	leaveGuild(wsId: string, guildId: string): void {
		const client = clients.get(wsId);
		if (!client) return;

		if (!client.joined_guilds.delete(guildId)) return;
		client.identities.delete(guildId);
		if (client.joined_guilds.size === 0) joinedClientCount--;

		removeRoomMember(guildId, wsId);
	},

	getClient(wsId: string): ClientState | undefined {
		return clients.get(wsId);
	},

	setClientId(wsId: string, clientId: string | undefined): void {
		const client = clients.get(wsId);
		if (client && clientId) client.client_id = clientId;
	},

	getGuildMembers(guildId: string): Set<string> {
		return guildRooms.get(guildId) ?? new Set();
	},

	/**
	 * Distinct app installs in a guild. A half-open socket awaiting heartbeat eviction and its
	 * replacement count once; legacy clients without a client_id count per socket.
	 */
	getGuildInstalls(guildId: string): Set<string> {
		return new Set(clientsIn(guildId).map(installOf));
	},

	/** False when the connection has closed or left the guild in the meantime. */
	identify(connectionId: string, guildId: string, identity: Identity): boolean {
		const client = clients.get(connections.get(connectionId) ?? "");
		if (!client?.joined_guilds.has(guildId)) return false;
		client.identities.set(guildId, identity);
		return true;
	},

	/**
	 * Removes the name a Discord session gave to its connections, everywhere or in one guild.
	 * Returns the guilds where it was shown.
	 */
	forgetSession(session: string, onlyGuildId?: string): Set<string> {
		const guilds = new Set<string>();
		for (const client of clients.values()) {
			for (const [guildId, identity] of client.identities) {
				if (identity.session !== session || (onlyGuildId ?? guildId) !== guildId) continue;
				client.identities.delete(guildId);
				guilds.add(guildId);
			}
		}
		return guilds;
	},

	/** Named people of a guild, once each and capped, plus the number of installs without a name. */
	getGuildPeople(guildId: string): { people: Person[]; guests: number } {
		const people = new Map<string, Person>();
		const named = new Set<string>();
		const members = clientsIn(guildId);
		for (const client of members) {
			const person = client.identities.get(guildId)?.person;
			if (!person) continue;
			named.add(installOf(client));
			people.set(person.id, person);
		}
		const guests = new Set(members.map(installOf)).size - named.size;
		return { people: [...people.values()].slice(0, PEOPLE_LIMIT), guests };
	},

	/** Sockets allowed to know who is connected. */
	getIdentifiedSockets(guildId: string): string[] {
		return clientsIn(guildId)
			.filter((client) => client.identities.has(guildId))
			.map((client) => client.ws_id);
	},

	/** Every socket on the installs a person is signed in on, including their browser source. */
	getPersonSockets(guildId: string, personId: string): string[] {
		const members = clientsIn(guildId);
		const personOf = (client: ClientState) => client.identities.get(guildId)?.person.id;
		const installs = new Set(
			members.filter((client) => personOf(client) === personId).map(installOf),
		);
		return members
			.filter((client) => installs.has(installOf(client)))
			.filter((client) => (personOf(client) ?? personId) === personId)
			.map((client) => client.ws_id);
	},

	isClientInGuild(wsId: string, guildId: string): boolean {
		return clients.get(wsId)?.joined_guilds.has(guildId) ?? false;
	},

	getGuildCount(): number {
		return guildRooms.size;
	},

	getJoinedClientCount(): number {
		return joinedClientCount;
	},

	getAllGuildIds(): string[] {
		return Array.from(guildRooms.keys());
	},

	getAllClients(): ClientState[] {
		return Array.from(clients.values());
	},
};
