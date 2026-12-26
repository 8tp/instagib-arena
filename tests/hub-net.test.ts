// The browser's own connection (src/game/net.ts) in the Plaza, against the real server.
import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { WebSocket as WsSocket } from 'ws';
import type { HubJoined, HubServerMessage } from '../src/game/hub/protocol';
import type { NetClient as Net } from '../src/game/net';
import type { RankedTo } from '../src/game/ranked-line';
import { ORIGIN, pause, rawClient, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('hub-net');
const { NetClient } = await import('../src/game/net');
const { RankedLine } = await import('../src/game/ranked-line');
const { HUB } = await import('../src/game/hub/protocol');
const { cookies, enter, everybodyOut, nameOf, next, stand, trader } = await import('./helpers/hub');
let server: TestServer;
before(async () => { server = await startServer(); });

type In = { net: Net; line: InstanceType<typeof RankedLine>; joins: HubJoined[]; heard: HubServerMessage[]; left: string[]; lost: number; open: () => boolean };
const all: Net[] = [];
const loops = new Set<NodeJS.Timeout>();
afterEach(async () => {
  for (const l of loops) clearInterval(l);
  for (const n of all.splice(0)) n.dispose();
  await everybodyOut(server);
});
after(() => server.stop());
async function go(id = '', more: { with?: string } = {}): Promise<In> {
  let status = '';
  const line = new RankedLine();
  line.asks = true;
  const c = { line, joins: [], heard: [], left: [], lost: 0, open: () => status === 'open' } as unknown as In;
  const net = new NetClient({
    url: server.ws, name: 'x', roomId: '', line, hub: more,
    listener: (_r, m) => { status = m.status; },
    events: { onKill: () => assert.fail('a kill in the Plaza'), onJoined: (j) => { if (j.hub) c.joins.push(j.hub); }, onHub: (m) => c.heard.push(m), onHubLeft: (who) => c.left.push(who), onHubLost: () => { c.lost += 1; } },
  });
  c.net = net;
  all.push(net);
  class Socket extends WsSocket {
    constructor(url: string) {
      super(url, { origin: ORIGIN, headers: id ? { Cookie: `igsession=${cookies[id]}` } : {} });
      this.binaryType = 'arraybuffer';
    }
  }
  const connect = net.connect.bind(net);
  net.connect = () => { (globalThis as { WebSocket: unknown }).WebSocket = Socket; connect(); };
  net.connect();
  await until('in the Plaza', () => c.joins.length > 0);
  const loop = setInterval(() => net.interpolate(0.008), 8); // the game's, once a picture
  loops.add(loop);
  return c;
}
const people = (c: In) => new Map(c.heard.flatMap((m) => (m.type === 'hub-meta' ? m.players : [])).map((p) => [p.id, p]));

test('in: who is there, who comes and who goes', { timeout: 40_000 }, async () => {
  const [ann, bob] = [await trader(), await trader()];
  const b = await enter(server, bob);
  const c = await go(ann);
  assert.deepEqual([c.joins[0].down, c.net.place?.down, c.net.mode], [HUB.down, HUB.down, 'ffa']);
  await until('Bob', () => people(c).get(b.id)?.trades);
  // Only what is new is told; the ones from before keep their names.
  const guest = await enter(server);
  await until('the guest', () => people(c).get(guest.id)?.guest);
  for (const v of [b, guest]) stand(v, v.at.x + 0.3, v.at.y, v.at.z);
  await until('both are seen', () => c.net.remotes.size === 2);
  assert.equal(c.net.remotes.get(b.id)?.name, nameOf(bob));
  guest.send({ type: 'leave' });
  await until('the guest is gone', () => c.left.includes(guest.id));
  assert.equal(c.net.remotes.has(guest.id), false);
});

test('somebody walks past at 16 frames a second: no stop and no jump', { timeout: 20_000 }, async () => {
  const c = await go();
  const b = await enter(server);
  const from = { ...b.at };
  stand(b, from.x, from.y, from.z);
  await until('they are seen', () => c.net.remotes.has(b.id));
  const SPEED = 6; // m/s
  const seen: { t: number; x: number }[] = [];
  const t0 = performance.now();
  let sent = -1;
  while (performance.now() - t0 < 3_000) {
    const t = performance.now() - t0;
    const n = Math.floor((t * HUB.up) / 1000);
    if (n > sent) { sent = n; const w = (t / 1000) * SPEED; stand(b, from.x + 3 - Math.abs((w % 12) - 6), from.y, from.z); }
    const r = c.net.remotes.get(b.id);
    if (r && t > 1_200) seen.push({ t, x: r.pos.x });
    await pause(8);
  }
  const steps = seen.slice(1).map((s, i) => Math.abs(s.x - seen[i].x));
  const moved = steps.reduce((a, s) => a + s, 0);
  assert.ok(moved > 6, `only ${moved.toFixed(1)} m`);
  assert.ok(Math.max(...steps) < 1.2, `a jump of ${Math.max(...steps).toFixed(2)} m`);
});

test('cut off: in again by itself. Open in another tab: out, and it stays out', { timeout: 20_000 }, async () => {
  const ann = await trader();
  const c = await go(ann);
  (c.net as unknown as { ws: WsSocket }).ws.terminate();
  await until('in again', () => c.joins.length === 2, 10_000);
  assert.equal(c.lost, 1);
  const d = await go(ann);
  await until('told why', () => c.heard.some((m) => m.type === 'hub-out' && m.why === 'elsewhere'));
  (c.net as unknown as { ws: WsSocket | null }).ws?.terminate();
  await pause(1_500);
  assert.equal(c.joins.length, 2);
  assert.equal(d.joins.length, 1);
});

test('the search goes on in there, and a match pulls you out', { timeout: 30_000 }, async () => {
  const [ann, bob] = [await trader(), await trader()];
  const c = await go(ann);
  let to: RankedTo | null = null;
  c.line.go = (t) => { to = t; };
  c.line.join();
  await until('searching', () => c.line.get().searching);
  const b = await rawClient(server, cookies[bob]);
  b.send({ type: 'list' });
  b.send({ type: 'ranked-queue', ready: true });
  await until('found', () => c.line.get().found, 8_000);
  assert.equal(c.net.place !== null, true, 'still in there while it asks');
  c.line.ready();
  b.send({ type: 'ranked-ready', id: (await next(b, 'ranked-found')).id });
  const { roomId } = await next(b, 'matched');
  assert.equal((await until('pulled out', () => to))!.roomId, roomId);
  b.ws.close();
});
