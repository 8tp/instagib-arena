// The picture while two people trade.
import assert from 'node:assert/strict';
import test from 'node:test';
import { bestSide, inTheWay, onPicture, OVER_THE_WINDOW, pairShot, TradeView, type Shot } from '../src/game/hub/trade-view';
import { MAPS } from '../src/game/arena-map-data';
import { clearLine } from '../src/game/replay-camera';
import type { AABB, Vec3 } from '../src/game/types';

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): AABB => ({ min: v(x0, y0, z0), max: v(x1, y1, z1) });
const FLOOR = box(-50, -1, -50, 50, 0, 50);
const WIDE = 16 / 9;
const me = v(0, 0, 0);
const them = v(2.4, 0, 0);
const inside = (p: Vec3, boxes: readonly AABB[]) => boxes.some((b) => p.x > b.min.x && p.x < b.max.x && p.y > b.min.y && p.y < b.max.y && p.z > b.min.z && p.z < b.max.z);
const spots = (a: Vec3, b: Vec3, s: Shot, aspect: number) => [a, b].flatMap((p) => [0, 1.8].map((h) => onPicture(v(p.x, p.y + h, p.z), s, aspect)!));

test('in the open: you left, the other one right, both over the window, upright and level', () => {
  for (const yaw of [0, 1, 2.5, -2]) {
    const b = v(2.4 * Math.cos(yaw), 0, -2.4 * Math.sin(yaw));
    for (const aspect of [4 / 3, WIDE, 21 / 9]) {
      const side = bestSide(me, b, [FLOOR], aspect);
      assert.deepEqual(side, { turn: 0, rise: 0 });
      const [feet, head, theirFeet, theirHead] = spots(me, b, pairShot(me, b, side, [FLOOR], aspect), aspect);
      assert.ok(feet.x < 0.5 && theirFeet.x > 0.5 && Math.abs(feet.x + theirFeet.x - 1) < 0.01, 'the two are in the middle');
      for (const s of [feet, head, theirFeet, theirHead]) assert.ok(s.x > 0.04 && s.x < 0.96 && s.y > 0.04 && s.y < OVER_THE_WINDOW.bottom, `${JSON.stringify(s)} at ${aspect}`);
      assert.ok(feet.y - head.y > 0.3, 'and not small');
    }
  }
});

test('the window at the side: they are in the part it leaves free', () => {
  const free = { left: 0, top: 0, right: 0.625, bottom: 1 };
  for (const s of spots(me, them, pairShot(me, them, bestSide(me, them, [FLOOR], WIDE, free), [FLOOR], WIDE, free), WIDE)) assert.ok(s.x > 0.02 && s.x < 0.625 && s.y > 0.02 && s.y < 0.98, JSON.stringify(s));
});

test('a wall on this side: from the other one; walls on both: from closer; never in one', () => {
  const south = box(-20, 0, 1.2, 20, 6, 2), north = box(-20, 0, -2, 20, 6, -1.2);
  const other = bestSide(me, them, [FLOOR, south], WIDE);
  assert.ok(Math.cos(other.turn) < 0, 'the other side');
  const lane = [FLOOR, south, north];
  const side = bestSide(me, them, lane, WIDE);
  const s = pairShot(me, them, side, lane, WIDE);
  assert.ok(!inside(s.at, lane));
  for (const p of spots(me, them, s, WIDE).filter((_, i) => i % 2)) assert.ok(p && p.x > 0 && p.x < 1 && p.y > 0 && p.y < 0.61, `both heads: ${JSON.stringify(p)}`);
});

test('a wall beside the lens does not fill the picture: rather from the open side', () => {
  // Along the way you look, a wall ends half a metre past the middle between the two.
  const wall = box(1.7, 0, 0.9, 9, 4, 30);
  const side = bestSide(me, them, [FLOOR, wall], WIDE);
  const s = pairShot(me, them, side, [FLOOR, wall], WIDE);
  let covered = 0;
  for (let i = 0; i <= 10; i++) {
    const t = Math.tan((s.fov * Math.PI) / 360) * WIDE * ((i / 10) * 2 - 1);
    const far = 0.7 * Math.hypot(s.at.x - 1.2, s.at.z);
    const to = v(s.at.x + (Math.cos(s.yaw) * t - Math.sin(s.yaw)) * far, 1.4, s.at.z + (-Math.sin(s.yaw) * t - Math.cos(s.yaw)) * far);
    if (!clearLine([wall], s.at, to)) covered++;
  }
  assert.ok(covered <= 1, `${covered} of 11`);
});

test('on every map, wherever two can stand: never in a wall, on the way there and back too', () => {
  let n = 0, both = 0, left = 0, cuts = 0;
  for (const { label, map } of MAPS) {
    for (const [i, spawn] of map.spawns.entries()) {
      for (const turn of [0, 1.3, 2.6, 3.9, 5.2]) {
        const a = v(spawn.x, spawn.y, spawn.z), far = 1.2 + ((i * 7) % 5) * 0.45;
        const b = v(a.x + Math.cos(turn) * far, a.y, a.z + Math.sin(turn) * far);
        const body = box(b.x - 0.4, b.y + 0.1, b.z - 0.4, b.x + 0.4, b.y + 1.8, b.z + 0.4);
        if (map.boxes.some((w) => w.min.x < body.max.x && w.max.x > body.min.x && w.min.y < body.max.y && w.max.y > body.min.y && w.min.z < body.max.z && w.max.z > body.min.z)) continue;
        if (!clearLine(map.boxes, v(a.x, a.y + 1.3, a.z), v(b.x, b.y + 1.3, b.z))) continue; // (they have to see each other)
        const eyes: Shot = { at: v(a.x, a.y + 1.6, a.z), yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)), pitch: 0, fov: 74 };
        const view = new TradeView();
        view.start();
        let last = eyes.at;
        for (let f = 0; f < 120; f++) {
          if (f === 60) view.on = false;
          const s = view.place(eyes, a, b, map.boxes, WIDE, 1 / 60);
          assert.ok(!inside(s.at, map.boxes), `${label} spawn ${i} turn ${turn} frame ${f}`);
          const step = Math.hypot(s.at.x - last.x, s.at.y - last.y, s.at.z - last.z);
          if (step > 0.6) cuts++;
          assert.ok(step < 0.6 || f % 60 === 0, `${label} spawn ${i} turn ${turn} frame ${f}: ${step.toFixed(2)} m in one frame`);
          last = s.at;
          if (f === 59) {
            n++;
            if (!view.turned) left++;
            if (spots(a, b, s, WIDE).filter((_, j) => j % 2).every((p) => p && p.x > 0 && p.x < 1 && p.y > 0 && p.y < 0.62)) both++;
          }
        }
        assert.equal(view.active, false);
        assert.deepEqual(last, eyes.at, 'back where it was');
      }
    }
  }
  console.log(`${n} pairs: both heads in the free part ${both}, you on the left ${left}, cuts ${cuts}`);
  assert.ok(n > 200 && both === n && left > n * 0.75 && cuts < n * 0.05);
});

test('whoever stands between the lens and the two is in the way, nobody else', () => {
  const s = pairShot(me, them, { turn: 0, rise: 0 }, [FLOOR], WIDE);
  assert.ok(s.at.z > 3, 'it looks along -z');
  assert.ok(inTheWay(v(1, 0, 2), s, me, them));
  assert.ok(!inTheWay(v(1, 0, 0.3), s, me, them), 'beside them');
  assert.ok(!inTheWay(v(1, 0, -3), s, me, them), 'behind them');
  assert.ok(!inTheWay(v(1, 0, s.at.z + 1), s, me, them), 'behind the lens');
});
