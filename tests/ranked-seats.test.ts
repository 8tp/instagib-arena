// A ranked match is for the two accounts it was made for.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { answer, pairs, type One } from './helpers/ranked';
import { account, createRoom, pause, player, rawClient, startServer, testEnv, until, type RawClient, type TestServer } from './helpers/server';

testEnv('ranked-seats');
const { sqlite } = await import('../server/sqlite');
const { createGuest } = await import('../server/guests');
const { createSession } = await import('../server/db');
const NO_SHOW = 4_000;
let server: TestServer;
before(async () => { server = await startServer({ RANKED_NO_SHOW_MS: String(NO_SHOW) }); });
after(async () => { await server.stop(); });

const pair = pairs(() => server);
const watch = async (c: RawClient, roomId: string) => { c.send({ type: 'spectate', roomId }); await c.wait('spectating'); };
const rated = (...who: One[]) => who.map((p) => sqlite.prepare('SELECT games FROM instagib_ranked WHERE player_id = ?').pluck().get(p.id) ?? 0);
const played = (p: One) => sqlite.prepare('SELECT total_games FROM instagib_stats WHERE player_id = ?').pluck().get(p.id) ?? 0;

test('ranked seats', { concurrency: true, timeout: 55_000 }, async (t) => {
  await Promise.all([
    t.test('nobody else gets in, whichever way they ask', async () => {
      const { roomId, a, b } = await pair();
      const guestId = createGuest('Wisp');
      createSession('guest-of-ranked', guestId, Date.now());
      const others = await Promise.all(['', 'guest-of-ranked', await account('outsider', 'OutsiderReg')].map((cookie) => rawClient(server, cookie)));
      const allRefused = async (when: string) => {
        for (const c of others) {
          for (const ask of [{ type: 'join', roomId }, { type: 'resume', roomId }, { type: 'resume', roomId, token: 'made-up' }]) assert.equal(await answer(c, ask), 'ranked', when);
        }
      };
      await allRefused('nobody is there yet');
      const pa = await player(server, roomId, a.cookie);
      await until('the first', () => pa.joins === 1);
      const list = others[0];
      list.send({ type: 'ranked-rooms' }); // the list for watching says where
      assert.ok(JSON.stringify(await list.wait('ranked-rooms')).includes(roomId));
      await allRefused('one seat is free');
      for (const c of others) await watch(c, roomId);
      await allRefused('from the stands');
      const pb = await player(server, roomId, b.cookie);
      await until('both', () => pb.joins === 1 && pa.net.remotes.size === 1);
      await allRefused('both are there');
      assert.deepEqual([pa.net.remotes.size, pb.net.remotes.size, pa.fails, pb.fails], [1, 1, [], []]);
      for (const p of [pa, pb]) p.dispose();
      for (const c of others) c.ws.close();
    }),

    t.test('the same account in a second tab', async () => {
      const { roomId, a, b } = await pair();
      const first = await player(server, roomId, a.cookie);
      await until('them', () => first.joins === 1);
      const second = await rawClient(server, a.cookie);
      assert.equal(await answer(second, { type: 'join', roomId }), 'duplicate');
      await watch(second, roomId);
      assert.equal(await answer(second, { type: 'join', roomId }), 'duplicate');
      const other = await player(server, roomId, b.cookie);
      await until('both', () => other.joins === 1 && first.net.remotes.size === 1);
      for (const p of [first, other]) p.dispose();
      second.ws.close();
    }),

    t.test('losing the connection: back in time, or a loss', async () => {
      const { roomId, a, b } = await pair();
      const pa = await rawClient(server, a.cookie), pb = await rawClient(server, b.cookie);
      assert.deepEqual([await answer(pa, { type: 'join', roomId }), await answer(pb, { type: 'join', roomId })], ['joined', 'joined']);
      const token = async (cookie: string) => { const c = await rawClient(server, cookie); return { c, token: (await c.wait('welcome')).resumeToken as string }; };
      // With their token, and from another browser without one.
      const seat = await token(b.cookie);
      pb.ws.close(); await pause(200);
      assert.equal(await answer(seat.c, { type: 'resume', roomId, token: 'lost' }), 'joined');
      seat.c.ws.close(); await pause(200);
      // Their token in somebody else's hands is worth nothing.
      const thief = await rawClient(server, await account('thief', 'ThiefReg'));
      assert.equal(await answer(thief, { type: 'resume', roomId, token: seat.token }), 'ranked');
      const back = await rawClient(server, b.cookie);
      assert.equal(await answer(back, { type: 'resume', roomId, token: seat.token }), 'joined');
      assert.deepEqual(rated(a, b), [0, 0]);
      back.ws.close();
      const keep = setInterval(() => pa.send({ type: 'ping', ts: 1 }), 1_000);
      const result = await pa.wait('ranked-result', 32_000); // 20 s to come back
      clearInterval(keep);
      assert.deepEqual([result.forfeit, result.winnerName, rated(a, b)], [true, 'Player_' + a.id.slice(1), [1, 1]]);
      const late = await rawClient(server, b.cookie);
      assert.equal(await answer(late, { type: 'resume', roomId, token: seat.token }), 'gone'); // not into a finished match
      for (const c of [pa, thief, late]) c.ws.close();
    }),

    t.test('a dead line: the seat goes to their new one, or waits as long as for any other', async () => {
      const { roomId, a, b } = await pair();
      const pa = await rawClient(server, a.cookie), pb = await rawClient(server, b.cookie);
      const token = (await pb.wait('welcome')).resumeToken as string;
      assert.deepEqual([await answer(pa, { type: 'join', roomId }), await answer(pb, { type: 'join', roomId })], ['joined', 'joined']);
      const thief = await rawClient(server, await account('thief2', 'ThiefTwo'));
      assert.equal(await answer(thief, { type: 'resume', roomId, token }), 'ranked');
      assert.equal(pb.ws.readyState, pb.ws.OPEN);
      // Another network: the old line still looks open to the server.
      const next = await rawClient(server, b.cookie);
      const token2 = (await next.wait('welcome')).resumeToken as string;
      assert.equal(await answer(next, { type: 'resume', roomId, token }), 'joined');
      await until('the old line to close', () => pb.ws.readyState === pb.ws.CLOSED);
      // This one falls silent without closing.
      (next.ws as unknown as { _autoPong: boolean })._autoPong = false;
      const silent = Date.now();
      await until('the server to give up on it', () => next.ws.readyState === next.ws.CLOSED, 17_000);
      assert.ok(Date.now() - silent > 9_000);
      const last = await rawClient(server, b.cookie);
      assert.equal(await answer(last, { type: 'resume', roomId, token: token2 }), 'joined');
      assert.ok(!pa.last('ranked-result'));
      assert.deepEqual(rated(a, b), [0, 0]);
      for (const c of [pa, thief, last]) c.ws.close();
    }),

    t.test('both late', async () => {
      const { roomId, a, b } = await pair();
      await pause(NO_SHOW + 2_000);
      const pa = await player(server, roomId, a.cookie);
      await pause(1_500);
      const pb = await player(server, roomId, b.cookie);
      await until('both', () => pa.joins === 1 && pb.joins === 1 && pa.net.remotes.size === 1);
      await pause(NO_SHOW + 2_000); // and nobody is sent away later
      assert.deepEqual([pa.net.remotes.size, pa.fails, pb.fails], [1, [], []]);
      for (const p of [pa, pb]) p.dispose();
    }),

    t.test('one never comes', async () => {
      const { roomId, a, b } = await pair();
      const pa = await rawClient(server, a.cookie);
      const from = Date.now();
      assert.equal(await answer(pa, { type: 'join', roomId }), 'joined');
      assert.equal((await pa.wait('join-failed', NO_SHOW + 4_000)).reason, 'no-show');
      assert.ok(Date.now() - from >= NO_SHOW);
      assert.ok(!pa.last('ranked-result') && !pa.last('progression'));
      assert.equal(await answer(await rawClient(server, b.cookie), { type: 'join', roomId }), 'gone'); // too late now
      assert.deepEqual([rated(a, b), played(a), played(b)], [[0, 0], 0, 0]);
      // Nothing holds them back from the next one.
      a.menu.send({ type: 'ranked-queue' });
      await until('in line', () => a.menu.last('ranked-status')?.state === 'searching');
      a.menu.send({ type: 'ranked-cancel' });
      for (const c of [pa, a.menu, b.menu]) c.ws.close();
    }),
  ]);
});

test('going away before the opponent came is not a match', { timeout: 20_000 }, async () => {
  const { roomId, a, b } = await pair();
  const pa = await rawClient(server, a.cookie);
  assert.equal(await answer(pa, { type: 'join', roomId }), 'joined');
  await pause(500);
  pa.send({ type: 'leave' });
  await pause(200);
  assert.equal(await answer(pa, { type: 'join', roomId }), 'joined'); // they may still change their mind
  pa.send({ type: 'leave' });
  await pause(300);
  assert.deepEqual([rated(a, b), played(a)], [[0, 0], 0]);
  pa.ws.close();
});

test('still theirs after a restart', { timeout: 30_000 }, async () => {
  const { roomId, a, b } = await pair();
  const before = await rawClient(server, a.cookie);
  assert.equal(await answer(before, { type: 'join', roomId }), 'joined');
  await server.stop();
  server = await startServer({ RANKED_NO_SHOW_MS: String(NO_SHOW) });
  const other = await rawClient(server, await account('passer', 'PasserReg'));
  assert.equal(await answer(other, { type: 'join', roomId }), 'ranked');
  const [pa, pb] = [await rawClient(server, a.cookie), await rawClient(server, b.cookie)];
  assert.deepEqual([await answer(pa, { type: 'resume', roomId }), await answer(pb, { type: 'resume', roomId })], ['joined', 'joined']);
  assert.deepEqual(rated(a, b), [0, 0]);
  for (const c of [other, pa, pb]) c.ws.close();
});

test('full and link-only matches', { timeout: 30_000 }, async () => {
  const roomId = await createRoom(server, { isPublic: false, mode: 'duel', mapId: 'causeway' });
  const [one, two] = [await rawClient(server), await rawClient(server)];
  assert.deepEqual([await answer(one, { type: 'join', roomId }), await answer(two, { type: 'join', roomId })], ['joined', 'joined']);
  const other = await rawClient(server);
  const asks = [{ type: 'join', roomId }, { type: 'resume', roomId }, { type: 'resume', roomId, token: 'made-up' }];
  for (const ask of asks) assert.equal(await answer(other, ask), 'full');
  await watch(other, roomId);
  for (const ask of asks) assert.equal(await answer(other, ask), 'full');
  two.ws.close(); // their seat is kept for them
  await pause(300);
  for (const ask of asks) assert.equal(await answer(other, ask), 'full');
  // Only who has the link knows where it is.
  const stranger = await rawClient(server, await account('stranger', 'StrangerReg'));
  stranger.send({ type: 'list' });
  stranger.send({ type: 'ranked-rooms' });
  stranger.send({ type: 'quickmatch', mode: 'duel' });
  await Promise.all(['rooms', 'presence', 'ranked-rooms', 'matched', 'friends'].map((type) => stranger.wait(type)));
  assert.ok(!JSON.stringify(stranger.messages).includes(roomId));
  for (const c of [one, other, stranger]) c.ws.close();
});
