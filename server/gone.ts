// The name behind an account ID, and what is left of a deleted account (see
// account-delete.ts): a stand-in for the person in other people's records, and their
// name, held back for a while so that nobody can take it and pose as them.

import { createHash } from 'node:crypto';
import type { Statement } from 'better-sqlite3';
import { sqlite } from './sqlite';

export const GONE = 'deleted'; // in place of the account ID; no account can have it
export const GONE_NAME = 'Deleted player'; // the space keeps it from being registered

// Every list that names somebody by their ID asks here, so none of them shows an ID.
export const TOKEN_ACTOR = 'api-token'; // staff acting through the admin API, without an account
let named: Statement | null = null; // made on first use: db.ts makes the table
export function nameOf(id: string): string {
  if (id === TOKEN_ACTOR) return id;
  named ??= sqlite.prepare('SELECT username FROM instagib_users WHERE id = ?').pluck();
  return (named.get(id) as string | undefined) ?? GONE_NAME;
}

export const NAME_HOLD_MS = 30 * 86_400_000;

// Only a fingerprint: enough to say no to the name, not to read it back.
sqlite.exec('CREATE TABLE IF NOT EXISTS instagib_held_names (name_hash TEXT PRIMARY KEY, until INTEGER NOT NULL)');
const fingerprint = (lower: string): string => createHash('sha256').update(`instagib-name:${lower}`).digest('hex');
const hold = sqlite.prepare('INSERT OR REPLACE INTO instagib_held_names (name_hash, until) VALUES (?, ?)');
const expire = sqlite.prepare('DELETE FROM instagib_held_names WHERE until <= ?');
const held = sqlite.prepare('SELECT 1 FROM instagib_held_names WHERE name_hash = ? AND until > ?');

export function holdName(lower: string, now: number): void {
  expire.run(now);
  hold.run(fingerprint(lower), now + NAME_HOLD_MS);
}

// Nobody new may have this name: somebody has it, or had it until recently.
let owned: Statement | null = null;
export function nameTaken(lower: string, now = Date.now()): boolean {
  owned ??= sqlite.prepare('SELECT 1 FROM instagib_users WHERE username_lower = ?');
  return !!owned.get(lower) || !!held.get(fingerprint(lower), now);
}
