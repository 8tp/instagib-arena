// A noclip door on the real server: somebody walks in at one end, the other
// player sees them come out at the twin and nowhere in between, and the first
// shot from there counts as a shot from there.
//   node --import tsx --test tests/doors-online.test.ts
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';
import { BACKROOMS } from '../src/game/arena-map-data';
import { findPath, linkKind, LINK_DOOR, LINK_WALK, navFor, nearestNode } from '../src/game/bot-nav';
import { TICK_DT } from '../src/game/constants';
import { doorWays } from '../src/game/doors/doors';
import { decodeState, toView } from '../src/game/netcodec';
import { Player } from '../src/game/player';
import type { InputState, Vec3 } from '../src/game/types';
import { swimIn } from '../src/game/water/medium';
import { mediumAt } from '../src/game/water/pool';
import { ORIGIN, startServer, testEnv, type TestServer } from './helpers/server';

const KEYS: InputState = { forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false, boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0 };
testEnv('doors');
let server: TestServer;
const sockets: WebSocket[] = [];

before(async () => { server = await startServer(); });
after(async () => { for (const ws of sockets) ws.terminate(); await server?.stop(); });

// `maps`: what its client has to draw; null says nothing, like a tab from before.
async function connect(maps: string[] | null = ['backrooms']) {
  const ws = new WebSocket(server.ws, { origin: ORIGIN });
  sockets.push(ws);
  const messages: any[] = [];
  ws.on('message', (raw, binary) => { if (!binary) messages.push(JSON.parse(raw.toString())); });
  await new Promise<void>((resolve, reject) => { ws.once('open', () => resolve()); ws.once('error', reject); });
  const wait = async (type: string) => {
    for (let i = 0; i < 150; i++) {
      const m = messages.find((q) => q.type === type);
      if (m) return m;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(`missing ${type}: ${messages.map((m) => m.type)}`);
  };
  const send = (m: unknown) => ws.send(JSON.stringify(m));
  if (maps) send({ type: 'hello', maps });
  return { ws, wait, send };
}

// Walks there before anybody is watching: a simple walker can miss a jump or
// fall down a hole, so only a way that arrives counts.
type Step = { pos: Vec3; yaw: number; door: boolean };
const nav = navFor(BACKROOMS);
function walk(at: Vec3, path: number[], aim: Vec3): Step[] | null {
  const goal = [...path.map((i) => nav.nodes[i] as Vec3), aim];
  const p = new Player({ ...at });
  const steps: Step[] = [];
  let leg = 0;
  let still = 0;
  let after = 0;
  while (after < 40) {
    if (steps.length > 20 / TICK_DT) return null;
    const to = goal[leg];
    if (!after) {
      if (leg < goal.length - 1 && Math.hypot(to.x - p.pos.x, to.z - p.pos.z) < 0.8) leg++;
      p.yaw = Math.atan2(p.pos.x - to.x, p.pos.z - to.z);
    }
    const jumpy = leg > 0 && leg < path.length && linkKind(nav, path[leg - 1], path[leg]) !== LINK_WALK;
    still = Math.hypot(p.vel.x, p.vel.z) < 2 ? still + 1 : 0;
    p.medium = swimIn(mediumAt(BACKROOMS, 0));
    p.step({ ...KEYS, forward: true, jumpPressed: still % 20 === 12 || (jumpy && p.onGround && steps.length % 30 === 0) }, TICK_DT, BACKROOMS);
    const door = !!p.events.door;
    if (door || after) after++;
    steps.push({ pos: { ...p.pos }, yaw: p.yaw, door });
  }
  // Stand there a moment, still sending.
  const { pos, yaw } = steps[steps.length - 1];
  for (let i = 0; i < 20; i++) steps.push({ pos, yaw, door: false });
  return steps;
}
function quickest(at: Vec3) {
  const start = nearestNode(nav, at, 6);
  const trips = nav.doors.flatMap((d) => {
    const path = findPath(nav, start, d.from);
    if (!path || path.some((id, i) => i > 0 && linkKind(nav, path[i - 1], id) === LINK_DOOR)) return [];
    const steps = walk(at, path, d.aim);
    return steps ? [{ d, steps }] : [];
  });
  return trips.sort((p, q) => p.steps.length - q.steps.length)[0] ?? null;
}

test('there is a door in reach of every spawn', () => {
  for (const s of BACKROOMS.spawns) assert.ok(quickest(s), JSON.stringify(s));
});

test('walk in here, come out there', { timeout: 60_000 }, async () => {
  const a = await connect();
  const b = await connect();
  const aid = (await a.wait('welcome')).clientId;
  a.send({ type: 'create', isPublic: false, mode: 'ffa', mapId: 'backrooms' });
  const { roomId } = await a.wait('created');
  const old = await connect(null); // it would draw this place as Causeway
  old.send({ type: 'join', name: 'Old tab', roomId });
  await old.wait('join-failed');
  a.send({ type: 'join', name: 'Runner', roomId });
  await a.wait('joined');
  const seen: Vec3[] = [];
  b.ws.on('message', (raw, binary) => {
    if (!binary) return;
    const p = decodeState(toView(raw as Buffer))?.players.find((q) => q.id === aid);
    if (p) seen.push({ x: p.x, y: p.y, z: p.z });
  });
  b.send({ type: 'join', name: 'Watcher', roomId });
  await b.wait('joined');
  while (!seen.length) await new Promise((resolve) => setTimeout(resolve, 20));
  await new Promise((resolve) => setTimeout(resolve, 3600)); // no shots count during the countdown

  // From wherever the server put us, the quickest way that takes a door.
  const trip = quickest(seen[seen.length - 1]);
  assert.ok(trip, `no door in reach of ${JSON.stringify(seen[seen.length - 1])}`);
  const { d, steps } = trip;
  const p = steps[steps.length - 1];
  const t0 = performance.now();
  for (let sent = 0; sent < steps.length; ) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    for (; sent < steps.length && sent < (performance.now() - t0) / (TICK_DT * 1000); sent++) {
      const { pos, yaw, door } = steps[sent];
      a.send({ type: 'pos', ...pos, yaw, pitch: 0, tick: 1000 + sent }); // like the client: a late bunch is still one step each
      // The first shot, the very tick we come out.
      if (door) a.send({ type: 'shoot', ox: pos.x, oy: pos.y + 1.6, oz: pos.z, dx: 0, dy: -1, dz: 0, renderTime: Date.now(), maxDist: 50 });
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 400));
  const w = doorWays(BACKROOMS).find((q) => nav.doors[doorWays(BACKROOMS).indexOf(q)] === d)!;
  const last = seen[seen.length - 1];
  assert.ok(Math.hypot(last.x - p.pos.x, last.y - p.pos.y, last.z - p.pos.z) < 0.3, `seen at ${JSON.stringify(last)}, really at ${JSON.stringify(p.pos)}`);
  // One jump, from the one doorway to the other.
  const jumps = seen.slice(1).flatMap((q, i) => (Math.hypot(q.x - seen[i].x, q.y - seen[i].y, q.z - seen[i].z) > 3 ? [[seen[i], q]] : []));
  assert.equal(jumps.length, 1);
  assert.ok(Math.hypot(jumps[0][0].x - w.from.x, jumps[0][0].z - w.from.z) < 2 && Math.hypot(jumps[0][1].x - w.to.x, jumps[0][1].z - w.to.z) < 2, JSON.stringify(jumps));
  const beam = await b.wait('beam');
  assert.ok(Math.hypot(beam.ox - w.to.x, beam.oz - w.to.z) < 2, 'the shot leaves from the far side');
});
