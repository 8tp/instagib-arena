// Backrooms: the water traps nobody, and the lamps stay far inside the flash
// limits and never leave the room dark.
//   node --import tsx --test tests/backrooms.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BACKROOMS } from '../src/game/arena-map-data';
import { LINK_BOOST, LINK_DOOR, navFor } from '../src/game/bot-nav';
import { TICK_DT } from '../src/game/constants';
import { rayAabb } from '../src/game/collision';
import { BACKROOMS_LEVEL } from '../src/game/maps/backrooms';
import { Player } from '../src/game/player';
import type { InputState } from '../src/game/types';
import { swimIn } from '../src/game/water/medium';
import { buzzAt, lampsAt, OUT } from '../src/game/water/room-lights';

const KEYS: InputState = { forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false, boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0 };
const { x0, z0, x1, z1, tide } = BACKROOMS.water!;
const CARPET = BACKROOMS_LEVEL.carpet;

test('from anywhere in the pools, at any level, you walk and swim back up', () => {
  // The way up without a boost, a dash or a door, from every spot down there.
  const g = navFor(BACKROOMS);
  const cost = new Float64Array(g.nodes.length).fill(Infinity);
  const next = new Int32Array(g.nodes.length).fill(-1);
  const into: { from: number; cost: number }[][] = g.nodes.map(() => []);
  g.nodes.forEach((n, from) => n.links.forEach((l) => { if (l.kind !== LINK_BOOST && l.kind !== LINK_DOOR) into[l.to].push({ from, cost: l.cost }); }));
  const todo = new Set<number>();
  g.nodes.forEach((n, i) => { if (Math.abs(n.y - CARPET) < 0.05) { cost[i] = 0; todo.add(i); } });
  while (todo.size) {
    let cur = -1;
    for (const i of todo) if (cur < 0 || cost[i] < cost[cur]) cur = i;
    todo.delete(cur);
    for (const l of into[cur]) if (cost[cur] + l.cost < cost[l.from]) { cost[l.from] = cost[cur] + l.cost; next[l.from] = cur; todo.add(l.from); }
  }
  // The bots' map knows no swimming: from the bottom of the deep, make for the
  // nearest edge with nothing in between.
  const known = [...next.keys()].filter((i) => cost[i] < Infinity && g.nodes[i].y < CARPET - 0.3);
  g.nodes.forEach((n, i) => {
    if (cost[i] < Infinity) return;
    let best = Infinity;
    for (const k of known) {
      const to = g.nodes[k];
      const far = Math.hypot(to.x - n.x, to.z - n.z);
      if (far + cost[k] * 5 >= best) continue;
      const dir = { x: (to.x - n.x) / far, y: 0, z: (to.z - n.z) / far };
      const clear = [-0.45, 0.45].every((u) => BACKROOMS.boxes.every((b) => { const t = rayAabb({ x: n.x - dir.z * u, y: tide.high + 0.9, z: n.z + dir.x * u }, dir, b); return t === null || t > far; }));
      if (clear) { best = far + cost[k] * 5; next[i] = k; }
    }
  });
  const below = g.nodes.map((_, i) => i).filter((i) => g.nodes[i].y < CARPET - 0.3);
  assert.ok(below.length > 100);
  for (const level of [tide.low, tide.high]) {
    for (let k = level === tide.low ? 0 : 1; k < below.length; k += 3) {
      const from = g.nodes[below[k]];
      const p = new Player({ x: from.x, y: from.y + 0.02, z: from.z });
      p.medium = swimIn({ surfaceY: level, x0, z0, x1, z1 });
      let at = below[k];
      let still = 0;
      let out = false;
      for (let t = 0; t < 40 && !out; t += TICK_DT) {
        const n = g.nodes[at];
        const deep = n.y < level - 1; // the bottom is no place to stand: swim over it
        if (Math.hypot(n.x - p.pos.x, n.z - p.pos.z) < 0.7 && (deep || Math.abs(n.y - p.pos.y) < 0.6) && next[at] >= 0) at = next[at];
        const to = g.nodes[at];
        p.yaw = Math.atan2(p.pos.x - to.x, p.pos.z - to.z);
        still = Math.hypot(p.vel.x, p.vel.z) < 2 ? still + 1 : 0;
        const wet = p.pos.y < level - 0.9;
        p.step({ ...KEYS, forward: true, jump: wet || to.y > p.pos.y + 0.55, jumpPressed: (still > 6 && still % 14 === 7) || (p.onGround && to.y > p.pos.y + 0.55) }, TICK_DT, BACKROOMS);
        out = p.onGround && p.pos.y >= CARPET - 0.02;
      }
      assert.ok(out, `stuck from ${JSON.stringify([from.x, from.y, from.z])} with the water at ${level}; ended at ${JSON.stringify(p.pos)}`);
    }
  }
});

test('a block of lamps goes out rarely, once, and never leaves the room dark', () => {
  const STEP = 5;
  for (const reduced of [false, true]) {
    let prev = 1;
    const dips: number[] = []; // when it started getting darker
    let falling = false;
    let dark = 0;
    for (let ms = 0; ms < 20 * 60_000; ms += STEP) {
      const { dim } = lampsAt(ms, 4, reduced);
      assert.ok(dim >= OUT.dark - 1e-9 && dim <= 1);
      if (dim < prev - 1e-9 && !falling) { falling = true; dips.push(ms); }
      else if (dim > prev + 1e-9) falling = false;
      if (dim < 0.95) dark += STEP;
      if (reduced) assert.ok(Math.abs(dim - prev) < 0.002, 'with reduced effects it only fades');
      prev = dim;
    }
    assert.equal(dips.length, 30, 'one dip every forty seconds, and none of them flickers');
    dips.slice(1).forEach((t, i) => assert.ok(t - dips[i] > 10_000));
    assert.ok(dark / (20 * 60_000) < 0.12);
  }
});

test('the bad tube dips by a tenth, at most once a second, and is still with reduced effects', () => {
  let prev = 1;
  let falling = false;
  const dips: number[] = [];
  for (let ms = 0; ms < 10 * 60_000; ms += 4) {
    const b = buzzAt(ms);
    assert.ok(b >= 0.9 - 1e-9 && b <= 1);
    if (b < prev - 1e-9 && !falling) { falling = true; dips.push(ms); }
    else if (b > prev + 1e-9) falling = false;
    prev = b;
    assert.equal(buzzAt(ms, true), 0.95);
  }
  for (let i = 0; i + 2 < dips.length; i++) assert.ok(dips[i + 2] - dips[i] > 1000, 'three dips inside a second');
});

test('everybody sees the same lamps: the clock decides, nothing else', () => {
  for (const ms of [0, 9_600, 64_400, 101_234, 303_200]) assert.deepEqual(lampsAt(ms, 4), lampsAt(ms, 4));
  assert.equal(lampsAt(-500, 4).phase, 'on');
});
