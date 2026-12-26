// The first five ranked matches: bigger steps, and nobody sees a number before the last.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { statsFrom } from '../src/game/card-stats';
import { PLACEMENT_GAMES } from '../src/game/ranked';
import { testEnv } from './helpers/server';

testEnv('ranked-placement');
const { sqlite } = await import('../server/sqlite');
const { getRankedLeaderboard, getRankedProfile, getRankedRating, recordRankedResult } = await import('../server/db');
const { cardNumbers } = await import('../server/cards');
const { clearRankedTitles, rankedTitle } = await import('../server/ranked-title');

const put = (id: string, rating: number, games: number) => sqlite.prepare(
  'INSERT OR REPLACE INTO instagib_ranked (player_id, user_name, rating, peak, games, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?)').run(id, id, rating, rating, games, Date.now());
const title = (id: string) => { clearRankedTitles(); return rankedTitle(id); };
const card = (id: string) => statsFrom(['rating'], cardNumbers(id))[0].value;

test('five steps, each smaller than the one before; whoever they meet moves half', () => {
  const moved: number[] = [], theirs: number[] = [];
  for (let i = 0; i < PLACEMENT_GAMES + 1; i++) {
    put('old', getRankedRating('new'), 30); // as good as they are now: half of the step
    const r = recordRankedResult('new', 'new', 'old', 'old')!;
    moved.push(r.winner.delta);
    theirs.push(r.loser.delta);
  }
  assert.deepEqual(moved, [80, 60, 45, 35, 25, 20]);
  assert.deepEqual(theirs, [-6, -6, -6, -6, -6, -12]);
  // Two who are both new: each their own step.
  const r = recordRankedResult('n1', 'n1', 'n2', 'n2')!;
  assert.deepEqual([r.winner.delta, r.loser.delta], [80, -80]);
  // The same two again today: placement counts less as well.
  assert.equal(recordRankedResult('n3', 'n3', 'n4', 'n4', Date.now(), 0.5)!.winner.delta, 40);
});

test('back after a month: three matches with bigger steps, for them alone', () => {
  const DAY = 86_400_000, now = Date.now();
  const moved = (at: number) => {
    const r = getRankedRating('away');
    for (const id of ['steady', 'away']) sqlite.prepare('UPDATE instagib_ranked SET rating = ? WHERE player_id = ?').run(r, id);
    const { winner, loser } = recordRankedResult('away', 'away', 'steady', 'steady', at)!;
    return [winner.delta, loser.delta];
  };
  put('away', 1200, 40); put('steady', 1200, 40);
  sqlite.prepare('UPDATE instagib_ranked SET updated_at = ?').run(now - 29 * DAY);
  assert.deepEqual(moved(now), [12, -12]); // 29 days is nothing
  sqlite.prepare("UPDATE instagib_ranked SET updated_at = ? WHERE player_id = 'away'").run(now - 31 * DAY);
  assert.deepEqual([1, 2, 3, 4].map((h) => moved(now + h)), [[40, -12], [33, -12], [25, -12], [12, -12]]);
  // Somebody who was still in placement goes on with that.
  put('half', 1000, 2);
  assert.equal(recordRankedResult('half', 'half', 'x', 'x', now)!.winner.delta, 45);
});

test('until the fifth: no rating, no rank and no place on the ladder, but how far along', () => {
  sqlite.exec('DELETE FROM instagib_ranked');
  put('steady', 1100, 40);
  sqlite.prepare("INSERT OR IGNORE INTO instagib_stats (player_id, user_name, created_at, updated_at) VALUES ('rookie', 'rookie', 1, 1)").run();
  assert.deepEqual([title('rookie'), card('rookie')], ['', 'Unranked']);
  for (let n = 1; n < PLACEMENT_GAMES; n++) {
    put(`o${n}`, 1300, 20);
    const r = recordRankedResult('rookie', 'rookie', `o${n}`, `o${n}`)!;
    assert.deepEqual([r.winner.placement, r.winner.rank], [{ n, of: PLACEMENT_GAMES }, 0]);
    assert.deepEqual([getRankedProfile('rookie')!.provisional, getRankedProfile('rookie')!.rank], [true, 0]);
    assert.ok(!getRankedLeaderboard(50).some((e) => e.id === 'rookie'));
    assert.deepEqual([title('rookie'), card('rookie')], [`Placement ${n} of 5`, `${n} of 5`]);
  }
  // Far above the steady one by now, who isn't pushed down by somebody nobody can see.
  assert.ok(getRankedRating('rookie') > 1300);
  const above = getRankedLeaderboard(50).filter((e) => e.rating > 1100).length;
  assert.equal(getRankedProfile('steady')!.rank, above + 1);
  put('o5', 1300, 20);
  const last = recordRankedResult('rookie', 'rookie', 'o5', 'o5')!.winner;
  assert.deepEqual([last.placement, last.rank], [{ n: 5, of: 5 }, 1]);
  const p = getRankedProfile('rookie')!;
  assert.deepEqual([p.provisional, p.rank, p.peak], [false, 1, p.rating]); // the best is counted from here
  assert.ok(getRankedLeaderboard(50)[0].id === 'rookie');
  assert.deepEqual([title('rookie'), card('rookie')], ['#1', p.rating.toLocaleString('en-US')]);
});
