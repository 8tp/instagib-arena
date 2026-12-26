// The Top Shelf on the server: who has reached what, and buying it. What stands there
// is data (src/game/top-shelf.ts); the numbers are the server's own (achievements.ts).
//
// A thing that is reached is written down once and stays reached, whatever its goal is
// changed to later. Everything on the shelf is bound: never traded, sold or salvaged.
import type { ShelfBuy, ShelfResp, ShelfStat } from '../src/game/top-shelf';
import { shelfThing, TOP_SHELF } from '../src/game/top-shelf';
import { RANKED_TIERS, rankedTier } from '../src/game/constants';
import { PLACEMENT_GAMES } from '../src/game/ranked';
import { shelfStats, tallyPerfect } from './achievements';
import { addCredits, audit, econState, ensureOnboarded, mintItem, pluck, q } from './economy';
import { guardTimer } from './guard-timer';
import { sqlite } from './sqlite';

// When version 2.0 went live, in ms (UTC). Set once, on release day; 0 = not yet. The
// First Wave Hat is for whoever had played a match by then, to its end or not.
export const RELEASED_2_0 = 1798248600000;
const FIRST_WAVE = 'hat.firstwave';
const MASTER = RANKED_TIERS.length - RANKED_TIERS.findIndex((t) => t.name === 'Master');
const NEAR = 3 * 86_400_000; // a slip of the pen in the line above must not decide it

export function ensureShelfSchema(): void {
  sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_shelf (
  player_id  TEXT NOT NULL,
  id         TEXT NOT NULL,              -- the thing (src/game/top-shelf.ts)
  reached_at INTEGER NOT NULL,
  seen       INTEGER NOT NULL DEFAULT 0, -- they have looked at the shelf since
  bought_at  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (player_id, id)
);`);
}

type Row = { id: string; seen: number; bought_at: number };
const rowsOf = (playerId: string): Map<string, Row> =>
  new Map((q('SELECT id, seen, bought_at FROM instagib_shelf WHERE player_id = ?').all(playerId) as Row[]).map((r) => [r.id, r]));

// What they have by now, also from staff.
const ownedOf = (playerId: string): Set<string> =>
  new Set(pluck(`SELECT def FROM instagib_items WHERE owner_id = ? AND state IN ('owned','listed') AND def IN (${TOP_SHELF.map(() => '?').join(',')})`).all(playerId, ...TOP_SHELF.map((t) => t.id)) as string[]);

// 1 Bronze … 7 Grandmaster, the best they ever were; 0 before they have a rating.
function bestTier(playerId: string): number {
  const r = q(
    `SELECT MAX(peak, COALESCE((SELECT MAX(best) FROM instagib_ranked_seasons WHERE player_id = r.player_id), 0)) AS best
       FROM instagib_ranked r WHERE player_id = ? AND games >= ${PLACEMENT_GAMES}`,
  ).get(playerId) as { best: number } | undefined;
  return r ? RANKED_TIERS.length - RANKED_TIERS.indexOf(rankedTier(r.best)) : 0;
}
function numbersOf(playerId: string, totalXp?: number): (stat: ShelfStat) => number {
  const s = shelfStats(playerId, totalXp);
  // Who was here first is not counted but written down (writeFirstWave).
  return (stat) => {
    if (stat === 'firstWave') return 0;
    if (stat === 'rankedTier') return bestTier(playerId);
    if (stat === 'levelOrMaster') return Math.max(s.level ?? 0, bestTier(playerId) >= MASTER ? 100 : 0);
    return s[stat] ?? 0;
  };
}

// Write down what they have reached by now; returns what is new.
export function reachShelf(playerId: string, now = Date.now(), totalXp?: number): string[] {
  if (!playerId) return [];
  const rows = rowsOf(playerId);
  const left = TOP_SHELF.filter((t) => !rows.has(t.id) && t.stat !== 'firstWave');
  if (!left.length) return [];
  const have = numbersOf(playerId, totalXp);
  const add = q('INSERT OR IGNORE INTO instagib_shelf (player_id, id, reached_at) VALUES (?, ?, ?)');
  return left.filter((t) => have(t.stat) >= t.goal && add.run(playerId, t.id, now).changes > 0).map((t) => t.id);
}
// Reached, not bought and not looked at yet: the dot on the Market. null: nothing so far.
export function shelfNews(playerId: string): number | null {
  if (!playerId) return null;
  reachShelf(playerId);
  const rows = [...rowsOf(playerId).values()].filter((r) => shelfThing(r.id));
  return rows.length ? rows.filter((r) => !r.seen && !r.bought_at).length : null;
}

export function shelfOf(playerId: string): ShelfResp {
  const news = playerId ? (reachShelf(playerId), rowsOf(playerId)) : new Map<string, Row>();
  const have = playerId ? numbersOf(playerId) : (stat: ShelfStat) => (stat === 'level' || stat === 'levelOrMaster' ? 1 : 0);
  const owned = playerId ? ownedOf(playerId) : new Set<string>();
  return {
    credits: playerId ? econState(playerId).credits : 0,
    // Nobody is shown the hat who can't have it.
    list: TOP_SHELF.filter((t) => t.stat !== 'firstWave' || news.has(t.id)).map((t) => {
      const r = news.get(t.id);
      return { id: t.id, have: r ? t.goal : Math.min(t.goal, have(t.stat)), ...(r?.bought_at || owned.has(t.id) ? { own: true } : r && !r.seen ? { fresh: true } : {}) };
    }),
  };
}
export function seeShelf(playerId: string): void {
  q('UPDATE instagib_shelf SET seen = 1 WHERE player_id = ? AND seen = 0').run(playerId);
}

export function buyFromShelf(playerId: string, id: string, now = Date.now()): ShelfBuy {
  if (!playerId) return { ok: false, error: 'guest' };
  const t = shelfThing(id);
  if (!t) return { ok: false, error: 'unknown_def' };
  return sqlite.transaction((): ShelfBuy => {
    ensureOnboarded(playerId);
    reachShelf(playerId, now);
    const row = rowsOf(playerId).get(t.id);
    if (!row) return { ok: false, error: t.stat === 'firstWave' ? 'unknown_def' : 'not_earned' };
    if (row.bought_at || ownedOf(playerId).has(t.id)) return { ok: false, error: 'already_owned' };
    if (t.price > 0 && !addCredits(playerId, -t.price)) return { ok: false, error: 'insufficient' };
    q('UPDATE instagib_shelf SET bought_at = ?, seen = 1 WHERE player_id = ? AND id = ?').run(now, playerId, t.id);
    const item = mintItem({ owner: playerId, def: t.id, origin: 'shop', tradable: false, meta: { shelf: true, price: t.price } });
    audit({ event: 'item.buy', actorId: playerId, targetId: item.uid, detail: { def: t.id, price: t.price, shelf: true } });
    return { ok: true, item, credits: econState(playerId).credits, price: t.price };
  })();
}

// ── Boot ─────────────────────────────────────────────────────────────────────
// Who had played a match before 2.0 went live, written down once: from then on
// neither a clock nor a new account changes it. Three places know, all of them older
// than 2.0: the match log (from its third day on), the career of somebody who has not
// played since, and the achievements the first start of 2.0 gave for the matches
// everybody had by then. A match somebody left early counts like any other.
// Guests of the old version left no ID to go by.
export function writeFirstWave(release = RELEASED_2_0, now = Date.now()): number | null {
  const done = 'first_wave_at';
  if (!release || now < release || q('SELECT 1 FROM instagib_meta WHERE k = ?').get(done)) return null;
  const letter = Number((q(`SELECT v FROM instagib_meta WHERE k = 'letter_v2_at'`).get() as { v: string } | undefined)?.v ?? NaN);
  if (!(Math.abs(letter - release) < NEAR)) {
    console.error('[shelf] the First Wave Hat waits: RELEASED_2_0 is not the day this database first ran 2.0');
    return null;
  }
  return sqlite.transaction((): number => {
    const n = q(
      `INSERT OR IGNORE INTO instagib_shelf (player_id, id, reached_at)
       SELECT id, @hat, @now FROM instagib_users WHERE id IN (
         SELECT actor_id FROM instagib_audit WHERE event = 'match' AND ts < @release AND actor_id <> ''
         UNION SELECT player_id FROM instagib_stats WHERE total_games > 0 AND updated_at < @release
         UNION SELECT player_id FROM instagib_achievements WHERE id = 'match_1' AND src = 'catchup')`,
    ).run({ hat: FIRST_WAVE, now, release }).changes;
    q('INSERT INTO instagib_meta (k, v) VALUES (?, ?)').run(done, String(release));
    audit({ event: 'shelf.firstwave', detail: { players: n, release } });
    return n;
  })();
}
// At the start; if that is before the release, then at the release, not only at the next start.
export function firstWave(release = RELEASED_2_0): void {
  writeFirstWave(release);
  const early = release - Date.now();
  if (early > 0) setTimeout(guardTimer('first wave', () => writeFirstWave(release)), early + 5).unref();
}

// Once: the perfect matches people played before anybody counted them, from the match
// log. (The old version had no bots; since then the log says who was hit by whom.)
export function catchUpShelf(now = Date.now()): number {
  const done = 'shelf_at';
  if (q('SELECT 1 FROM instagib_meta WHERE k = ?').get(done)) return 0;
  return sqlite.transaction((): number => {
    const all = q(
      `SELECT m.id, COUNT(*) AS n FROM (
         SELECT actor_id AS id, CASE WHEN json_valid(detail) THEN detail ELSE '{}' END AS d FROM instagib_audit WHERE event = 'match' AND actor_id <> '') m
        WHERE json_extract(d, '$.won') = 1 AND json_extract(d, '$.offline') = 0 AND COALESCE(json_extract(d, '$.partial'), 0) = 0
          AND json_extract(d, '$.deaths') + COALESCE(json_extract(d, '$.botDeaths'), 0) = 0
          AND json_extract(d, '$.kills') + COALESCE(json_extract(d, '$.botKills'), 0) >= 10
          AND json_extract(d, '$.kills') >= COALESCE(json_extract(d, '$.botKills'), 0)
          AND EXISTS (SELECT 1 FROM instagib_users u WHERE u.id = m.id)
        GROUP BY m.id`,
    ).all() as { id: string; n: number }[];
    for (const r of all) tallyPerfect(r.id, r.n, now);
    q('INSERT INTO instagib_meta (k, v) VALUES (?, ?)').run(done, String(now));
    return all.length;
  })();
}
