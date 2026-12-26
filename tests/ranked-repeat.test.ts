// The same two again: half, a quarter, then nothing until the next day.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { answer, pairs, type One } from './helpers/ranked';
import { account, player, rawClient, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('ranked-repeat');
const { sqlite } = await import('../server/sqlite');
const { dropOldMeetings, noteMeeting, oneSidedPairs, worthOf } = await import('../server/ranked-pairs');
let server: TestServer;
before(async () => { server = await startServer({ MATCH_TIME_LIMIT_SEC: '12' }); });
after(async () => { await server.stop(); });

const row = (id: string) => sqlite.prepare('SELECT rating, games FROM instagib_ranked WHERE player_id = ?').get(id) as { rating: number; games: number } | undefined;

test('1, a half, a quarter, nothing, and all of it again the next day (UTC)', () => {
  const late = Date.UTC(2026, 5, 1, 23, 59), next = Date.UTC(2026, 5, 2, 0, 0);
  const worth = worthOf('x', 'y', late);
  assert.deepEqual(worth, { counts: 1, day: '2026-06-01' });
  const seen: number[] = [];
  for (let i = 0; i < 5; i++) {
    seen.push(worthOf(i % 2 ? 'x' : 'y', i % 2 ? 'y' : 'x', late).counts);
    noteMeeting(i % 2 ? 'x' : 'y', i % 2 ? 'y' : 'x', worth.day);
  }
  assert.deepEqual(seen, [1, 0.5, 0.25, 0, 0]);
  assert.equal(worthOf('x', 'z', late).counts, 1); // somebody else
  assert.equal(worthOf('x', 'y', next).counts, 1);
  // Made before midnight, over after it: it was yesterday's.
  noteMeeting('x', 'y', worth.day);
  assert.equal(worthOf('x', 'y', next).counts, 1);
});

test('staff see who always beats whom; after 30 days it is gone', async () => {
  const now = Date.UTC(2026, 7, 20, 12);
  await account('boss', 'BossReg');
  await account('alt', 'AltReg');
  await account('fair', 'FairReg');
  for (let d = 0; d < 5; d++) for (let i = 0; i < 2; i++) {
    noteMeeting('boss', 'alt', `2026-08-1${d}`);
    noteMeeting(i ? 'boss' : 'fair', i ? 'fair' : 'boss', `2026-08-1${d}`);
  }
  noteMeeting('alt', 'boss', '2026-08-15');
  noteMeeting('boss', 'alt', '2026-06-01'); // long ago
  assert.deepEqual(oneSidedPairs(now), [{ winner: 'BossReg', winnerId: 'boss', loser: 'AltReg', loserId: 'alt', games: 11, wins: 10, lastDay: '2026-08-15' }]);
  assert.ok(dropOldMeetings(now) >= 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) FROM instagib_ranked_pairs WHERE day < '2026-07-21'").pluck().get(), 0);
  assert.equal(oneSidedPairs(now).length, 1);
  assert.equal(dropOldMeetings(now + 40 * 86_400_000) > 0, true);
  assert.deepEqual(oneSidedPairs(now), []);
});

const pair = pairs(() => server);
const again = async (m: { a: One; b: One }): Promise<string> => {
  for (const p of [m.a, m.b]) { p.menu.messages.length = 0; p.menu.send({ type: 'ranked-queue' }); }
  const [x, y] = await Promise.all([m.a, m.b].map((p) => p.menu.wait('matched', 10_000)));
  assert.equal(x.roomId, y.roomId);
  return x.roomId;
};

test('real matches: the rating moves less each time, also across a restart', { timeout: 60_000 }, async () => {
  const m = await pair();
  const counts: number[] = [], gains: number[] = [];
  for (let i = 0, roomId = m.roomId; i < 3; i++) {
    if (i === 2) { // the count is not only in memory
      await server.stop();
      server = await startServer({ MATCH_TIME_LIMIT_SEC: '12' });
      for (const p of [m.a, m.b]) p.menu = await rawClient(server, p.cookie);
    }
    if (i > 0) roomId = await again(m);
    const [pa, pb] = [await rawClient(server, m.a.cookie), await rawClient(server, m.b.cookie)];
    for (const c of [pa, pb]) assert.equal(await answer(c, { type: 'join', roomId }), 'joined');
    pb.send({ type: 'leave' });
    const r = await pa.wait('ranked-result');
    counts.push(r.counts);
    gains.push(r.rating.winner.delta);
    assert.equal(r.reduced, i > 0);
    for (const c of [pa, pb]) c.ws.close();
  }
  assert.deepEqual(counts, [1, 0.5, 0.25]);
  assert.ok(gains[0] > gains[1] && gains[1] > gains[2] && gains[2] > 0, gains.join());
  assert.equal(row(m.a.id)?.games, 3);
});

test('the fourth goes on like any match, and leaves the ladder alone', { timeout: 60_000 }, async () => {
  const one = async (id: string, name: string): Promise<One> => { const cookie = await account(id, name); return { id, name, cookie, menu: await rawClient(server, cookie) }; };
  const m = { a: await one('fourth_a', 'FourthAnna'), b: await one('fourth_b', 'FourthBert') };
  for (let i = 0; i < 3; i++) noteMeeting(m.b.id, m.a.id, worthOf(m.a.id, m.b.id, Date.now()).day);
  const roomId = await again(m);
  const [pa, pb] = [await player(server, roomId, m.a.cookie), await player(server, roomId, m.b.cookie)];
  pa.approach = 'nearest';
  const r = await until('the result', () => { pa.shootAt(); return pa.events.find((e) => e.type === 'ranked-result')?.data; }, 45_000);
  assert.deepEqual([r.counts, r.rating, r.won, r.forfeit], [0, null, true, false]);
  assert.deepEqual([row(m.a.id), row(m.b.id)], [undefined, undefined]);
  const paid = await until('XP', () => pa.events.find((e) => e.type === 'progression')?.data);
  assert.ok(paid.xpGained > 0);
  const stats = await until('stats', () => sqlite.prepare('SELECT total_games AS games, total_wins AS wins FROM instagib_stats WHERE player_id = ?').get(m.a.id) as { games: number; wins: number } | undefined);
  assert.deepEqual(stats, { games: 1, wins: 1 });
  for (const p of [pa, pb]) p.dispose();
});
