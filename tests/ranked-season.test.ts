// A new season: what everybody reached is kept, the ratings move halfway back, and ten
// matches are worth a title.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { titleById, TITLES } from '../src/game/cosmetics';
import { RANKED_TIERS } from '../src/game/constants';
import { itemDef } from '../src/game/items/catalog';
import { CURRENT_SEASON, seasonName, SEASONS } from '../src/game/items/types';
import { seasonTitleId } from '../src/game/ranked';
import { cardOptions } from '../src/profile/card-options';
import { testEnv } from './helpers/server';

testEnv('ranked-season');
const { sqlite } = await import('../server/sqlite');
// The ladder as it is on the live site, from before there were seasons in it.
sqlite.exec(`CREATE TABLE instagib_ranked (player_id TEXT PRIMARY KEY, user_name TEXT NOT NULL, rating INTEGER NOT NULL DEFAULT 1000, peak INTEGER NOT NULL DEFAULT 1000,
    games INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0, streak INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
  INSERT INTO instagib_ranked VALUES ('veteran', 'veteran', 1234, 1301, 12, 9, 3, 2, 5, 6);`);
const { getRankedLeaderboard, getRankedProfile, recordRankedResult } = await import('../server/db');
const { getInventory } = await import('../server/economy');
const { rankedSeason, turnRankedSeason } = await import('../server/ranked-season');
const { titleTextFor } = await import('../server/cards');

const NEXT = CURRENT_SEASON + 1;
const NOW = seasonName(CURRENT_SEASON);
const put = (id: string, rating: number, peak: number, games: number, inSeason = games) => sqlite.prepare(
  'INSERT OR REPLACE INTO instagib_ranked (player_id, user_name, rating, peak, games, season, season_games, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)').run(id, id, rating, peak, games, CURRENT_SEASON, inSeason);
const titles = (id: string) => (sqlite.prepare("SELECT def FROM instagib_items WHERE owner_id = ? AND origin = 'season'").pluck().all(id) as string[]);

test('a ladder from before seasons: in the current one, with nothing played in it yet', () => {
  assert.deepEqual(sqlite.prepare('SELECT * FROM instagib_ranked').all(), [{ player_id: 'veteran', user_name: 'veteran', rating: 1234, peak: 1301, games: 12, wins: 9, losses: 3, streak: 2, created_at: 5, updated_at: 6, season: CURRENT_SEASON, season_games: 0, back_games: 0 }]);
  sqlite.exec('DELETE FROM instagib_ranked');
});

test('the turn', () => {
  put('gold', 1180, 1240, 34);
  put('low', 800, 1010, 10);
  put('few', 1500, 1520, 9);
  put('back', 1300, 1300, 60, 0); // played none this season
  put('rookie', 1160, 1160, 3);
  assert.equal(turnRankedSeason(1_000).moved, 0); // the same season still
  assert.deepEqual(turnRankedSeason(2_000, NEXT), { moved: 5, titles: 2 });
  const at = (id: string) => { const p = getRankedProfile(id)!; return [p.rating, p.peak, p.games]; };
  assert.deepEqual([at('gold'), at('low'), at('few'), at('back'), at('rookie')], [[1090, 1090, 34], [900, 900, 10], [1250, 1250, 9], [1150, 1150, 60], [1080, 1080, 3]]);
  assert.deepEqual(getRankedLeaderboard(10).map((e) => e.id), ['few', 'back', 'gold', 'low']); // placed stays placed

  // The best rank they had, not the last. Under ten matches: no title.
  assert.deepEqual([titles('gold'), titles('low'), titles('few'), titles('back'), titles('rookie')], [[seasonTitleId(CURRENT_SEASON, 1240)], [seasonTitleId(CURRENT_SEASON, 1010)], [], [], []]);
  assert.deepEqual(rankedSeason('gold', NEXT), { id: NEXT, name: seasonName(NEXT), games: 0, titleAt: 10, last: { name: NOW, rating: 1240, tier: 'Gold', games: 34, title: true } });
  assert.deepEqual(rankedSeason('few', NEXT).last, { name: NOW, rating: 1520, tier: 'Platinum', games: 9, title: false });
  assert.ok(!rankedSeason('back', NEXT).last && !rankedSeason('rookie', NEXT).last && !rankedSeason('', NEXT).last);

  // Once is once, also when the server starts again.
  assert.deepEqual(turnRankedSeason(3_000, NEXT), { moved: 0, titles: 0 });
  assert.equal(titles('gold').length, 1);
});

test('matches count for the season they are played in', () => {
  put('m', 1000, 1000, 20, 0);
  recordRankedResult('m', 'm', 'new', 'new');
  assert.equal(rankedSeason('m').games, 1);
  assert.equal(rankedSeason('new').games, 1);
  assert.equal(rankedSeason('nobody').games, 0);
});

test('the titles: one for each rank, and only its owner sees it', () => {
  assert.equal(new Set(TITLES.map((t) => t.id)).size, TITLES.length);
  for (const s of SEASONS) for (const t of RANKED_TIERS) {
    const id = seasonTitleId(s.id, t.min);
    assert.equal(titleById(id).text, `${s.name} ${t.name}`);
    const d = itemDef(id)!;
    assert.deepEqual([d.slot, d.tradable, d.inCases], ['title', false, false]);
  }
  const id = seasonTitleId(CURRENT_SEASON, 1240);
  assert.equal(titleTextFor('gold', id), `${NOW} Gold`);
  const locker = (who: string) => { const inv = getInventory(who); return cardOptions('title', { entitlements: inv.entitlements, items: inv.items }).filter((o) => o.id.startsWith('title.season')); };
  assert.deepEqual(locker('gold').map((o) => [o.id, o.owned]), [[id, true]]);
  assert.deepEqual(locker('few'), []);
});
