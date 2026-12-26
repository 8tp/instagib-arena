// The two of a trade as they are drawn: face to face, together for the handshake, back again.
import assert from 'node:assert/strict';
import test from 'node:test';
import { APART, CASE_OFF, groundFor, OVER_ALL } from '../src/game/hub/battle-stand';
import { Pair } from '../src/game/hub/pair';
import { onPicture } from '../src/game/hub/trade-view';
import { PAIR_POSES, SHAKE } from '../src/game/hub/pair-poses';
import type { AABB, Vec3 } from '../src/game/types';

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const FLOOR: AABB = { min: v(-50, -1, -50), max: v(50, 0, 50) };
const me = v(0, 0, 0);
const them = v(2.6, 0, 0);
const DT = 1 / 60;
const far = (p: Pair) => Math.hypot(p.them.x - p.me.x, p.them.z - p.me.z);
// The game's part of it: the view goes along.
function run(p: Pair, sec: number, boxes: readonly AABB[] = [FLOOR], b = them, each?: () => void, at = me): void {
  for (let t = 0; t < sec; t += DT) {
    p.step(at, b, DT, boxes);
    if (p.active) p.place({ at: v(at.x, 1.6, at.z), yaw: 0, pitch: 0, fov: 90 }, boxes, 16 / 9, DT);
    each?.();
  }
}

test('they turn to each other and stand where they are', () => {
  const p = new Pair();
  assert.equal(p.active, false);
  p.begin('bob', 1, 2);
  run(p, 2);
  assert.deepEqual([p.active, p.busy, p.mayGo, p.pose, p.me, p.them], [true, true, false, 'trade', me, them]);
  // Yaw 0 looks along -z: to the right is -90 degrees.
  assert.ok(Math.abs(p.myYaw + Math.PI / 2) < 0.01 && Math.abs(p.theirYaw - Math.PI / 2) < 0.01, `${p.myYaw} ${p.theirYaw}`);
});

test('traded: together, hands at the right distance, back, and it is over', () => {
  const p = new Pair();
  p.begin('bob', 0, 0);
  run(p, 1);
  const [a, b] = p.hands([FLOOR]);
  const spots = p.spots([FLOOR], 16 / 9)!;
  p.shake([FLOOR]);
  let shook = 0;
  let last = far(p);
  run(p, 5.2, [FLOOR], them, () => {
    if (p.pose === 'handshake' && p.busy) {
      shook += DT;
      assert.ok(Math.abs(far(p) - SHAKE.apart) < 0.02, 'hands do not meet');
      assert.ok(Math.hypot(p.me.x - a.x, p.them.x - b.x) < 0.02, 'things flew to another place');
      const on = (y: number, x = p.me.x) => onPicture(v(x, y, 0), p.view.shot!, 16 / 9)!;
      assert.ok(on(2.2).y > 0.19 && on(0).y < 0.77, `the word or the box lies over them: ${on(2.2).y.toFixed(2)} to ${on(0).y.toFixed(2)}`);
      assert.ok(Math.hypot(on(1.15).x - spots.from.x, on(1.15).y - spots.from.y) < 0.03 && Math.abs(on(1.15, p.them.x).x - spots.to.x) < 0.02, 'things fly past the hands');
    }
    assert.ok(Math.abs(far(p) - last) < 0.1, 'a jump');
    last = far(p);
  });
  assert.ok(shook >= SHAKE.sec, `only ${shook.toFixed(1)} s for a handshake of ${SHAKE.sec}`);
  run(p, 4);
  assert.deepEqual([p.active, p.busy, p.pose, p.view.active], [false, false, null, false]);
});

test('on two heights, with something between, or over a gap: nobody walks, and it still ends', () => {
  const step: AABB = { min: v(2, 0, -1), max: v(4, 0.6, 1) };
  const rail: AABB = { min: v(1.2, 0, -1), max: v(1.4, 0.9, 1) };
  const gap: AABB[] = [{ min: v(-5, -1, -5), max: v(0.6, 0, 5) }, { min: v(2, -1, -5), max: v(8, 0, 5) }];
  for (const [boxes, b] of [[[FLOOR, step], v(2.6, 0.6, 0)], [[FLOOR, rail], them], [gap, them]] as [AABB[], Vec3][]) {
    const p = new Pair();
    p.begin('bob', 0, 0);
    run(p, 0.5, boxes, b);
    p.shake(boxes);
    run(p, 4, boxes, b, () => assert.deepEqual([p.me, p.them], [me, b]));
    run(p, 5, boxes, b);
    assert.equal(p.active, false);
  }
});

test('called off: no handshake; and whoever moves after a trade need not wait', () => {
  const p = new Pair();
  p.begin('bob', 0, 0);
  run(p, 1);
  p.over();
  assert.equal(p.busy, false);
  run(p, 3, [FLOOR], them, () => assert.notEqual(p.pose, 'handshake'));
  assert.equal(p.active, false);
  p.begin('bob', 0, 0);
  run(p, 1);
  p.shake([FLOOR]);
  run(p, 0.5);
  assert.equal(p.mayGo, false);
  run(p, 1);
  assert.equal(p.mayGo, true);
  p.over();
  run(p, 3);
  assert.equal(p.active, false);
});

test('a case battle: apart, the cases between them, all of it on the screen, and back', () => {
  const p = new Pair();
  p.begin('bob', 0, 0);
  run(p, 1);
  p.fight(groundFor({ at: v(1.3, 0, 0), yaw: -Math.PI / 2 }, [FLOOR]), true);
  run(p, 2);
  assert.ok(Math.abs(far(p) - APART) < 0.02 && p.fighting && p.busy && !p.mayGo);
  const [mine, theirs] = p.cases;
  assert.ok(Math.abs(theirs.x - mine.x - 2 * CASE_OFF) < 0.02 && mine.x > p.me.x && theirs.x < p.them.x);
  const whole = (top: number, bottom: number, tall: number) => {
    const [head, feet] = [p.me, p.them].map((at) => [onPicture(v(at.x, OVER_ALL, at.z), p.view.shot!, 16 / 9)!, onPicture(at, p.view.shot!, 16 / 9)!]).map(([a, b]) => { assert.ok(a.y > top && b.y < bottom && a.x > 0.05 && a.x < 0.95, `${a.y.toFixed(2)} ${b.y.toFixed(2)}`); return b.y - a.y; });
    assert.ok(head > tall && feet > tall, `and not small: ${head.toFixed(2)}`);
  };
  whole(0.05, 0.97, 0.7);
  const lens = { ...p.view.shot!.at };
  p.call('lost', 'won', 'lost');
  assert.deepEqual([p.pose, p.theirPose], ['lost', 'won']);
  run(p, 2);
  whole(0.15, 0.98, 0.65); // under the word
  p.call('won', 'lost', 'won');
  run(p, 2);
  whole(0.05, 0.75, 0.5); // over the box
  assert.ok(Math.hypot(lens.x - p.view.shot!.at.x, lens.z - p.view.shot!.at.z) < 0.3, 'from the same place');
  p.over();
  run(p, 4);
  assert.equal(p.active, false);
  // No room: they stay, and the cases find a place all the same.
  const wall: AABB = { min: v(2.9, 0, -3), max: v(3.1, 3, 3) };
  p.begin('bob', 0, 0);
  run(p, 1, [FLOOR, wall]);
  p.fight(null, true);
  run(p, 2, [FLOOR, wall]);
  assert.deepEqual([p.me, p.them], [me, them]);
  assert.ok(p.cases[0].x > 0.5 && p.cases[1].x < 2.1);
});

// How far apart the two are on the picture, in parts of its width; and nobody in a wall.
function look(p: Pair, boxes: readonly AABB[], label: string): number {
  for (const o of [p.me, p.them]) assert.ok(!boxes.some((b) => o.x > b.min.x - 0.25 && o.x < b.max.x + 0.25 && o.z > b.min.z - 0.25 && o.z < b.max.z + 0.25 && o.y + 1.7 > b.min.y && o.y + 0.3 < b.max.y), `${label}: in a wall`);
  const [a, b] = [p.me, p.them].map((o) => onPicture(v(o.x, o.y + 1.2, o.z), p.view.shot!, 16 / 9)!);
  assert.ok(a && b && Math.min(a.x, b.x) > 0.05 && Math.max(a.x, b.x) < 0.95, `${label}: out of the picture`);
  return Math.abs(a.x - b.x);
}
const wall = (x0: number, z0: number, x1: number, z1: number): AABB => ({ min: v(x0, 0, z0), max: v(x1, 4, z1) });

test('one inside the other: they are drawn a step apart, from the side, and go back where they were', () => {
  const places: [string, AABB[]][] = [
    ['in the open', [FLOOR]],
    ['back to a wall', [FLOOR, wall(-9, 0.4, 9, 1)]],
    ['in a corner', [FLOOR, wall(-9, 0.4, 9, 1), wall(0.4, -9, 1, 9)]],
    ['in a lane', [FLOOR, wall(-9, 0.4, 9, 1), wall(-9, -2, 9, -1.4)]],
  ];
  for (const [label, boxes] of places) for (const b of [me, v(0.05, 0, 0.02), v(0, 0, -0.5), v(-0.6, 0, 0)]) for (const yaw of [0, 1.6, 3.1]) {
    const p = new Pair();
    p.begin('bob', yaw, 0);
    let last = 0;
    run(p, 1.5, boxes, b, () => {
      assert.ok(far(p) - last < (last ? 0.2 : 0.7), `${label}: a jump`);
      last = far(p);
    });
    assert.ok(far(p) > 1.2, `${label}: ${far(p).toFixed(2)} m apart`);
    assert.ok(look(p, boxes, label) > 0.1, `${label}: one before the other`);
    p.over();
    run(p, 0.7, boxes, b);
    assert.ok(Math.hypot(p.me.x, p.me.z) < 0.01 && Math.hypot(p.them.x - b.x, p.them.z - b.z) < 0.01, `${label}: not back`);
  }
});

test('beside walls: straight from the side, else from the other side, and only then turned', () => {
  const turned = (boxes: AABB[], b = them) => {
    const p = new Pair();
    p.begin('bob', 0, 0);
    run(p, 1.5, boxes, b);
    assert.ok(look(p, boxes, 'beside a wall') > 0.1);
    return p.view.side!.turn;
  };
  assert.equal(turned([FLOOR]), 0);
  assert.equal(turned([FLOOR, wall(-9, -1, 9, -0.5)]), 0, 'a wall behind the two is no trouble');
  assert.equal(turned([FLOOR, wall(-9, 0.5, 9, 1)]), Math.PI, 'a wall before them: from the other side');
  assert.equal(turned([FLOOR, wall(-9, 1, 9, 1.5), wall(-1.6, -4, -1.2, -3.6)]), Math.PI, 'a post at the edge is better than turning');
  const both = turned([FLOOR, wall(-9, 0.6, 1.4, 1), wall(-9, -1, 1.4, -0.6)]);
  assert.ok(Math.abs(Math.sin(both)) > 0.3, 'walls on both sides that end beside them: from the open end');
});

test('gone in the middle of it: the other one stays where they were', () => {
  const p = new Pair();
  p.begin('bob', 0, 0);
  run(p, 1, [FLOOR], v(0.1, 0, 0));
  const was = { ...p.them };
  for (let i = 0; i < 20; i++) p.step(me, null, DT, [FLOOR]);
  assert.deepEqual(p.them, was);
});

test('the clips begin and, if they go round, end the same', () => {
  for (const [name, c] of Object.entries(PAIR_POSES)) {
    const ts = c.keys.map((k) => k.t);
    assert.deepEqual(ts, [...ts].sort((a, b) => a - b), name);
    assert.ok(ts[0] === 0 && ts.at(-1)! <= c.duration, name);
  }
  assert.ok(PAIR_POSES.handshake.duration <= SHAKE.sec + 0.01);
});
