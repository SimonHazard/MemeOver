import { afterEach, expect, test } from "bun:test";
import { store } from "./store";

const ids: string[] = [];
afterEach(() => {
	for (const id of ids) store.removeClient(id);
	ids.length = 0;
});
function client() {
	const id = crypto.randomUUID();
	ids.push(id);
	store.addClient(id, { id, send() {}, close() {} });
	return id;
}
test("removeClient cleans both rooms and inverse index", () => {
	const before = store.getGuildCount();
	const id = client();
	store.joinGuild(id, id);
	store.joinGuild(id, `${id}-2`);
	expect(store.isClientInGuild(id, id)).toBe(true);
	expect(store.getGuildCount()).toBe(before + 2);
	store.removeClient(id);
	expect(store.getGuildCount()).toBe(before);
	expect(store.getClient(id)).toBeUndefined();
});
test("last leave deletes room", () => {
	const before = store.getGuildCount();
	const id = client();
	store.joinGuild(id, id);
	store.leaveGuild(id, id);
	expect(store.getGuildCount()).toBe(before);
});
test("leave and disconnect remove only the departing socket from a shared room", () => {
	const before = store.getGuildCount();
	const guild = crypto.randomUUID();
	const staying = client();
	const leaving = client();
	const disconnecting = client();
	for (const id of [staying, leaving, disconnecting]) store.joinGuild(id, guild);

	store.leaveGuild(leaving, guild);
	store.leaveGuild(leaving, guild);
	expect(store.getGuildMembers(guild)).toEqual(new Set([staying, disconnecting]));
	expect(store.isClientInGuild(leaving, guild)).toBe(false);
	expect(store.getClient(leaving)).toBeDefined();

	store.removeClient(disconnecting);
	store.removeClient(disconnecting);
	expect(store.getGuildMembers(guild)).toEqual(new Set([staying]));
	expect(store.getClient(disconnecting)).toBeUndefined();
	expect(store.isClientInGuild(staying, guild)).toBe(true);

	store.removeClient(staying);
	expect(store.getGuildCount()).toBe(before);
});
test("joined count changes only when a socket enters its first or leaves its last room", () => {
	const before = store.getJoinedClientCount();
	const staying = client();
	const leaving = client();
	const guild = crypto.randomUUID();
	const other = crypto.randomUUID();
	store.leaveGuild(leaving, guild);
	expect(store.getJoinedClientCount()).toBe(before);

	store.joinGuild(staying, guild);
	store.joinGuild(leaving, guild);
	store.joinGuild(leaving, guild);
	store.joinGuild(leaving, other);
	expect(store.getJoinedClientCount()).toBe(before + 2);

	store.leaveGuild(leaving, other);
	expect(store.getJoinedClientCount()).toBe(before + 2);
	store.leaveGuild(leaving, guild);
	store.leaveGuild(leaving, guild);
	store.removeClient(leaving);
	expect(store.getGuildMembers(guild)).toEqual(new Set([staying]));
	expect(store.getJoinedClientCount()).toBe(before + 1);

	store.removeClient(staying);
	expect(store.getJoinedClientCount()).toBe(before);
});
test("presence counts one install per client_id and legacy sockets individually", () => {
	const guild = crypto.randomUUID();
	const stale = client(),
		replacement = client(),
		other = client(),
		legacy = client();
	for (const id of [stale, replacement, other, legacy]) store.joinGuild(id, guild);
	store.setClientId(stale, "install-a");
	store.setClientId(replacement, "install-a");
	store.setClientId(other, "install-b");
	store.setClientId(legacy, undefined);
	expect(store.getGuildMembers(guild).size).toBe(4);
	expect(store.getGuildInstalls(guild).size).toBe(3);
	store.removeClient(stale);
	expect(store.getGuildInstalls(guild).size).toBe(3);
	store.removeClient(replacement);
	expect(store.getGuildInstalls(guild).size).toBe(2);
});
test("unknown room returns an unstored empty set", () => {
	const id = crypto.randomUUID();
	store.getGuildMembers(id).add("x");
	expect(store.getGuildMembers(id).size).toBe(0);
});
test("unknown socket join is ignored", () => {
	const id = crypto.randomUUID();
	store.joinGuild(id, id);
	expect(store.getGuildMembers(id).size).toBe(0);
});

const person = (id: string) => ({ id, name: `Name ${id}`, avatar_url: "" });
function member(guild: string, install?: string, personId?: string, session = "session") {
	const id = client();
	store.joinGuild(id, guild);
	store.setClientId(id, install);
	if (personId) {
		const connection = store.getClient(id)?.connection_id ?? "";
		expect(store.identify(connection, guild, { person: person(personId), session })).toBe(true);
	}
	return id;
}
test("people are listed once, and only installs without any name count as guests", () => {
	const guild = crypto.randomUUID();
	member(guild, "desk", "ana");
	member(guild, "desk"); // Ana's browser source.
	member(guild, "laptop", "ana");
	member(guild, "pc", "bo");
	member(guild, "guest");
	member(guild);
	expect(store.getGuildPeople(guild)).toEqual({ people: [person("ana"), person("bo")], guests: 2 });
});
test("a person is reached on each of their installs and nobody else's", () => {
	const guild = crypto.randomUUID();
	const overlay = member(guild, "desk", "ana");
	const source = member(guild, "desk");
	const laptop = member(guild, "laptop", "ana");
	member(guild, "pc", "bo");
	member(guild);
	// Settings copied to another computer carry the same install id.
	member(guild, "desk", "bo");
	expect(store.getPersonSockets(guild, "ana")).toEqual([overlay, source, laptop]);
	expect(store.getPersonSockets(guild, "unknown")).toEqual([]);
});
test("an identity needs a live connection in that guild and ends with it", () => {
	const guild = crypto.randomUUID();
	const id = client();
	const connection = store.getClient(id)?.connection_id ?? "";
	const identity = { person: person("ana"), session: "s" };
	expect(store.identify(connection, guild, identity)).toBe(false);
	store.joinGuild(id, guild);
	expect(store.identify("unknown", guild, identity)).toBe(false);
	expect(store.identify(connection, guild, identity)).toBe(true);
	store.leaveGuild(id, guild);
	store.joinGuild(id, guild);
	expect(store.getIdentifiedSockets(guild)).toEqual([]);
	store.removeClient(id);
	expect(store.identify(connection, guild, identity)).toBe(false);
});
test("signing out removes the names of that session only", () => {
	const guild = crypto.randomUUID();
	const other = crypto.randomUUID();
	member(guild, "desk", "ana", "first");
	member(other, "desk", "ana", "first");
	const laptop = member(guild, "laptop", "ana", "second");
	expect([...store.forgetSession("first", other)]).toEqual([other]);
	expect([...store.forgetSession("first")]).toEqual([guild]);
	expect(store.getIdentifiedSockets(guild)).toEqual([laptop]);
});
