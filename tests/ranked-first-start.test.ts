// The first start of this version on the live site's database: the ladder there knows no
// seasons. Nobody's rating may move, and nobody gets a title for it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CURRENT_SEASON } from '../src/game/items/types';
import { startServer, testEnv } from './helpers/server';

testEnv('ranked-first-start');
const { sqlite } = await import('../server/sqlite');
// The table exactly as the live version makes it (server/db.ts at db79812).
sqlite.exec(`
CREATE TABLE IF NOT EXISTS instagib_ranked (
  player_id  TEXT PRIMARY KEY,
  user_name  TEXT NOT NULL,
  rating     INTEGER NOT NULL DEFAULT 1000,
  peak       INTEGER NOT NULL DEFAULT 1000,
  games      INTEGER NOT NULL DEFAULT 0,
  wins       INTEGER NOT NULL DEFAULT 0,
  losses     INTEGER NOT NULL DEFAULT 0,
  streak     INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ranked_rating ON instagib_ranked(rating);`);
type Row = Record<string, string | number>;
const LONG_AGO = Date.UTC(2026, 9, 1);
const add = sqlite.prepare('INSERT INTO instagib_ranked VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
for (const [id, rating, peak, games, wins, streak, at] of [
  ['top', 2143, 2190, 312, 201, 4, Date.now()], ['mid', 1187, 1240, 34, 18, -2, LONG_AGO], ['odd', 1001, 1016, 10, 5, 1, Date.now()],
  ['low', 611, 1000, 57, 9, -11, Date.now()], ['new', 1038, 1038, 2, 2, 2, Date.now()], ['none', 1000, 1000, 0, 0, 0, LONG_AGO],
] as const) add.run(id, `N_${id}`, rating, peak, games, wins, games - wins, streak, LONG_AGO, at);
const ladder = () => sqlite.prepare('SELECT * FROM instagib_ranked ORDER BY player_id').all() as Row[];
const before = ladder();

test('every rating stays exactly as it is, also at the second start', { timeout: 60_000 }, async () => {
  for (const start of ['first', 'second']) {
    const server = await startServer();
    try {
      const { entries, season } = await (await fetch(`${server.http}/api/ranked/leaderboard`)).json() as { entries: { id: string; rating: number }[]; season: { id: number; last?: object } };
      assert.deepEqual(entries.map((e) => [e.id, e.rating]), [['top', 2143], ['mid', 1187], ['odd', 1001], ['low', 611]], start);
      assert.deepEqual([season.id, season.last], [CURRENT_SEASON, undefined]);
    } finally { await server.stop(); }
    assert.deepEqual(ladder(), before.map((r) => ({ ...r, season: CURRENT_SEASON, season_games: 0, back_games: 0 })), start);
    assert.equal(sqlite.prepare('SELECT COUNT(*) FROM instagib_ranked_seasons').pluck().get(), 0);
    assert.equal(sqlite.prepare("SELECT COUNT(*) FROM instagib_items WHERE def LIKE 'title.season%'").pluck().get(), 0);
    assert.equal(sqlite.prepare("SELECT COUNT(*) FROM instagib_audit WHERE event = 'ranked.season'").pluck().get(), 0);
  }
});
