// Deep End's water: the tide is one clock, swimming passes the server's checks,
// and no water level traps anybody.
//   node --import tsx --test tests/water.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEEPEND, MAPS } from '../src/game/arena-map-data';
import { TICK_DT } from '../src/game/constants';
import { Player } from '../src/game/player';
import type { InputState, Vec3 } from '../src/game/types';
import { swimIn } from '../src/game/water/medium';
import { depthAt, mediumAt } from '../src/game/water/pool';
import { secondsSinceWet, tideAt, tideCycleSec } from '../src/game/water/tide';
import { validPlayerMove } from '../server/game-validation';

const KEYS: InputState = { forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false, boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0 };
const SPEC = DEEPEND.water!;
const TIDE = SPEC.tide;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const solidAt = (p: Vec3) =>
  DEEPEND.boxes.some((b) => p.x > b.min.x - 0.4 && p.x < b.max.x + 0.4 && p.z > b.min.z - 0.4 && p.z < b.max.z + 0.4 && p.y + 1.8 > b.min.y && p.y < b.max.y);

test('the tide depends on the match clock alone and never jumps', () => {
  const cycle = tideCycleSec(TIDE) * 1000;
  assert.equal(tideAt(TIDE, 0).level, TIDE.high);
  assert.equal(tideAt(TIDE, -5).level, TIDE.high);
  assert.equal(tideAt(TIDE, NaN).level, TIDE.high);
  let prev = tideAt(TIDE, 0).level;
  let lo = Infinity;
  const phases = new Set<string>();
  for (let ms = 0; ms <= cycle * 2; ms += 50) {
    const t = tideAt(TIDE, ms);
    assert.ok(Math.abs(t.level - prev) < 0.03, `level jumps at ${ms} ms`);
    assert.ok(Math.abs(t.level - tideAt(TIDE, ms + cycle).level) < 1e-6);
    prev = t.level;
    lo = Math.min(lo, t.level);
    phases.add(t.phase);
  }
  assert.ok(Math.abs(lo - TIDE.low) < 1e-6);
  assert.deepEqual([...phases].sort(), ['drain', 'high', 'low', 'rise', 'warn']);
});

test('tiles stay wet only where the water has been', () => {
  const low = (TIDE.highHold + TIDE.drain + 2) * 1000;
  assert.equal(secondsSinceWet(TIDE, low, TIDE.low - 0.1), 0);
  const mid = secondsSinceWet(TIDE, low, (TIDE.low + TIDE.high) / 2);
  const top = secondsSinceWet(TIDE, low, TIDE.high - 0.05);
  assert.ok(mid > 0 && top > mid && top < 20);
  assert.equal(secondsSinceWet(TIDE, low, TIDE.high + 0.2), 60);
});

test('no spawn is ever under water', () => {
  for (const { map } of MAPS) {
    if (!map.water) continue;
    for (const s of map.spawns) assert.ok(s.y >= map.water.tide.high, `${map.name} spawn at ${s.y}`);
  }
});

test('random play in the pool passes the server\'s movement checks', () => {
  let swum = 0;
  for (let run = 0; run < 16; run++) {
    const rand = rng(run + 1);
    const p = new Player({ x: rand() * 8 - 4, y: 6.01, z: rand() * 20 - 10 });
    while (solidAt(p.pos)) p.pos = { x: rand() * 28 - 14, y: 6.01, z: rand() * 40 - 20 };
    let ms = run * 5000;
    let keys: InputState = { ...KEYS };
    for (let i = 0; i < 64 * 40; i++, ms += TICK_DT * 1000) {
      if (i % 24 === 0) {
        keys = { ...KEYS, forward: rand() < 0.8, left: rand() < 0.3, right: rand() < 0.3, jump: rand() < 0.5 };
        // Mostly aim back at the pool, so the swim keeps going.
        p.yaw = rand() < 0.6 ? Math.atan2(p.pos.x - (rand() * 20 - 8), p.pos.z - (rand() * 16 - 8)) : rand() * 6.28;
        p.pitch = -rand() * 1.4;
      }
      const from = { ...p.pos };
      const pool = mediumAt(DEEPEND, ms);
      p.medium = swimIn(pool);
      if (depthAt(pool, p.pos) > 0.3) swum++;
      p.step({ ...keys, jumpPressed: rand() < 0.04, dashPressed: rand() < 0.01, boostPressed: rand() < 0.02 }, TICK_DT, DEEPEND);
      assert.ok(Number.isFinite(p.pos.x + p.pos.y + p.pos.z));
      assert.ok(validPlayerMove('deepend', from, p.pos), `rejected ${JSON.stringify(from)} → ${JSON.stringify(p.pos)}`);
      const flat = Math.hypot(p.pos.x - from.x, p.pos.z - from.z) / TICK_DT;
      assert.ok(flat < 60 && Math.abs(p.pos.y - from.y) / TICK_DT < 60, `too fast: ${flat}`);
    }
  }
  // Together, not each: about one random run in 22 stays on the deck.
  assert.ok(swum > 16 * 200, `the runs hardly swam (${swum} ticks)`);
});

test('from anywhere in the pool, at any level, you reach the deck', () => {
  // A plain player: hold jump, head for the shallow end, hop when something
  // blocks the way. No boost, no dash.
  const starts: Vec3[] = [
    { x: 13.4, y: 0.01, z: 4.9 }, { x: 13.4, y: 0.01, z: -4.9 }, { x: 9, y: 0.01, z: 0 }, { x: 0, y: 2.41, z: 3 },
    { x: 13.5, y: 2.41, z: 12.5 }, { x: -3, y: 2.41, z: 12.5 }, { x: 5, y: 2.41, z: -12.5 }, { x: -7, y: 3.61, z: -7 },
  ];
  for (let level = TIDE.low; level <= TIDE.high + 1e-6; level += 0.41) {
    for (const from of starts) {
      if (solidAt(from)) continue;
      const p = new Player({ ...from });
      const south = from.z > 0 ? 1 : -1;
      // Out of the tunnels first (through portal A or the notch), then west.
      const route = Math.abs(from.z) > 11 ? [{ x: from.x > 8 ? 13.5 : from.x < 0 ? -3 : 5, z: 6 * south }] : [];
      route.push({ x: 2.6, z: 3.6 * south }, { x: 0, z: 6.6 * south }, { x: -12, z: 4 * south }, { x: -17.5, z: 13.5 * south });
      p.medium = swimIn({ surfaceY: level, x0: SPEC.x0, z0: SPEC.z0, x1: SPEC.x1, z1: SPEC.z1 });
      let leg = 0;
      let still = 0;
      let out = Infinity;
      for (let t = 0; t < 14; t += TICK_DT) {
        const to = route[Math.min(leg, route.length - 1)];
        if (Math.hypot(to.x - p.pos.x, to.z - p.pos.z) < 1) leg++;
        p.yaw = Math.atan2(p.pos.x - to.x, p.pos.z - to.z);
        still = Math.hypot(p.vel.x, p.vel.z) < 2 ? still + 1 : 0;
        const hop = still > 6 && still % 14 === 7;
        p.step({ ...KEYS, forward: true, jump: true, jumpPressed: hop }, TICK_DT, DEEPEND);
        if (p.onGround && p.pos.y >= 5.99) { out = t; break; }
      }
      assert.ok(out < 14, `stuck from ${JSON.stringify(from)} with the water at ${level.toFixed(2)}; ended at ${JSON.stringify(p.pos)}`);
    }
  }
});
