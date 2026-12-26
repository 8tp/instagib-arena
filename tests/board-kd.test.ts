// The K/D board: kills / deaths, from 100 kills, the same K/D by kills.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { account, testEnv } from './helpers/server';

testEnv('board-kd');
const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');

const PLAYERS: [id: string, kills: number, deaths: number][] = [
  ['even', 300, 300], ['sharp', 100, 40], ['busy', 1000, 400], ['clean', 100, 0], ['short', 99, 1],
];
for (const [id, kills, deaths] of PLAYERS) {
  await account(id, `${id}Player`);
  db.recordMatch({ playerId: id, userName: `${id}Player`, kills: 1, deaths: 1, wins: 0, bestStreak: 1, headshots: 0, shotsFired: 1, shotsHit: 1, accuracy: 1, offline: false, finished: true, place: 1, players: 4, now: Date.now() });
  for (const table of ['instagib_stats', 'instagib_period_stats']) sqlite.prepare(`UPDATE ${table} SET total_kills = ?, total_deaths = ? WHERE player_id = ?`).run(kills, deaths, id);
}

for (const window of ['all', 'weekly', 'daily'] as const) {
  test(`K/D, ${window}`, () => {
    const board = db.getLeaderboard({ sort: 'kd', limit: 25, window });
    assert.deepEqual(board.map((e) => [e.id, e.kd]), [['clean', 100], ['busy', 2.5], ['sharp', 2.5], ['even', 1]]);
    const place = (id: string) => db.getPlayerRank(id, 'kd', window)?.rank;
    assert.deepEqual(['clean', 'busy', 'sharp', 'even', 'short', 'nobody'].map(place), [1, 2, 2, 4, 0, undefined]);
  });
}
