// The same two once more: after a real match, with the real client.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { REMATCH_MS } from '../server/ranked-queue';
import { RankedLine, type RankedTo } from '../src/game/ranked-line';
import { account, pause, player, rawClient, startServer, testEnv, until, type Player, type TestServer } from './helpers/server';

testEnv('ranked-rematch');
const { sqlite } = await import('../server/sqlite');
await import('../server/db');
let server: TestServer;
// The clock runs out after a second, so the first frag wins.
before(async () => { server = await startServer({ MAX_WS_PER_IP: '80', MATCH_TIME_LIMIT_SEC: '1' }); });
after(async () => { await server.stop(); });

type One = { id: string; cookie: string; line: RankedLine; went: RankedTo[]; p: Player };
const rating = (o: One) => sqlite.prepare('SELECT rating FROM instagib_ranked WHERE player_id = ?').pluck().get(o.id) as number;
const sit = async (o: One, roomId: string) => { o.p = await player(server, roomId, o.cookie, false, o.line); };
let made = 0;
let turn: Promise<unknown> = Promise.resolve();
function pair(): Promise<[One, One]> { // found, ready, and both in the match
  const now = turn.then(async () => {
    const two = await Promise.all([0, 1].map(async () => {
      const id = `m${++made}`;
      const line = new RankedLine();
      line.asks = true;
      const went: RankedTo[] = [];
      line.go = (to) => { went.push(to); };
      const cookie = await account(id, `Again_${id}`);
      return { o: { id, cookie, line, went } as unknown as One, menu: await rawClient(server, cookie) };
    }));
    for (const { menu } of two) menu.send({ type: 'ranked-queue', ready: true });
    for (const { menu } of two) menu.send({ type: 'ranked-ready', id: (await menu.wait('ranked-found', 6_000)).id });
    const [m] = await Promise.all(two.map(({ menu }) => menu.wait('matched')));
    for (const { o, menu } of two) { await sit(o, m.roomId as string); menu.ws.close(); }
    return two.map(({ o }) => o) as [One, One];
  });
  turn = now.catch(() => {});
  return now;
}
const result = (o: One) => o.p.events.find((e) => e.type === 'ranked-result')?.data;
async function play(a: One, b: One): Promise<void> {
  a.p.approach = b.p.net.clientId;
  b.p.approach = a.p.net.clientId;
  await until('a frag to end it', () => { if (!result(a)) a.p.shootAt(); return result(a) && result(b); }, 45_000);
}

test('rematch', { concurrency: true, timeout: 110_000 }, async (t) => {
  await Promise.all([
    t.test('both say so: a new match at once, on a map nobody struck, and only once', async () => {
      const [a, b] = await pair();
      await play(a, b);
      const [ra, rb] = [rating(a), rating(b)];
      const f = await until('the question', () => b.line.now.rematch && a.line.now.rematch);
      assert.equal(b.line.now.rematch!.id, f.id);
      assert.deepEqual([f.opponent.name, f.counts, f.off, a.line.now.found], [`Again_${b.id}`, 0.5, null, null]);
      assert.ok(f.endsAt - Date.now() > REMATCH_MS - 2_500 && f.endsAt - Date.now() <= REMATCH_MS + 200);
      a.line.strike(f.maps[0]);
      a.line.ready();
      await until('b to see it', () => b.line.now.rematch?.they);
      assert.equal(a.went.length, 0);
      b.line.strike(f.maps[1]);
      b.line.ready();
      const to = await until('both to be on their way', () => a.line.now.going && b.line.now.going);
      assert.deepEqual([a.line.now.rematch?.they, a.line.now.found], [true, null]);
      await until('both to go', () => a.went.length === 1 && b.went.length === 1);
      assert.deepEqual([a.went[0], b.went[0], to.mapId], [to, to, f.maps[2]]);
      for (const o of [a, b]) { o.p.dispose(); await sit(o, to.roomId); }
      await play(a, b);
      assert.equal(result(a).counts, 0.5);
      assert.ok(rating(a) !== ra && rating(b) !== rb);
      await pause(500);
      assert.deepEqual([a.line.now.rematch, b.line.now.rematch], [null, null]);
      a.p.dispose(); b.p.dispose();
    }),

    t.test('one is cut off: the other is told at once, and can look for somebody else', async () => {
      const [a, b] = await pair();
      await play(a, b);
      await until('the question', () => b.line.now.rematch && a.line.now.rematch);
      a.line.ready();
      (b.p.net as unknown as { ws: WebSocket }).ws.close();
      await until('a to know', () => a.line.now.rematch?.off === 'they', 2_000);
      await until('b’s page to know', () => !b.line.now.rematch);
      a.line.ready(); // does nothing any more
      a.line.join();
      await until('searching', () => a.line.now.searching);
      assert.equal(a.line.now.rematch, null);
      a.line.cancel();
      await pause(300);
      assert.equal(a.went.length, 0);
      a.p.dispose(); b.p.dispose();
    }),
  ]);
});
