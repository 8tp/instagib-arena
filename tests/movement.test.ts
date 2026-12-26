// The movement rules (src/game/move-tuning.ts): what changed on purpose, and
// what must stay exactly as it was.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { movePlayer, movePlayerStepped } from '../src/game/collision';
import { TICK_DT as DT } from '../src/game/constants';
import { MOVE, OLD_MOVE } from '../src/game/move-tuning';
import { Player } from '../src/game/player';
import type { ArenaMap } from '../src/game/arena-map-data';
import type { AABB, InputState } from '../src/game/types';

const NEW = { ...MOVE };
afterEach(() => void Object.assign(MOVE, NEW));

const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): AABB => ({ min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } });
const FLOOR = box(-900, -1, -900, 900, 0, 900);
const arena = (...boxes: AABB[]) => ({ boxes: [FLOOR, ...boxes] }) as unknown as ArenaMap;
const EMPTY = arena();

const keys = (o: Partial<InputState> = {}): InputState => ({
  forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false,
  boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0, ...o,
});
const speed = (p: Player) => Math.hypot(p.vel.x, p.vel.z);
function runner(map = EMPTY, ticks = 40): Player {
  const p = new Player({ x: 0, y: 0.001, z: 0 });
  p.holdToHop = false;
  for (let i = 0; i < ticks; i++) p.step(keys({ forward: true }), DT, map);
  return p;
}
// Steps until `done`, returns the ticks it took (−1 = never).
function until(p: Player, map: ArenaMap, k: Partial<InputState>, done: () => boolean, max = 200): number {
  for (let i = 0; i < max; i++) {
    p.step(keys(k), DT, map);
    if (done()) return i;
  }
  return -1;
}

test('running, jump height and air time are untouched', () => {
  const heights = [NEW, { ...NEW, ...OLD_MOVE }].map((rules) => {
    Object.assign(MOVE, rules);
    const p = runner();
    assert.ok(Math.abs(speed(p) - 10) < 0.01);
    p.step(keys({ forward: true, jumpPressed: true }), DT, EMPTY);
    let top = 0;
    until(p, EMPTY, { forward: true }, () => ((top = Math.max(top, p.pos.y)), p.onGround));
    return top;
  });
  assert.equal(heights[0], heights[1]);
  assert.ok(Math.abs(heights[0] - 1.69) < 0.02);
});

test('strong air control does not raise the strafe-jump ceiling', () => {
  const [now, before] = [NEW.airControl, OLD_MOVE.airControl!].map((airControl) => {
    MOVE.airControl = airControl;
    const p = runner();
    let side = 1;
    for (let i = 0; i < 640; i++) {
      const jump = p.onGround;
      // The best line: keep the keys' direction where the air budget is just used up.
      const angle = Math.acos(Math.min(1, Math.max(0, (MOVE.airBudget - MOVE.airAccel * MOVE.runSpeed * DT) / speed(p))));
      p.yaw = Math.atan2(-p.vel.x, -p.vel.z) - side * angle + (side * Math.PI) / 2;
      p.step(keys({ right: side > 0, left: side < 0, jumpPressed: jump }), DT, EMPTY);
      if (jump) side = -side;
    }
    return speed(p);
  });
  assert.ok(before > 40, `${before}`);
  assert.ok(Math.abs(now - before) < 0.5, `${now} against ${before}`);
});

test('W and the mouse turn the flight, slower at speed', () => {
  const turned = [10, 22].map((v0) => {
    const p = runner();
    p.vel.z = -v0;
    p.step(keys({ forward: true, jumpPressed: true }), DT, EMPTY);
    p.vel.z = -v0;
    for (let i = 0; i < 44; i++) {
      p.yaw = Math.min(1, i / 19) * (Math.PI / 2);
      p.step(keys({ forward: true }), DT, EMPTY);
    }
    assert.ok(Math.abs(speed(p) - v0) < 0.2, 'turning adds no speed');
    return (Math.atan2(-p.vel.x, -p.vel.z) * 180) / Math.PI;
  });
  assert.ok(turned[0] > 60 && turned[0] < 85, `${turned[0]}`);
  assert.ok(turned[1] > 10 && turned[1] < 25, `${turned[1]}`);
});

test('a jump pressed up to 100 ms before the ground hops off it with full speed', () => {
  for (const early of [1, 3, 5]) {
    const p = runner();
    p.vel.z = -18;
    p.step(keys({ jumpPressed: true }), DT, EMPTY);
    let ticks = 0;
    const probe = Object.assign(new Player(p.pos), { vel: { ...p.vel } });
    while (!probe.onGround) {
      probe.step(keys(), DT, EMPTY);
      ticks++;
    }
    for (let i = 0; i < ticks - early; i++) p.step(keys(), DT, EMPTY);
    p.step(keys({ jumpPressed: true }), DT, EMPTY);
    assert.equal(p.events.airJumped, false, `${early} ticks early`);
    assert.ok(until(p, EMPTY, {}, () => p.events.jumped, 10) >= 0, `${early} ticks early`);
    assert.ok(speed(p) > 17.9, `${speed(p)}`);
    assert.equal(p.airJumpsLeft, 1);
  }
});

test('high in the air a press is the air jump at once', () => {
  const p = runner();
  p.step(keys({ jumpPressed: true }), DT, EMPTY);
  for (let i = 0; i < 24; i++) p.step(keys(), DT, EMPTY);
  p.step(keys({ jumpPressed: true }), DT, EMPTY);
  assert.equal(p.events.airJumped, true);
  assert.equal(p.airJumpsLeft, 0);
});

test('a press that waited for a landing that never came is still the air jump', () => {
  // The floor ahead is pulled away while the press waits.
  const solid = arena();
  const gone = { boxes: [] } as unknown as ArenaMap;
  const p = runner();
  p.step(keys({ jumpPressed: true }), DT, solid);
  while (p.vel.y > -8 || p.pos.y > 0.6) p.step(keys(), DT, solid);
  p.step(keys({ jumpPressed: true }), DT, solid);
  assert.equal(p.events.airJumped, false);
  assert.ok(until(p, gone, {}, () => p.events.airJumped, 12) >= 0);
});

test('holding jump hops on every landing, unless switched off', () => {
  for (const on of [true, false]) {
    const p = runner();
    p.holdToHop = on;
    let ground = 0;
    p.step(keys({ forward: true, jump: true, jumpPressed: true }), DT, EMPTY);
    for (let i = 0; i < 320; i++) {
      p.step(keys({ forward: true, jump: true }), DT, EMPTY);
      if (p.onGround) ground++;
    }
    assert.ok(on ? ground < 10 : ground > 250, `${on}: ${ground}`);
  }
});

test('a dash gets through while jump is held', () => {
  const p = runner();
  p.holdToHop = true;
  p.step(keys({ forward: true, jump: true, jumpPressed: true }), DT, EMPTY);
  while (p.pos.y > 0.3 || p.vel.y > 0) p.step(keys({ forward: true, jump: true }), DT, EMPTY);
  p.step(keys({ forward: true, jump: true, dashPressed: true }), DT, EMPTY);
  assert.ok(until(p, EMPTY, { forward: true, jump: true }, () => p.events.dashed, 8) >= 0);
  assert.ok(until(p, EMPTY, { forward: true, jump: true }, () => p.events.jumped, 16) >= 8, 'the whole dash, then the hop');
  assert.ok(speed(p) > 21.5);
});

test('a jump ends a dash at any moment and keeps its speed', () => {
  for (const wait of [0, 1, 4, 8]) {
    const p = runner();
    p.step(keys({ forward: true, dashPressed: true, jumpPressed: wait === 0 }), DT, EMPTY);
    for (let i = 1; i < wait; i++) p.step(keys({ forward: true }), DT, EMPTY);
    p.step(keys({ forward: true, jumpPressed: wait > 0 }), DT, EMPTY);
    let top = 0;
    until(p, EMPTY, { forward: true }, () => ((top = Math.max(top, p.pos.y)), p.onGround));
    assert.ok(top > 1.6, `${wait}: ${top}`);
    assert.ok(speed(p) > 21.5, `${wait}: ${speed(p)}`);
  }
});

test('jumping out of a dash past an edge costs the air jump', () => {
  const cliff = { boxes: [box(-5, -1, -6, 5, 0, 900)] } as unknown as ArenaMap;
  const p = runner(cliff, 24);
  while (p.pos.z > -5.5) p.step(keys({ forward: true }), DT, cliff);
  p.step(keys({ forward: true, dashPressed: true }), DT, cliff);
  while (p.pos.z > -7) p.step(keys({ forward: true }), DT, cliff);
  assert.ok(p.dashTimer > 0);
  p.step(keys({ forward: true, jumpPressed: true }), DT, cliff);
  assert.equal(p.events.airJumped, true);
  assert.equal(p.airJumpsLeft, 0);
});

test('one wall-jump at 18 m/s is a gain, not a brake', () => {
  const wall = arena(box(0.45, 0, -900, 2, 30, 900));
  const p = new Player({ x: 0, y: 1, z: 0 });
  p.vel = { x: 1, y: 2, z: -18 };
  for (let i = 0; i < 4; i++) p.step(keys({ right: true }), DT, wall);
  const before = speed(p);
  const along = Math.abs(p.vel.z);
  p.step(keys({ right: true, jumpPressed: true }), DT, wall);
  assert.equal(p.events.wallJumped, true);
  assert.ok(Math.abs(p.vel.z) > along * 0.9, `${along} → ${p.vel.z} along the wall`);
  assert.ok(speed(p) > before, `${before} → ${speed(p)}`);
  assert.ok(Math.abs(p.vel.x + MOVE.wallPush) < 0.1);
  assert.ok(p.vel.y > 6.5);
});

// W held, Space at every wall of a 3 m corridor: speed after each distance (m),
// for the best of many aims.
function corridor(...marks: number[]): number[] {
  const map = { boxes: [box(-9, -1, -900, 9, 0, 900), box(1.5, 0, -900, 4, 200, 900), box(-4, 0, -900, -1.5, 200, 900)] } as unknown as ArenaMap;
  const best = marks.map(() => 0);
  for (let aim = 0; aim <= 85; aim += 2.5) {
    const p = runner(map);
    const start = p.pos.z;
    let side = 1;
    let last = 1;
    let reached = 0;
    for (let i = 0; i < 64 * 40 && reached < marks.length; i++) {
      p.yaw = (-side * aim * Math.PI) / 180;
      p.step(keys({ forward: true, jump: true, jumpPressed: p.onGround || last !== 0 }), DT, map);
      // A touch shows as the speed across the corridor stopping dead.
      last = !p.onGround && !p.events.wallJumped && Math.abs(p.vel.x) < 1e-9 ? Math.sign(p.pos.x) : 0;
      if (last !== 0) side = -last;
      while (reached < marks.length && start - p.pos.z >= marks[reached]) best[reached] = Math.max(best[reached++], speed(p));
    }
  }
  return best;
}

test('wall-jumps in a corridor: 13 to 14 m/s after 30 m, level by 18, and well short of strafing', () => {
  const [at30, at100, at300, at400] = corridor(30, 100, 300, 400);
  assert.ok(at30 > 13 && at30 < 14.2, `30 m: ${at30}`);
  assert.ok(at100 < 17, `100 m: ${at100}`);
  assert.ok(at300 > 17 && at300 < 18.2, `300 m: ${at300}`);
  assert.ok(at400 - at300 < 0.4, `still climbing: ${at300} → ${at400}`);
  // Three seconds of clean strafe-jumping are worth more than any chain of them.
  const p = runner();
  let side = 1;
  for (let i = 0; i < 192; i++) {
    const jump = p.onGround;
    const angle = Math.acos(Math.min(1, Math.max(0, (MOVE.airBudget - MOVE.airAccel * MOVE.runSpeed * DT) / speed(p))));
    p.yaw = Math.atan2(-p.vel.x, -p.vel.z) - side * angle + (side * Math.PI) / 2;
    p.step(keys({ right: side > 0, left: side < 0, jumpPressed: jump }), DT, EMPTY);
    if (jump) side = -side;
  }
  assert.ok(speed(p) > at400 + 5, `strafing ${speed(p)}, walls ${at400}`);
});

test('wall-jumps still climb between two walls', () => {
  const shaft = arena(box(1, 0, -900, 3, 200, 900), box(-3, 0, -900, -1, 200, 900));
  const p = new Player({ x: 0, y: 0.001, z: 0 });
  let side = 1;
  let top = 0;
  p.step(keys(), DT, shaft);
  p.step(keys({ right: true, jumpPressed: true }), DT, shaft);
  for (let i = 0; i < 192; i++) {
    const touch = !p.onGround && Math.abs(p.vel.x) < 1e-9 && Math.abs(p.pos.x) > 0.59;
    if (touch) side = -Math.sign(p.pos.x);
    p.step(keys({ right: side > 0, left: side < 0, jumpPressed: touch }), DT, shaft);
    top = Math.max(top, p.pos.y);
  }
  assert.ok(top > 10, `${top} m in 3 s`);
});

test('ledges up to half a metre are walked onto, higher ones are not', () => {
  for (const [height, up] of [[0.02, true], [0.3, true], [0.5, true], [0.52, false], [1, false]] as const) {
    const map = arena(box(-5, 0, -20, 5, height, -8));
    const p = runner(map, 80);
    assert.equal(p.pos.z < -8.5, up, `${height} m`);
    if (up) assert.ok(speed(p) > 9.9, 'without losing speed');
    if (up) assert.ok(p.onGround);
  }
});

test('stepping up in a jump reaches nothing walking could not', () => {
  // The top of a jump is 1.69 m; with half a metre on top it would clear 2 m.
  for (const height of [0.6, 1.72, 2]) {
    const map = arena(box(-5, 0, -20, 5, height, -4));
    for (let start = 0; start < 24; start++) {
      for (const stepUp of [0, 0.5]) {
        MOVE.stepUp = stepUp;
        const p = runner(map, start);
        p.step(keys({ forward: true, jumpPressed: true }), DT, map);
        for (let i = 0; i < 60; i++) p.step(keys({ forward: true }), DT, map);
        if (height > 1.7) assert.ok(p.pos.y < 0.01, `${height} m, step ${stepUp}: ${p.pos.y}`);
      }
    }
  }
});

test('no step under a low ceiling, off a wall or in open air', () => {
  const size = { x: 0.8, y: 1.8, z: 0.8 };
  const go = { x: 0, y: -0.01, z: -0.3 };
  const ledge = box(-5, 0, -9, 5, 0.4, -0.5);
  const at = { x: 0, y: 1e-4, z: 0 };
  assert.ok(movePlayerStepped(at, size, go, [FLOOR, ledge], 0.5).stepped > 0.39);
  assert.equal(movePlayerStepped(at, size, go, [FLOOR, ledge, box(-5, 2, -9, 5, 3, 9)], 0.5).stepped, 0);
  assert.equal(movePlayerStepped(at, size, go, [FLOOR, box(-5, 0, -9, 5, 9, -0.5)], 0.5).stepped, 0);
  const high = { x: 0, y: 5, z: 0 };
  const shelf = box(-5, 0, -9, 5, 5.2, -0.5);
  assert.deepEqual(movePlayerStepped(high, size, go, [FLOOR, shelf], 0.5).position, movePlayer(high, size, go, [FLOOR, shelf]).position);
});

test('a medium takes over the tick while the body is in it', () => {
  const p = runner();
  p.medium = (b) => ({ vel: { x: b.vel.x * 0.5, y: 1, z: b.vel.z * 0.5 }, jumpHandled: b.jumpPressed, leapt: b.jumpPressed, leapWait: 0.4 });
  p.airJumpsLeft = 0;
  const v = speed(p);
  p.step(keys({ forward: true, jumpPressed: true }), DT, EMPTY);
  assert.ok(Math.abs(speed(p) - v / 2) < 1e-6);
  assert.equal(p.vel.y, 1);
  assert.equal(p.events.leapt, true);
  assert.equal(p.airJumpsLeft, 1);
  p.medium = () => null;
  p.step(keys({ forward: true }), DT, EMPTY);
  assert.ok(p.vel.y < 1, 'gravity is back');
});
