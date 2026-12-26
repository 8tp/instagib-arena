// Every way a ranked match can end, and what it does to the two ratings.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mapById } from '../src/game/arena-map-data';
import { answer, pairs, type One, type Pair } from './helpers/ranked';
import { pause, player, rawClient, startServer, testEnv, until, type Player, type RawClient, type TestServer } from './helpers/server';

testEnv('ranked-ways-out');
const { sqlite } = await import('../server/sqlite');
await import('../server/db'); // the tables, before two servers want to make them at once
const GRACE = 2_500; // to come back in
const SWEEP = 5_000; // how often the server looks who didn't
const IDLE = 10_000;
const LIMIT = 20; // s
const running = new Set<TestServer>(); // one left behind keeps this process alive
const start = async (env: Record<string, string> = {}) => { const s = await startServer(env); running.add(s); return s; };
let quick: TestServer, timed: TestServer;
before(async () => {
  await Promise.all([
    start({ MAX_WS_PER_IP: '80', RESUME_GRACE_MS: String(GRACE) }).then((s) => { quick = s; }),
    start({ MAX_WS_PER_IP: '80', AFK_TIMEOUT_MS: String(IDLE), MATCH_TIME_LIMIT_SEC: String(LIMIT) }).then((s) => { timed = s; }),
  ]);
});
after(async () => { await Promise.all([...running].map((s) => s.stop())); });

const rating = (p: One): number => (sqlite.prepare('SELECT rating FROM instagib_ranked WHERE player_id = ?').pluck().get(p.id) as number | undefined) ?? 1000;
const games = (p: One): number => (sqlite.prepare('SELECT games FROM instagib_ranked WHERE player_id = ?').pluck().get(p.id) as number | undefined) ?? 0;
const won = (w: One, l: One) => { assert.deepEqual([games(w), games(l)], [1, 1]); assert.ok(rating(w) > 1000 && rating(l) < 1000, `${rating(w)} to ${rating(l)}`); };
const nothing = ({ a, b }: Pair) => assert.deepEqual([games(a), games(b), rating(a), rating(b)], [0, 0, 1000, 1000]);

const sit = async (server: TestServer, p: One, ask: object): Promise<{ c: RawClient }> => {
  const c = await rawClient(server, p.cookie);
  assert.equal(await answer(c, ask), 'joined');
  return { c };
};
const onQuick = pairs(() => quick), onTimed = pairs(() => timed);
async function begin(): Promise<Pair & { pa: RawClient; pb: RawClient; back: (p: One) => Promise<{ c: RawClient; said: string }> }> {
  const m = await onQuick();
  const [{ c: pa }, { c: pb }] = [await sit(quick, m.a, { type: 'join', roomId: m.roomId }), await sit(quick, m.b, { type: 'join', roomId: m.roomId })];
  const back = async (p: One) => { const c = await rawClient(quick, p.cookie); return { c, said: await answer(c, { type: 'resume', roomId: m.roomId, token: 'lost' }) }; };
  return { ...m, pa, pb, back };
}
const result = (c: RawClient) => c.last('ranked-result');
const theResult = (p: Player) => p.events.find((e) => e.type === 'ranked-result')?.data;

test('ways out', { concurrency: true, timeout: 110_000 }, async (t) => {
  await Promise.all([
    t.test('both begin at a start: waiting gives nobody a better place', async () => {
      const m = await onQuick();
      const pa = await player(quick, m.roomId, m.a.cookie);
      await pause(1_500); // looking around
      const { c } = await sit(quick, m.b, { type: 'join', roomId: m.roomId });
      const at = await until('a start', () => pa.events.find((e) => e.type === 'respawn')?.data);
      assert.equal(at.reason, 'match');
      const starts = mapById(pa.mapId).duel!; // the map's two places, out of each other's sight
      const other = c.last('joined').spawn;
      for (const s of [at, other]) assert.ok(starts.some((x) => Math.hypot(x.x - s.x, x.z - s.z) < 0.01), JSON.stringify(s));
      assert.ok(Math.hypot(at.x - other.x, at.z - other.z) > 5);
      assert.ok(!theResult(pa));
      pa.dispose();
      c.ws.close();
    }),

    t.test('leaving is a loss, and there is no way back in', async () => {
      const m = await begin();
      m.pb.send({ type: 'leave' });
      const r = await m.pa.wait('ranked-result');
      assert.deepEqual([r.forfeit, r.winnerName, r.loserName], [true, m.a.name, m.b.name]);
      won(m.a, m.b);
      assert.equal((await m.back(m.b)).said, 'gone');
      m.pa.send({ type: 'leave' }); // the winner goes too: that changes nothing
      await pause(500);
      won(m.a, m.b);
    }),

    t.test('dropped and back in time: it goes on', async () => {
      const m = await begin();
      m.pb.ws.close();
      await pause(1_000);
      const { c, said } = await m.back(m.b);
      assert.equal(said, 'joined');
      await pause(GRACE + SWEEP);
      assert.ok(!result(m.pa) && !result(c));
      nothing(m);
    }),

    t.test('dropped for good is a loss', async () => {
      const m = await begin();
      m.pa.ws.close();
      const r = await m.pb.wait('ranked-result', GRACE + SWEEP + 3_000);
      assert.deepEqual([r.forfeit, r.winnerName], [true, m.b.name]);
      won(m.b, m.a);
    }),

    t.test('both dropped, neither back: nobody’s', async () => {
      const m = await begin();
      m.pa.ws.close();
      await pause(300);
      m.pb.ws.close();
      await pause(GRACE + SWEEP + 1_500);
      nothing(m);
      for (const p of [m.a, m.b]) assert.equal((await m.back(p)).said, 'gone');
      nothing(m);
    }),

    t.test('both dropped, one back: they win once the other’s time is up', async () => {
      const m = await begin();
      m.pa.ws.close();
      m.pb.ws.close();
      await pause(1_000);
      const { c, said } = await m.back(m.b);
      assert.equal(said, 'joined');
      assert.ok(!result(c));
      await c.wait('ranked-result', GRACE + SWEEP + 3_000);
      won(m.b, m.a);
    }),

    t.test('leaving while the other one is away: theirs if they come back', async () => {
      const m = await begin();
      m.pb.ws.close();
      await pause(200);
      m.pa.send({ type: 'leave' });
      await pause(300);
      nothing(m);
      assert.equal((await m.back(m.a)).said, 'gone'); // they had their chance
      const { c, said } = await m.back(m.b);
      assert.equal(said, 'joined');
      const r = await c.wait('ranked-result');
      assert.deepEqual([r.forfeit, r.winnerName], [true, m.b.name]);
      won(m.b, m.a);
    }),

    t.test('leaving while the other one is away, for good: nobody’s', async () => {
      const m = await begin();
      m.pb.ws.close();
      await pause(200);
      m.pa.send({ type: 'leave' });
      await pause(GRACE + SWEEP + 1_500);
      assert.equal((await m.back(m.b)).said, 'gone');
      nothing(m);
    }),

    t.test('idle: a loss to somebody who plays', async () => {
      const m = await onTimed();
      const pa = await player(timed, m.roomId, m.a.cookie);
      const { c } = await sit(timed, m.b, { type: 'join', roomId: m.roomId });
      const r = await until('the result', () => theResult(pa), IDLE + SWEEP + 3_000);
      assert.deepEqual([r.forfeit, r.winnerName], [true, m.a.name]);
      won(m.a, m.b);
      pa.dispose();
      c.ws.close();
    }),

    t.test('both idle: nobody’s', async () => {
      const m = await onTimed();
      const seats = [await sit(timed, m.a, { type: 'join', roomId: m.roomId }), await sit(timed, m.b, { type: 'join', roomId: m.roomId })];
      const gone = seats.map(({ c }) => new Promise((done) => c.ws.once('close', done)));
      await Promise.all(gone);
      await pause(500);
      nothing(m);
    }),

    t.test('leaving an idle one: theirs once they wake up', async () => {
      const m = await onTimed();
      const pa = await player(timed, m.roomId, m.a.cookie);
      pa.hold = true;
      const { c } = await sit(timed, m.b, { type: 'join', roomId: m.roomId });
      await pause(IDLE / 2 + 1_500);
      c.send({ type: 'leave' });
      await pause(1_000);
      nothing(m);
      pa.hold = false;
      await until('the result', () => theResult(pa), 4_000);
      won(m.a, m.b);
      pa.dispose();
    }),

    t.test('time is up: whoever is ahead', async () => {
      const m = await onTimed();
      const [pa, pb] = [await player(timed, m.roomId, m.a.cookie), await player(timed, m.roomId, m.b.cookie)];
      await until('the clock', () => (pa.net.match?.endsAtClient ?? 0) > Date.now() + (LIMIT - 2) * 1000);
      const ends = pa.net.match!.endsAtClient!;
      pa.approach = 'nearest';
      await until('a frag', () => { pa.shootAt(); return pa.net.localFrags === 1; }, LIMIT * 1000);
      pa.approach = null;
      assert.ok(!theResult(pa));
      const r = await until('the result', () => theResult(pa), LIMIT * 1000 + 3_000);
      assert.ok(Date.now() >= ends - 200, 'before the time was up');
      assert.deepEqual([r.forfeit, r.winnerName, r.winnerFrags, r.loserFrags], [false, m.a.name, 1, 0]);
      won(m.a, m.b);
      for (const p of [pa, pb]) p.dispose();
    }),

    t.test('time is up while one is away: they are told when they come back', async () => {
      const m = await onTimed();
      const [pa, pb] = [await player(timed, m.roomId, m.a.cookie), await player(timed, m.roomId, m.b.cookie)];
      pa.approach = 'nearest';
      await until('a frag', () => { pa.shootAt(); return pa.net.localFrags > 0; }, LIMIT * 1000);
      pa.approach = null;
      const line = () => (pb.net as unknown as { ws: { terminate: () => void } }).ws;
      const cut = setInterval(() => { if (Date.now() > pa.net.match!.endsAtClient! - 400 && !theResult(pa)) line()?.terminate(); }, 50); // and again, should they be back too soon
      const r = await until('the result', () => theResult(pa), LIMIT * 1000 + 3_000);
      clearInterval(cut);
      assert.equal(r.forfeit, false);
      const told = await until('the result for the one who was away', () => theResult(pb), 10_000);
      assert.deepEqual([told.won, told.forfeit, told.winnerName, told.loserName], [false, false, m.a.name, m.b.name]);
      won(m.a, m.b);
      for (const p of [pa, pb]) p.dispose();
    }),

    t.test('time is up on a tie: the next kill', async () => {
      const m = await onTimed();
      const [pa, pb] = [await player(timed, m.roomId, m.a.cookie), await player(timed, m.roomId, m.b.cookie)];
      await until('overtime', () => pb.net.match?.overtime, (LIMIT + 8) * 1000);
      assert.ok(!theResult(pb));
      pb.approach = 'nearest';
      const r = await until('the result', () => { pb.shootAt(); return theResult(pb); }, 40_000);
      assert.deepEqual([r.forfeit, r.winnerName, r.winnerFrags, r.loserFrags], [false, m.b.name, 1, 0]);
      won(m.b, m.a);
      for (const p of [pa, pb]) p.dispose();
    }),
  ]);
});

test('a restart: no result, and the match starts again; a finished one stays finished', { timeout: 60_000 }, async () => {
  let server = await start();
  const made = pairs(() => server);
  const m = await made(), over = await made();
  const [{ c: pa }, { c: pb }] = [await sit(server, over.a, { type: 'join', roomId: over.roomId }), await sit(server, over.b, { type: 'join', roomId: over.roomId })];
  pb.send({ type: 'leave' });
  await pa.wait('ranked-result');
  const before = [rating(over.a), rating(over.b)];
  const [x, y] = [await player(server, m.roomId, m.a.cookie), await player(server, m.roomId, m.b.cookie)];
  x.approach = 'nearest';
  await until('a frag', () => { x.shootAt(); return x.net.localFrags === 1; }, 30_000);
  const down = new Promise((done) => server.child.once('exit', done));
  server.child.kill('SIGTERM'); // under the two who are playing: `stop` would have them leave first
  await down;
  for (const p of [x, y]) p.dispose();
  server = await start();
  const seats = [await sit(server, m.a, { type: 'resume', roomId: m.roomId }), await sit(server, m.b, { type: 'resume', roomId: m.roomId })];
  const meta = await until('both', () => { const s = seats[0].c.last('meta'); return s?.players.length === 2 && s; });
  assert.ok(meta.players.every((p: { frags?: number }) => !p.frags));
  assert.ok(seats[1].c.last('joined').endsAt > Date.now() + 290_000, 'a full clock');
  nothing(m);
  assert.equal(await answer(await rawClient(server, over.a.cookie), { type: 'resume', roomId: over.roomId }), 'gone');
  assert.deepEqual([rating(over.a), rating(over.b)], before);
});
