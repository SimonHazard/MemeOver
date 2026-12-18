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
	const id = client();
	store.joinGuild(id, id);
	store.leaveGuild(id, id);
	expect(store.getAllGuildIds()).not.toContain(id);
});
test("leave and disconnect remove only the departing socket from a shared room", () => {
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
	expect(store.getAllGuildIds()).not.toContain(guild);
});
test("joined count deduplicates sockets across rooms", () => {
	const before = store.getJoinedClientCount();
	const id = client();
	store.joinGuild(id, id);
	store.joinGuild(id, `${id}-2`);
	expect(store.getJoinedClientCount()).toBe(before + 1);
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
	expect(store.getGuildPresenceCount(guild)).toBe(3);
	store.removeClient(stale);
	expect(store.getGuildPresenceCount(guild)).toBe(3);
	store.removeClient(replacement);
	expect(store.getGuildPresenceCount(guild)).toBe(2);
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
