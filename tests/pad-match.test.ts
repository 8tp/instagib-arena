// The controller in a match: presses and aim as good as the mouse's, never faster than the
// keys, and a weekly run with a stick that the server takes.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { TICK_DT as DT } from '../src/game/constants';
import { MOVE } from '../src/game/move-tuning';
import { Player } from '../src/game/player';
import { playTape } from '../src/game/training/tape';
import { weekOf, weeklyOf } from '../src/game/training/weekly';
import type { InputState, Vec3 } from '../src/game/types';
import { at, BUTTONS, DEFAULT_PAD, type PadButton, type PadSettings } from '../src/pad/settings';
import { MAPS, type ArenaMap } from '../src/game/arena-map-data';
import { decodeState, encodePosTick, toView } from '../src/game/netcodec';
import { account, createRoom, pause, rawClient, startServer, testEnv, until, type TestServer } from './helpers/server';
import { restless, still, taped } from './helpers/taped-player';

testEnv('pad');
const { ticketFor } = await import('../server/weekly');
let server: TestServer;
before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

// ── A page with a controller ──
class Doc extends EventTarget {
  pointerLockElement: unknown = null;
  body = new EventTarget();
  hasFocus() { return true; }
  exitPointerLock() { this.pointerLockElement = null; this.dispatchEvent(new Event('pointerlockchange')); }
}
const g = globalThis as unknown as Record<string, unknown>;
const doc = new Doc();
const win = Object.assign(new EventTarget(), { devicePixelRatio: 1, setTimeout: globalThis.setTimeout.bind(globalThis) });
const fake = { id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: BUTTONS.map(() => ({ pressed: false, value: 0 })) };
g.document = doc;
g.window = win;
g.KeyboardEvent = class extends Event { constructor(type: string, o: { key: string; code: string }) { super(type, o); Object.assign(this, { key: o.key, code: o.code }); } };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [fake] } });
const { InputManager } = await import('../src/game/input');
const { stickLook, stickState } = await import('../src/game/stick-look');
const { Hands } = await import('../src/pad/hands');
const { Pads } = await import('../src/pad/read');
const { padNow } = await import('../src/pad/now');
const { Nearby } = await import('../src/game/nearby');
const { PULL } = await import('../src/game/pull');

const set = (b: PadButton, v: number) => { fake.buttons[at(b)] = { pressed: v > 0, value: v }; };
function plays(own: Partial<PadSettings> = {}) {
  for (const b of BUTTONS) set(b, 0);
  fake.axes = [0, 0, 0, 0];
  const pads = new Pads();
  const hands = new Hands(pads, () => ({ ...DEFAULT_PAD, ...own }));
  padNow.on = true;
  padNow.hands = hands;
  let locks = 0;
  const canvas = { requestPointerLock: () => { locks++; } };
  const input = new InputManager(canvas as unknown as HTMLCanvasElement, () => {});
  input.requestLock();
  input.readPad(1 / 60);
  input.consumeLook();
  return { input, pads, hands, locks: () => locks };
}

test('no mouse has to be caught, and Menu gives it all back', () => {
  const { input, locks } = plays();
  assert.deepEqual([input.locked, padNow.playing, locks()], [true, true, 0]);
  set('menu', 1);
  input.readPad(1 / 60);
  assert.deepEqual([input.locked, padNow.playing], [false, false]);
  input.detach();
});

test('a press between two ticks fires, jumps, boosts and dashes once; both buttons of Jump are one', () => {
  const { input } = plays();
  for (const b of ['rt', 'lt', 'lb', 'a', 'rb'] as const) set(b, 1);
  input.readPad(1 / 144);
  for (const b of ['rt', 'lt', 'lb', 'rb'] as const) set(b, 0);
  input.readPad(1 / 144);
  const one = input.consume();
  assert.deepEqual([one.firePressed, one.boostPressed, one.jumpPressed, one.dashPressed, one.jump], [true, true, true, true, true], 'A still holds the jump');
  const two = input.consume();
  assert.deepEqual([two.firePressed, two.boostPressed, two.jumpPressed, two.dashPressed], [false, false, false, false]);
  set('a', 0);
  input.readPad(1 / 144);
  assert.equal(input.consume().jump, false);
  input.detach();
});

test('the aim of a shot is where the view was at the press, not after it', () => {
  const { input } = plays();
  fake.axes[2] = 1;
  input.readPad(0.01);
  set('rt', 1);
  fake.axes[2] = 0;
  input.readPad(0.01);
  fake.axes[2] = -1;
  input.readPad(0.2);
  const look = input.consumeLook();
  const first = stickState();
  stickLook(first, 1, 0, DEFAULT_PAD, 0, 0.01);
  assert.ok(Math.abs(Math.abs(look.fire!.yaw) - first.yaw) < 1e-12, `${look.fire!.yaw} ${first.yaw}`);
  assert.ok(Math.abs(look.yawDelta - look.fire!.yaw) > 0.1, 'the view went on');
  input.detach();
});

test('what was down when the match began does nothing in it', () => {
  const { input, hands } = plays();
  hands.asleep = true;
  set('a', 1);
  set('rt', 1);
  input.readPad(1 / 60);
  assert.deepEqual([input.consume().jumpPressed, input.consume().firePressed], [false, false]);
  set('rt', 0);
  input.readPad(1 / 60);
  set('rt', 1);
  input.readPad(1 / 60);
  assert.equal(input.consume().firePressed, true);
  input.detach();
});

test('a shown 1 to 4 is on the D-pad for as long as it is shown', () => {
  const { input } = plays();
  const keys: string[] = [];
  const said: string[] = [];
  doc.body.addEventListener('keydown', (e) => keys.push((e as unknown as { code: string }).code));
  input.act = (what) => said.push(what);
  const tap = (b: PadButton) => { set(b, 1); input.readPad(1 / 60); set(b, 0); input.readPad(1 / 60); };
  tap('up');
  padNow.shown = { 1: 1, 2: 1, 3: 1, 4: 1, Enter: 1 };
  for (const b of ['left', 'up', 'right', 'down', 'y'] as const) tap(b);
  padNow.shown = {};
  tap('y');
  padNow.keys.center = 'KeyR'; // “Report R”, on the button that centers the view
  tap('x');
  delete padNow.keys.center;
  tap('x');
  assert.deepEqual([keys, said], [['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Enter', 'KeyR'], ['taunt', 'inspect']]);
  input.detach();
});

test('the stick makes you a controller player; a mouse on a shaking table neither turns nor counts', () => {
  const { input } = plays();
  assert.equal(input.aim.kind, 'pad'); // Play was pressed with it
  const mouse = () => win.dispatchEvent(Object.assign(new Event('mousemove'), { movementX: 9, movementY: 0 }));
  mouse(); // (the first one after the lock is dropped)
  mouse();
  assert.deepEqual([input.consumeLook().yawDelta, input.aim.kind], [0, 'pad']);
  padNow.on = false; // pad/layer.ts: the mouse has gone far enough to mean it
  mouse();
  mouse();
  assert.ok(input.consumeLook().yawDelta > 0);
  assert.equal(input.aim.kind, 'keys');
  fake.axes[2] = 1;
  input.readPad(1 / 60);
  assert.equal(input.aim.kind, 'keys'); // not yet
  input.detach();
});

test('the aim assist: asked for once a frame, never with gyro, and the stick is told as it was', () => {
  const near = new Nearby();
  const frames = (own: Partial<PadSettings>, stick = 0.5) => {
    const { input, hands } = plays(own);
    let asked = 0;
    input.near = () => {
      asked++;
      near.look({ boxes: [] } as unknown as ArenaMap, { x: 0, y: 0, z: 0 }, 0, 0, PULL);
      near.others(new Map([['a', { pos: { x: asked * 0.02, y: 0, z: -15 }, invulnMs: 0 }]]), null);
      return near;
    };
    hands.took();
    fake.axes[2] = stick;
    for (let i = 0; i < 20; i++) input.readPad(1 / 60);
    const alone = stickState();
    stickLook(alone, stick, 0, DEFAULT_PAD, 0, 1 / 60);
    const more = input.consumeLook().yawDelta - alone.yaw * 20;
    const said = hands.took();
    input.detach();
    return { asked, helps: more > 1e-3, said: said && [said.x, said.y, Math.round(said.took * 60)] };
  };
  assert.deepEqual(frames({}), { asked: 20, helps: true, said: [0.5, 0, 20] });
  assert.deepEqual(frames({}, 0), { asked: 20, helps: false, said: [0, 0, 20] });
  assert.deepEqual(frames({ assist: false }), { asked: 0, helps: false, said: [0.5, 0, 20] });
  assert.deepEqual(frames({ gyro: true }), { asked: 0, helps: false, said: null });
});

test('taking the pad away stops the feet', () => {
  const { input } = plays();
  fake.axes[1] = -1;
  input.readPad(1 / 60);
  assert.equal(input.consume().moveY, 1);
  fake.connected = false;
  input.readPad(1 / 60);
  assert.equal(input.consume().moveY || 0, 0);
  // The menu opens, whoever plays along, and when it is back one press goes on.
  input.free();
  assert.deepEqual([input.locked, padNow.playing], [false, false]);
  fake.connected = true;
  input.requestLock();
  assert.deepEqual([input.locked, padNow.playing], [true, true]);
  input.detach();
});

// ── Moving ──
const EMPTY = { boxes: [{ min: { x: -900, y: -1, z: -900 }, max: { x: 900, y: 0, z: 900 } }] } as unknown as ArenaMap;
const keys = (o: Partial<InputState> = {}): InputState => ({ ...still(), ...o });
const speed = (p: Player) => Math.hypot(p.vel.x, p.vel.z);
const D = Math.SQRT1_2;

test('the same way with the keys and with the stick ends at the same place', () => {
  const legs: [Partial<InputState>, number, number][] = [
    [{ forward: true }, 0, 1], [{ forward: true, right: true }, D, D], [{ right: true }, 1, 0], [{ back: true, right: true }, D, -D], [{ back: true }, 0, -1], [{ left: true }, -1, 0], [{ forward: true, left: true }, -D, D],
  ];
  const [a, b] = [0, 1].map((stick) => {
    const p = new Player({ x: 0, y: 0.001, z: 0 });
    legs.forEach(([k, moveX, moveY], n) => {
      for (let i = 0; i < 40; i++) {
        p.yaw += 0.01;
        p.step(keys({ ...(stick ? { moveX, moveY } : k), jump: i > 20, jumpPressed: i === 21, dashPressed: n === 3 && i === 5, boostPressed: n === 5 && i === 30 }), DT, EMPTY);
      }
    });
    return p;
  });
  for (const v of ['x', 'y', 'z'] as const) assert.ok(Math.abs(a.pos[v] - b.pos[v]) < 1e-6, `${v}: ${a.pos[v]} ${b.pos[v]}`);
});

test('a stick is never faster: on the ground, however it is pushed, and in the air at its best', () => {
  for (let way = 0; way < 6.28; way += 0.1) for (const r of [0.2, 0.7, 1]) {
    const p = new Player({ x: 0, y: 0.001, z: 0 });
    for (let i = 0; i < 60; i++) p.step(keys({ moveX: Math.sin(way) * r, moveY: Math.cos(way) * r }), DT, EMPTY);
    assert.ok(speed(p) <= MOVE.runSpeed + 0.01);
    assert.ok(Math.abs(speed(p) - MOVE.runSpeed * r) < 0.3, `pushed ${r}: ${speed(p)}`);
  }
  // Hopping along the best line there is: the keys turn the view for it, the stick itself.
  const best = [false, true].map((stick) => {
    const p = new Player({ x: 0, y: 0.001, z: 0 });
    p.holdToHop = false;
    for (let i = 0; i < 40; i++) p.step(keys({ forward: true }), DT, EMPTY);
    let side = 1;
    let top = 0;
    for (let i = 0; i < 640; i++) {
      const jumpPressed = p.onGround;
      const angle = Math.acos(Math.min(1, Math.max(0, (MOVE.airBudget - MOVE.airAccel * MOVE.runSpeed * DT) / speed(p))));
      const yaw = Math.atan2(-p.vel.x, -p.vel.z) - side * angle;
      if (stick) {
        const way = p.yaw - yaw; // the view stays, the stick goes there
        p.step(keys({ moveX: Math.sin(way), moveY: Math.cos(way), jumpPressed }), DT, EMPTY);
      } else {
        p.yaw = yaw + (side * Math.PI) / 2;
        p.step(keys({ right: side > 0, left: side < 0, jumpPressed }), DT, EMPTY);
      }
      if (jumpPressed) side = -side;
      top = Math.max(top, speed(p));
    }
    return top;
  });
  assert.ok(best[1] <= best[0] + 0.05, `keys ${best[0]}, stick ${best[1]}`);
});

// ── Online ──
// Twelve seconds of a pad's wildest: round and round, hops, dashes, boosts, off every ledge.
// Somebody else in the match sees each step where the pad player made it, and soon.
// Somebody on keys runs beside them, in the same loop: when this computer stutters, both are
// seen late, and only what the server does to the pad alone is left.
test('online the server never holds a pad player back', { timeout: 60_000 }, async () => {
  type Step = { at: number; x: number; y: number; z: number };
  const roomId = await createRoom(server, { mapId: 'lounge' });
  const map = MAPS.find((m) => m.id === 'lounge')!.map;
  const watcher = await rawClient(server);
  const joins = async (name: string) => {
    const c = await rawClient(server);
    c.send({ type: 'join', name, roomId });
    await c.wait('joined');
    return { c, sent: [] as Step[], seen: [] as Step[], heard: 0, fast: 0 };
  };
  const [pad, mouse] = [await joins('Pad'), await joins('Keys')];
  watcher.ws.on('message', (raw, binary) => {
    const all = binary && decodeState(toView(raw as Buffer))?.players;
    for (const who of [pad, mouse]) {
      const q = all && all.find((x) => x.id === who.c.id);
      if (q) who.seen.push({ at: performance.now(), x: q.x, y: q.y, z: q.z });
    }
  });
  watcher.send({ type: 'join', name: 'Watcher', roomId });
  await watcher.wait('joined');
  await until('a first look', () => pad.seen.length > 0 && mouse.seen.length > 0);
  await pause(3_600); // nobody moves before "Go"

  const [p, k] = [pad, mouse].map((who) => {
    const body = new Player({ ...who.seen[who.seen.length - 1] });
    who.seen.length = 0;
    who.heard = who.c.messages.length;
    return body;
  });
  const tells = (who: typeof pad, body: Player, tick: number) => {
    who.fast = Math.max(who.fast, speed(body));
    who.c.ws.send(encodePosTick(body.pos.x, body.pos.y, body.pos.z, body.yaw, body.pitch, 1000 + tick, 0));
    who.sent.push({ at: performance.now(), ...body.pos });
  };
  const { input } = plays();
  let way = 0;
  const t0 = performance.now();
  for (let tick = 0; tick < 13 / DT; ) {
    await pause(4);
    for (; tick < (performance.now() - t0) / 1000 / DT; tick++) {
      const go = tick <= 12 / DT;
      way += 0.02 + 0.05 * Math.sin(tick * 0.01);
      const push = !go ? 0 : tick % 700 < 600 ? 1 : 0.4;
      fake.axes = [Math.sin(way) * push, -Math.cos(way) * push, Math.sin(tick * 0.03), Math.sin(tick * 0.011) * 0.6];
      const [jump, dash, boost] = [go && tick % 9 < 5, go && tick % 90 < 4, go && tick % 130 < 4];
      set('a', jump ? 1 : 0);
      set('rb', dash ? 1 : 0);
      set('lt', boost ? 1 : 0);
      input.readPad(DT);
      const look = input.consumeLook();
      p.yaw += look.yawDelta;
      p.pitch = Math.max(-1.5, Math.min(1.5, p.pitch + look.pitchDelta));
      p.step(input.consume(), DT, map);
      tells(pad, p, tick);
      const right = tick % 120 < 60;
      k.yaw += (right ? -1 : 1) * 0.03;
      k.pitch = Math.sin(tick * 0.011);
      k.step(keys({ forward: go, right: go && right, left: go && !right, jump, jumpPressed: go && tick % 9 === 0, dash, dashPressed: go && tick % 90 === 0, boost, boostPressed: go && tick % 130 === 0 }), DT, map);
      tells(mouse, k, tick);
    }
  }
  await pause(400);
  input.detach();
  for (const { ws } of [pad.c, mouse.c, watcher]) ws.close();

  const off = (q: Vec3, a: Vec3, b: Vec3) => {
    const [x, y, z] = [b.x - a.x, b.y - a.y, b.z - a.z];
    const along = Math.max(0, Math.min(1, ((q.x - a.x) * x + (q.y - a.y) * y + (q.z - a.z) * z) / (x * x + y * y + z * z || 1)));
    return Math.hypot(a.x + x * along - q.x, a.y + y * along - q.y, a.z + z * along - q.z);
  };
  // The part of the looks that showed a step from more than 120 ms ago.
  const late = ({ sent, seen, c, heard, fast }: typeof pad): number => {
    assert.ok(fast > MOVE.runSpeed * 1.5, `not wild at all: ${fast}`);
    assert.ok(seen.length > 300, `${seen.length} looks`);
    assert.deepEqual(c.messages.slice(heard).filter((m) => m.type === 'respawn'), [], 'put somewhere else');
    // Where a step comes late the server goes on for up to 48 ms (POS_EXTRAP_MAX_MS).
    let widest = 0;
    for (let i = 1; i < sent.length; i++) widest = Math.max(widest, Math.hypot(sent[i].x - sent[i - 1].x, sent[i].y - sent[i - 1].y, sent[i].z - sent[i - 1].z));
    let [n, old] = [0, 0];
    for (const s of seen) {
      let best = Infinity;
      let i = n;
      for (let at = n; at + 1 < sent.length && sent[at].at <= s.at; at++) {
        const d = off(s, sent[at], sent[at + 1]);
        if (d < best - 0.001) [best, i] = [d, at];
      }
      if (best === Infinity) continue; // before the first step
      assert.ok(best < 0.2 + (widest / DT) * 0.048, `seen at ${JSON.stringify(s)}, ${best.toFixed(2)} m from every step`);
      if (s.at - sent[i + 1].at > 120) old++;
      n = Math.max(0, i - 1);
    }
    return old / seen.length;
  };
  const [byPad, byKeys] = [late(pad), late(mouse)];
  assert.ok(byPad < 0.1 + byKeys * 1.5, `old steps: ${(byPad * 100).toFixed(1)} % of the looks with the pad, ${(byKeys * 100).toFixed(1)} % with keys`);
});

// ── The weekly run ──
test('a weekly run with a stick goes eight ways, and the server takes it', async () => {
  let week = weekOf(Date.now());
  while (weeklyOf(week).id !== 'flick') week--;
  const { drill, seed, level, rule } = weeklyOf(week);
  const ways = new Set<string>();
  const hands = restless(3);
  const { run, tape } = taped(drill, seed, level, (r, p, input, tick) => {
    const fire = hands(r, p, input, tick);
    input.forward = input.back = input.left = input.right = false;
    const way = tick * 0.013; // round and round, at any angle
    input.moveX = Math.sin(way) * 0.9;
    input.moveY = Math.cos(way) * 0.9;
    ways.add(way.toFixed(2));
    return fire;
  }, rule);
  assert.ok(ways.size > 100);
  const again = playTape(tape, drill, seed, level, rule);
  assert.deepEqual([again.parted, again.run.score, again.run.t], [null, run.score, run.t]);
  const cookie = await account('pad-one', 'Pad');
  const ticket = ticketFor(week, Date.now() - Math.round((run.t + 0.9) * 1000));
  const res = await fetch(`${server.http}/api/weekly/run?ticket=${ticket}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Cookie: `igsession=${cookie}` }, body: Buffer.from(tape) });
  const said = (await res.json()) as { me?: { score: number } };
  assert.deepEqual([res.status, said.me?.score], [200, run.score], JSON.stringify(said));
});
