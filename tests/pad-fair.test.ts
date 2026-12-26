// Saying "controller" is worth nothing: the server looks at the stick behind the view,
// and when the two don't fit, the help and the emblem are gone for that match.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { encodePosTick } from '../src/game/netcodec';
import { NO_PULL, PULL } from '../src/game/pull';
import { DEFAULT_STICK, stickLook, stickState } from '../src/game/stick-look';
import { account, createRoom, pause, player, rawClient, startServer, testEnv, until, type RawClient, type TestServer } from './helpers/server';

testEnv('pad-fair');
let server: TestServer;
let other: TestServer;
before(async () => {
  server = await startServer({ MAX_WS_PER_IP: '80' });
  other = await startServer({ MAX_WS_PER_IP: '80', PAD_PULL: '0.1', PAD_SLOW: '0.25' });
});
after(async () => { for (const s of [server, other]) await s?.stop(); });

const joins = async (roomId: string, cookie = '', on = server): Promise<RawClient> => {
  const c = await rawClient(on, cookie);
  c.send({ type: 'join', roomId });
  await c.wait('joined');
  return c;
};
// Somebody in a match for a while: what turns the view, and what is said about the stick.
type Hand = (tick: number) => { yaw: number; stick: { x: number; y: number } | null };
function sits(c: RawClient, hand: Hand) {
  let [yaw, tick] = [0, 0];
  const t0 = performance.now();
  const timer = setInterval(() => {
    for (; tick < ((performance.now() - t0) / 1000) * 64; tick++) {
      const h = hand(tick);
      const spawn = c.last('respawn') ?? c.last('joined').spawn; // the first one there is moved when the second comes
      yaw = Math.atan2(Math.sin(yaw - h.yaw), Math.cos(yaw - h.yaw));
      c.ws.send(encodePosTick(spawn.x, spawn.y, spawn.z, yaw, 0, 5000 + tick, 0, h.stick && { ...h.stick, took: 1 / 64, zoom: 0, level: false }));
    }
  }, 8);
  return () => clearInterval(timer);
}
const st = stickState();
const honest: Hand = (tick) => {
  const x = Math.sin(tick * 0.05);
  stickLook(st, x, 0, DEFAULT_STICK, 0, 1 / 64);
  return { yaw: st.yaw, stick: { x, y: 0 } };
};
// 20 degrees in three ticks, twelve times in four seconds, and a stick that is said to do something.
const swipes: Hand = (tick) => ({ yaw: tick % 20 < 3 ? 0.12 : 0, stick: { x: Math.sin(tick * 0.05) * 0.3, y: 0 } });
const shown = (c: RawClient, id: string) => c.last('meta')?.players.find((p: { id: string }) => p.id === id)?.aim;

test('both numbers come at join, from the environment if it says so, and none in ranked', { timeout: 40_000 }, async () => {
  assert.deepEqual((await joins(await createRoom(server))).last('joined').assist, PULL);
  assert.deepEqual((await joins(await createRoom(other), '', other)).last('joined').assist, { pull: 0.1, slow: 0.25 });
  const cookies = await Promise.all(['fair-ann', 'fair-ben'].map((n) => account(n, n.replace('-', ''))));
  const pair = await Promise.all(cookies.map((c) => rawClient(server, c)));
  for (const c of pair) c.send({ type: 'ranked-queue' }); // like a page from before Ready: straight in
  const { roomId } = await pair[0].wait('matched', 12_000);
  const seat = await rawClient(server, cookies[0]);
  seat.send({ type: 'join', roomId });
  const { ranked, assist } = await seat.wait('joined');
  assert.deepEqual([ranked, assist], [true, NO_PULL]);
});

test('an honest stick keeps both, a mouse that says it is one loses both, for that match and no longer', { timeout: 60_000 }, async () => {
  const roomId = await createRoom(server);
  const [fair, liar, watcher] = [await joins(roomId), await joins(roomId), await joins(roomId)];
  for (const c of [fair, liar]) {
    c.send({ type: 'aim', kind: 'pad' });
    c.send({ type: 'stick', settings: DEFAULT_STICK });
  }
  await until('both emblems', () => shown(watcher, fair.id) === 'pad' && shown(watcher, liar.id) === 'pad');
  const stop = [sits(fair, honest), sits(liar, swipes)];
  await until('the check to say no', () => liar.last('assist'), 20_000);
  assert.deepEqual(liar.last('assist').assist, NO_PULL);
  await until('the emblem to go', () => shown(watcher, liar.id) === undefined);
  // Saying it again brings nothing back.
  liar.send({ type: 'aim', kind: 'keys' });
  await pause(1_100);
  liar.send({ type: 'aim', kind: 'pad' });
  await pause(3_000);
  assert.equal(shown(watcher, liar.id), undefined);
  assert.deepEqual([shown(watcher, fair.id), fair.last('assist')], ['pad', undefined]);
  stop.forEach((s) => s());
  // Nobody is thrown out, and the next match is a new one.
  assert.equal(liar.ws.readyState, liar.ws.OPEN);
  liar.send({ type: 'leave' });
  liar.messages.length = 0;
  liar.send({ type: 'join', roomId: await createRoom(server) });
  assert.deepEqual((await liar.wait('joined')).assist, PULL);
});

test('a dropped line is no way back', { timeout: 40_000 }, async () => {
  const roomId = await createRoom(server);
  const [liar, watcher] = [await joins(roomId), await joins(roomId)];
  liar.send({ type: 'aim', kind: 'pad' });
  liar.send({ type: 'stick', settings: DEFAULT_STICK });
  const stop = sits(liar, swipes);
  await until('the check to say no', () => liar.last('assist'), 20_000);
  stop();
  const { resumeToken } = liar.last('welcome');
  liar.ws.terminate();
  const again = await rawClient(server);
  again.send({ type: 'aim', kind: 'pad' });
  again.send({ type: 'resume', roomId, token: resumeToken });
  assert.deepEqual((await again.wait('joined')).assist, NO_PULL);
  await pause(300);
  assert.equal(shown(watcher, again.id), undefined);
});

test('the page takes what it is told, says how its stick is set once, and before the first look', { timeout: 30_000 }, async () => {
  const p = await player(server, await createRoom(server));
  await until('in', () => p.joins === 1);
  assert.deepEqual(p.net.assist, PULL);
  const sent: unknown[] = [];
  const inner = (p.net as unknown as { ws: { send(m: unknown): void } }).ws;
  const send = inner.send.bind(inner);
  inner.send = (m) => { sent.push(typeof m === 'string' ? JSON.parse(m).type : (m as Uint8Array).byteLength); send(m); };
  const s = { x: 0.4, y: 0, took: 1 / 64, zoom: 0, level: false };
  for (let i = 0; i < 3; i++) p.net.sendPosition(p.pos.x, p.pos.y, p.pos.z, 0, 0, 90_000 + i, 0, s, DEFAULT_STICK);
  p.net.sendPosition(p.pos.x, p.pos.y, p.pos.z, 0, 0, 90_003, 0);
  const mine = sent.filter((x) => x === 'stick' || x === 34 || x === 26);
  assert.deepEqual(mine.slice(0, 5), ['stick', 34, 34, 34, 26]);
  p.dispose();
});

test('nonsense about a stick breaks nothing', { timeout: 30_000 }, async () => {
  const c = await joins(await createRoom(server));
  for (const settings of [null, 7, 'x', [], { turn: 1e9, curve: 'no' }, { dead: NaN }]) c.send({ type: 'stick', settings });
  const { spawn } = c.last('joined');
  for (let i = 0; i < 20; i++) c.ws.send(encodePosTick(spawn.x, spawn.y, spawn.z, 0, 0, 100 + i, 0, { x: NaN, y: Infinity, took: -1, zoom: 9, level: true }));
  c.ws.send(new Uint8Array(encodePosTick(spawn.x, spawn.y, spawn.z, 0, 0, 200, 0, { x: 1, y: 0, took: 1, zoom: 0, level: false })).subarray(0, 29));
  c.send({ type: 'ping', ts: 1 });
  await c.wait('pong');
  assert.equal(c.ws.readyState, c.ws.OPEN);
});
