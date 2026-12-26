// The floor that carries you (carry.ts) and the seats, through the server's own check of
// positions: the real movement on one side, the real game server on the other.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, mock, test } from 'node:test';
import { WebSocketServer } from 'ws';
import type { HubClient } from '../server/hub';
import type { TestServer } from './helpers/server';
import { pause, testEnv, until } from './helpers/server';

testEnv('hub-ride');
const { attachInstagibWs } = await import('../server/instagib-game');
const { Hub } = await import('../server/hub');
const { arenaNet } = await import('../src/game/arena-data');
const { mapById } = await import('../src/game/arena-map-data');
const { TICK_DT } = await import('../src/game/constants');
const { HUB_MAP } = await import('../src/game/hub/protocol');
const { B, carries } = await import('../src/game/maps/kit');
const { encodePosTick, decodeState } = await import('../src/game/netcodec');
const { Player } = await import('../src/game/player');
const { enter, next, trader } = await import('./helpers/hub');
type Visitor = Awaited<ReturnType<typeof enter>>;
type Keys = Partial<Parameters<InstanceType<typeof Player>['step']>[0]>;

// A car wash that throws you onto a slide, eight metres down, into a pool. All of it is the course.
const boxes = [
  B(-60, -3, -20, 60, 0, 20), // the ground: a metre and a half into the pool's edge
  B(-40, 0, -4, -30, 10, 4), // where one starts
  carries(B(-30, 0, -4, -10, 10, 4), 24, 0),
  ...Array.from({ length: 64 }, (_, i) => carries(B(-10 + i * 0.25, 0, -4, -9.75 + i * 0.25, 9.875 - i * 0.125, 4), Math.min(16, 6 + i * 0.4), 0)),
];
const box = (x0: number, x1: number, y0: number, y1: number) => ({ min: { x: x0, y: y0, z: -6 }, max: { x: x1, y: y1, z: 6 } });
const SEAT = { x: 20, y: 0, z: 10, yaw: 1, game: 'reels' };

const map = mapById(HUB_MAP);
const net = arenaNet(HUB_MAP);
map.boxes = boxes;
net.spawns.splice(0, net.spawns.length, { x: -35, y: 10.05, z: 0 });
map.hub = {
  stalls: [], secrets: [], residents: [], board: { x: 0, y: 0, z: 9, yaw: 0 }, seats: [SEAT],
  statues: { weekly: SEAT, ranked: SEAT, kills: SEAT },
  course: { start: box(-34, -32, 9, 13), gates: [box(-20, -19, 9, 13), box(-2, -1, 4, 30)], finish: box(6.5, 60, -1, 30), medals: [60_000, 30_000, 10_000] },
};

let server: TestServer;
let game: ReturnType<typeof attachInstagibWs>;
const accepted = mock.method(Hub.prototype, 'moved');
const http = createServer();
before(async () => {
  const wss = new WebSocketServer({ server: http });
  game = attachInstagibWs(wss);
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  const { port } = http.address() as AddressInfo;
  server = { ws: `ws://127.0.0.1:${port}`, http: `http://127.0.0.1:${port}` } as TestServer;
});
after(() => { game.close(); http.closeAllConnections(); http.close(); setTimeout(() => process.exit(), 200).unref(); });

const record = (): HubClient => accepted.mock.calls.at(-1)!.arguments[0] as HubClient;
const NONE = { forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false, boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0 };
const EAST = -Math.PI / 2;
let tick = 100;
// In real time, as a browser does it: every tick of the movement is sent.
async function play(c: Visitor, p: InstanceType<typeof Player>, until_: (t: number) => boolean, keys: (t: number) => Keys, each?: () => void): Promise<number> {
  const from = accepted.mock.callCount();
  const t0 = performance.now();
  let n = 0;
  for (; !until_(n * TICK_DT) && n < 64 * 12; ) {
    while (n * TICK_DT * 1000 < performance.now() - t0 && !until_(n * TICK_DT)) {
      p.step({ ...NONE, ...keys(n * TICK_DT) }, TICK_DT, map);
      c.ws.send(encodePosTick(p.pos.x, p.pos.y, p.pos.z, p.yaw, p.pitch, (tick += 1), 0));
      n += 1;
      each?.();
    }
    await pause(4);
  }
  await until('the last position', () => accepted.mock.callCount() - from >= n, 2_000).catch(() => {});
  return n - (accepted.mock.callCount() - from); // refused
}

test('carried through the wash and down the slide: every position is taken, on the course as well', { timeout: 40_000 }, async () => {
  const c = await enter(server, await trader());
  for (const [what, keys] of [
    ['only carried', () => ({})],
    ['running and jumping as well', (t: number) => ({ forward: true, jumpPressed: Math.floor(t * 64) % 40 === 39, dashPressed: Math.floor(t * 64) % 64 === 63 })],
  ] as [string, (t: number) => Keys][]) {
    c.messages.length = 0;
    const p = new Player({ x: -35, y: 10.0001, z: 0 });
    p.yaw = EAST;
    p.holdToHop = false;
    let fastest = 0;
    // Walk onto the belt, then hands off.
    const refused = await play(c, p, () => p.onGround && p.pos.y < 0.5, (t) => (p.pos.x < -29.5 ? { forward: true } : keys(t)), () => { fastest = Math.max(fastest, Math.hypot(p.vel.x, p.vel.z)); });
    assert.equal(refused, 0, what);
    assert.ok(fastest > 23, `${what}: ${fastest.toFixed(1)} m/s`);
    await play(c, p, () => p.pos.x > 7, () => ({ forward: true }));
    assert.deepEqual((await until('the course', () => c.messages.filter((m) => m.type === 'hub-run' && m.state !== 'gate').length >= 2 && c.messages.filter((m) => m.type === 'hub-run'))).map((m: any) => m.state), ['start', 'gate', 'gate', 'done'], what);
    const { x, y, z } = record().pos;
    assert.deepEqual([x, y, z], [p.pos.x, p.pos.y, p.pos.z].map(Math.fround));
    c.send({ type: 'leave' });
    c.messages.length = 0;
    c.send({ type: 'hub-enter' });
    await next(c, 'hub-times');
  }
  c.ws.close();
});

test('being carried is not being awake; a step of your own is', { timeout: 20_000 }, async () => {
  const c = await enter(server);
  const p = new Player({ x: -35, y: 10.0001, z: 0 });
  p.yaw = EAST;
  await play(c, p, () => p.pos.x > -29, () => ({ forward: true }));
  await play(c, p, (t) => t > 0.2, () => ({}));
  const was = record().lastActiveMs;
  const from = p.pos.x;
  await play(c, p, () => p.pos.x > -14, () => ({}));
  assert.ok(p.pos.x - from > 8);
  assert.equal(record().lastActiveMs, was);
  await play(c, p, () => p.pos.y < 0.5 && p.onGround, () => ({ forward: true }));
  await play(c, p, (t) => t > 0.3, () => ({ forward: true }));
  assert.ok(record().lastActiveMs > was);
  c.ws.close();
});

test('on a seat: the body is there for everybody, and stays until they get up', { timeout: 20_000 }, async () => {
  const id = await trader();
  const [c, o] = [await enter(server, id), await enter(server, await trader())];
  game.corner.run({ open: () => false, pots: () => ({}) });
  c.send({ type: 'hub-sit', seat: 0 });
  assert.equal((await next(c, 'hub-sit-no')).why, 'closed', 'the games are switched off');
  game.corner.run({ open: () => true, pots: () => ({ reels: 1_000 }) });
  c.messages.length = 0;
  c.send({ type: 'hub-sit', seat: 0 });
  assert.equal((await next(c, 'hub-sit-no')).why, 'far');
  const at = (x: number, y: number, z: number) => c.ws.send(encodePosTick(x, y, z, 0, 0, (tick += 3), 0)); // 47 ms of their clock
  for (let i = 1; i <= 4; i++) { at(-35, 10, i * 2.25); await pause(50); } // around the course, where walls count
  for (let i = 1; i <= 20; i++) { at(-35 + i * 2.65, 10 - i * 0.499, 9); await pause(50); }
  c.send({ type: 'hub-sit', seat: 0 });
  await next(o, 'hub-corner', (m) => m.seats?.some((s: any) => s.seat === 0 && s.who === c.id));
  assert.ok((await next(o, 'hub-meta', (m) => m.players[0].id === c.id && m.players[0].busy)));
  const n = accepted.mock.callCount();
  for (let i = 0; i < 10; i++) at(18, 0, 9);
  await pause(150);
  assert.equal(accepted.mock.callCount(), n, 'positions are not listened to');
  const { seat } = record();
  const seen = await new Promise<{ x: number; y: number; z: number } | undefined>((resolve) => {
    o.ws.on('message', (raw, binary) => {
      if (!binary) return;
      const buf = new Uint8Array(raw as Buffer);
      const s = decodeState(new DataView(buf.buffer), new Map([[seat, c.id]]));
      const me = s?.players.find((p) => p.id === c.id);
      if (me) resolve(me);
    });
  });
  assert.deepEqual([seen!.x, seen!.y, seen!.z].map(Math.round), [SEAT.x, SEAT.y, SEAT.z]);
  assert.deepEqual(game.corner.seat(id), { seat: 0, game: 'reels' });
  o.messages.length = 0;
  o.send({ type: 'hub-ask', to: c.id });
  assert.equal((await next(o, 'hub-ask-no')).why, 'far', 'and nobody can ask them from over there');
  game.corner.tell(id, 0, 'play');
  game.corner.tell(id, 0, 'big', { coins: 2_500, inMs: 300 });
  assert.equal((await next(o, 'hub-corner', (m) => m.wins)).wins[0].coins, 2_500);
  c.send({ type: 'hub-stand' });
  await next(o, 'hub-corner', (m) => m.seats?.some((s: any) => s.seat === 0 && s.who === null));
  at(19.5, 0, 10);
  await until('walking on', () => accepted.mock.callCount() > n);
  assert.equal(record().pos.x, 19.5);
  c.send({ type: 'hub-sit', seat: 0 });
  await next(c, 'hub-corner', (m) => m.seats?.some((s: any) => s.who === c.id));
  c.ws.terminate();
  await until('the seat free again', () => game.corner.seat(id) === null);
  o.ws.close();
});
