// Somebody who gave no name is "Guest 2" in one match and "Guest 5" in the
// next, and a robot's color comes from the name. So theirs comes from the ID of
// their guest row: the same in the menu, in every match and in the recording,
// until they pick a color or have a name. It is never saved; it is worked out.
import type { Statement } from 'better-sqlite3';
import { skinColorFor } from '../src/game/character/skin';
import { FREE_COLORS } from '../src/game/free-colors';
import { sqlite } from './sqlite';

export const NO_NAME = 'Guest'; // skipped the question; shown as "Guest 1", "Guest 2"… in a match

// Also a guest whose name somebody has registered since: a match won't use it. `g` = their row.
export const NAMELESS = `(g.is_guest = 1
        AND (g.username = '${NO_NAME}' OR EXISTS (SELECT 1 FROM instagib_users WHERE username_lower = lower(g.username))))`;
export const colorFromId = (id: string): string => FREE_COLORS.find((c) => c.hex === skinColorFor(id))!.id;
let nameless: Statement | null = null;
export function guestColor(id: string): string | null {
  if (!id) return null;
  nameless ??= sqlite.prepare(`SELECT 1 FROM instagib_users g WHERE id = ? AND ${NAMELESS}`);
  return nameless.get(id) ? colorFromId(id) : null;
}
