// Rooms that outlive the process. A deploy stops the server for a moment; the
// rooms are written down on the way out (see `close` in instagib-game.ts), and
// the next process opens each one again when the first of its players comes back
// asking for it. So a match's people stay together, and an invite code already
// sent to a friend still works.

import type { GameMode } from '../src/game/constants';
import type { Worth } from './ranked-pairs';
import { sqlite } from './sqlite';

const KEEP_MS = 10 * 60_000;

export type SavedRoom = {
  id: string;
  name: string;
  mode: GameMode;
  home?: GameMode; // the mode it was made with
  mapId: string;
  isPublic: boolean;
  capacity: number;
  isRanked: boolean;
  pair?: readonly string[]; // ranked: whose match it is
  worth?: Worth; // and how much it counts
  bots: boolean | null;
};

sqlite.exec('CREATE TABLE IF NOT EXISTS instagib_reopen (id TEXT PRIMARY KEY, room TEXT NOT NULL, saved_at INTEGER NOT NULL)');
const insert = sqlite.prepare('INSERT OR REPLACE INTO instagib_reopen (id, room, saved_at) VALUES (?, ?, ?)');
const purge = sqlite.prepare('DELETE FROM instagib_reopen WHERE saved_at < ?');
const take = sqlite.prepare('DELETE FROM instagib_reopen WHERE id = ? AND saved_at >= ? RETURNING room').pluck();

export function saveRooms(rooms: SavedRoom[], now: number): void {
  purge.run(now - KEEP_MS);
  for (const r of rooms) insert.run(r.id, JSON.stringify(r), now);
}

// The room behind this code, once.
export function takeRoom(id: unknown, now: number): SavedRoom | null {
  if (typeof id !== 'string' || !/^[A-Z0-9]{4,12}$/.test(id)) return null;
  const row = take.get(id, now - KEEP_MS) as string | undefined;
  return row ? (JSON.parse(row) as SavedRoom) : null;
}
