// The numbers on a player's card, the Stats page and the leaderboard.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bestAccuracy, statsFrom } from '../src/game/card-stats';
import { testEnv } from './helpers/server';

testEnv('card-stats');
const { sqlite } = await import('../server/sqlite');
await import('../server/db');
const { cardNumbers } = await import('../server/cards');

test('an accuracy that was never measured is a dash, not 0%', () => {
  sqlite.prepare("INSERT INTO instagib_stats (player_id, user_name, total_kills, created_at, updated_at) VALUES ('old', 'old', 671, 1, 1)").run();
  const n = cardNumbers('old');
  assert.equal(n.kills, 671);
  assert.equal(bestAccuracy(n.accuracy), '–');
  assert.deepEqual(statsFrom(['kills', 'accuracy'], n).map((s) => s.value), ['671', '–']);
  assert.deepEqual([null, undefined, 0.4, 0.6, 38.2].map(bestAccuracy), ['–', '–', '–', '1%', '38%']);
});
