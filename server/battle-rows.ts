// The case battles as they stand in the database (docs/hub.md, "The case battle"), and what
// others ask about them: how many somebody has had today, what they have won. The battle
// itself is made in battles.ts.
import { TIER_META } from '../src/game/items/types';
import { q } from './economy';
import { GONE } from './gone';
import { sqlite } from './sqlite';

sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_battles (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id  TEXT NOT NULL, -- who asked: a. 'gone:…' once that account is deleted
  to_id    TEXT NOT NULL, -- b
  case_id  TEXT NOT NULL,
  rounds   INTEGER NOT NULL,
  cost     INTEGER NOT NULL, -- coins, each of the two
  drops    TEXT NOT NULL, -- [{a: {uid, def, tier, value}, b: {…}}, …], a round each
  from_sum INTEGER NOT NULL,
  to_sum   INTEGER NOT NULL,
  secret   TEXT NOT NULL, -- with yours: to work it out again
  yours    TEXT NOT NULL,
  at       INTEGER NOT NULL,
  end_at   INTEGER NOT NULL, -- the show is over
  shown    INTEGER NOT NULL DEFAULT 0 -- 1: the things are in the Locker
);
CREATE INDEX IF NOT EXISTS idx_battles_from ON instagib_battles(from_id, at);
CREATE INDEX IF NOT EXISTS idx_battles_to ON instagib_battles(to_id, at);
CREATE INDEX IF NOT EXISTS idx_battles_on ON instagib_battles(end_at) WHERE shown = 0;
`);

export type DropRow = { uid: string; def: string; tier: string; value: number };
export type BattleRow = {
  id: number; from_id: string; to_id: string; case_id: string; rounds: number; cost: number; drops: string;
  from_sum: number; to_sum: number; secret: string; yours: string; at: number; end_at: number; shown: number;
};

// Battles since then, and the coins they cost this account.
export function battleUsage(playerId: string, since: number): { n: number; coins: number } {
  return q(`SELECT COUNT(*) AS n, COALESCE(SUM(cost), 0) AS coins FROM (
      SELECT cost FROM instagib_battles WHERE from_id = @id AND at >= @since
      UNION ALL SELECT cost FROM instagib_battles WHERE to_id = @id AND at >= @since)`).get({ id: playerId, since }) as { n: number; coins: number };
}

// For achievements that come later, and only against different people: how many somebody
// has beaten, how many in a row (a battle lost ends the row, an equal one doesn't, and the
// same person counts once in it), and how many by no more than one Common. Nothing of a
// battle that is still being shown.
export type BattleCounts = { beaten: number; row: number; close: number };
export function battleCounts(playerId: string): BattleCounts {
  const [beaten, close] = [new Set<string>(), new Set<string>()];
  let [row, best] = [new Set<string>(), 0];
  const rows = playerId ? q(`SELECT from_id, to_id, from_sum, to_sum FROM instagib_battles WHERE shown = 1 AND id IN (
      SELECT id FROM instagib_battles WHERE from_id = @id UNION SELECT id FROM instagib_battles WHERE to_id = @id) ORDER BY id`).all({ id: playerId }) as Pick<BattleRow, 'from_id' | 'to_id' | 'from_sum' | 'to_sum'>[] : [];
  for (const r of rows) {
    const [them, by] = r.from_id === playerId ? [r.to_id, r.from_sum - r.to_sum] : [r.from_id, r.to_sum - r.from_sum];
    if (by < 0) row = new Set();
    if (by <= 0) continue;
    beaten.add(them);
    row.add(them);
    best = Math.max(best, row.size);
    if (by <= TIER_META.common.salvage) close.add(them);
  }
  return { beaten: beaten.size, row: best, close: close.size };
}

// The account is being deleted. The other side keeps its battle, against nobody in particular.
const WAS = 'gone:';
export const nowGone = (id: string): string => (id.startsWith(WAS) ? GONE : id);
export function forgetBattles(playerId: string): number {
  const as = `'${WAS}' || hex(randomblob(8))`;
  return q(`DELETE FROM instagib_battles WHERE (from_id = @id AND (to_id = @id OR to_id LIKE '${WAS}%')) OR (to_id = @id AND from_id LIKE '${WAS}%')`).run({ id: playerId }).changes
    + q(`UPDATE instagib_battles SET from_id = ${as} WHERE from_id = ?`).run(playerId).changes
    + q(`UPDATE instagib_battles SET to_id = ${as} WHERE to_id = ?`).run(playerId).changes;
}
