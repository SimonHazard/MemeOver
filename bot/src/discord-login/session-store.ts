import { Database } from "bun:sqlite";
import { closeSync, openSync } from "node:fs";

export const SESSION_IDLE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 5;

export interface Account {
	id: string;
	name: string;
}

export interface SessionIdentity {
	account: Account;
	guilds: { id: string; canManage: boolean }[];
}

interface SessionRow {
	discord_id: string;
	name: string;
	guilds: string;
}

export function openSessionStore(filename: string) {
	// SQLite's WAL and shared memory files inherit the database's permissions.
	closeSync(openSync(filename, "a", 0o600));
	const db = new Database(filename, { strict: true });
	try {
		db.exec(`
			PRAGMA journal_mode = WAL;
			PRAGMA secure_delete = ON;
			CREATE TABLE IF NOT EXISTS discord_sessions (
				fingerprint TEXT NOT NULL UNIQUE,
				discord_id TEXT NOT NULL,
				name TEXT NOT NULL,
				guilds TEXT NOT NULL,
				last_used INTEGER NOT NULL
			);
			CREATE INDEX IF NOT EXISTS discord_sessions_by_account
				ON discord_sessions (discord_id, last_used);
			CREATE INDEX IF NOT EXISTS discord_sessions_by_expiry
				ON discord_sessions (last_used);
		`);
	} catch (error) {
		db.close();
		throw error;
	}

	const purge = (now: number) => {
		db.query("DELETE FROM discord_sessions WHERE last_used <= ?").run(now - SESSION_IDLE_MS);
	};
	const insert = db.transaction((fingerprint: string, identity: SessionIdentity, now: number) => {
		purge(now);
		db.query(`
			INSERT INTO discord_sessions (fingerprint, discord_id, name, guilds, last_used)
			VALUES (?, ?, ?, ?, ?)
		`).run(
			fingerprint,
			identity.account.id,
			identity.account.name,
			JSON.stringify(identity.guilds),
			now,
		);
		db.query(`
			DELETE FROM discord_sessions WHERE rowid IN (
				SELECT rowid FROM discord_sessions WHERE discord_id = ?
				ORDER BY last_used DESC, rowid DESC LIMIT -1 OFFSET ?
			)
		`).run(identity.account.id, MAX_SESSIONS);
	});

	return {
		insert,
		purge,
		read(fingerprint: string, now: number): SessionIdentity | undefined {
			const row = db
				.query<SessionRow, [string, number]>(`
				SELECT discord_id, name, guilds FROM discord_sessions
				WHERE fingerprint = ? AND last_used > ?
			`)
				.get(fingerprint, now - SESSION_IDLE_MS);
			if (!row) return undefined;
			return {
				account: { id: row.discord_id, name: row.name },
				guilds: JSON.parse(row.guilds),
			};
		},
		touch(fingerprint: string, now: number): boolean {
			return (
				db
					.query(`
				UPDATE discord_sessions SET last_used = ? WHERE fingerprint = ? AND last_used > ?
			`)
					.run(now, fingerprint, now - SESSION_IDLE_MS).changes === 1
			);
		},
		revoke(fingerprint: string) {
			db.query("DELETE FROM discord_sessions WHERE fingerprint = ?").run(fingerprint);
		},
		close: () => db.close(),
	};
}
