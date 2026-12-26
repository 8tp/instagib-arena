// Floors that carry you (the Plaza's slides and car wash), in the player's own movement.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAPS, type ArenaMap } from '../src/game/arena-map-data';
import { carryUnder } from '../src/game/carry';
import { MAX_HORIZONTAL_SPEED, TICK_DT, WALK_SPEED } from '../src/game/constants';
import { B, carries, type MapBox } from '../src/game/maps/kit';
import { Player } from '../src/game/player';
import type { InputState } from '../src/game/types';

const NONE: InputState = { forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false, boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0 };
const map = (...boxes: MapBox[]) => ({ boxes }) as unknown as ArenaMap;
const at = (x: number, y: number, z: number, yaw = 0) => {
  const p = new Player({ x, y: y + 1e-4, z });
  p.yaw = yaw;
  p.holdToHop = false;
  p.step(NONE, TICK_DT, map(B(-900, y - 1, -900, 900, y, 900))); // feet on the ground
  return p;
};
const go = (p: Player, m: ArenaMap, sec: number, keys: Partial<InputState> = {}, each?: () => void) => {
  for (let t = 0; t < sec - 1e-9; t += TICK_DT) {
    p.step({ ...NONE, ...keys }, TICK_DT, m);
    each?.();
  }
};
const EAST = -Math.PI / 2; // looks to +x
const near = (a: number, b: number, slack: number, what: string) => assert.ok(Math.abs(a - b) <= slack, `${what}: ${a.toFixed(3)}, meant ${b}`);

// 12 m/s to +x, 100 m long, then a floor that stands still, then nothing.
const BELT = map(carries(B(0, -1, -3, 100, 0, 3), 12, 0), B(100, -1, -3, 160, 0, 3), B(-900, -60, -900, 900, -50, 900));

describe('a floor that carries you', () => {
  it('is on no map but the Plaza', () => {
    for (const { id, map: m } of MAPS) if (!m.hub) assert.ok(m.boxes.every((b) => !b.carry), id);
    assert.ok(MAPS.every(({ map: m }) => m.boxes.every((b) => !b.carry || Math.hypot(b.carry.x, b.carry.z) <= MAX_HORIZONTAL_SPEED)));
  });
  it('takes you along when you stand still, exactly at its speed', () => {
    const p = at(2, 0, 0);
    go(p, BELT, 0.5);
    near(p.vel.x, 12, 0.3, 'after half a second');
    go(p, BELT, 1.5);
    near(p.vel.x, 12, 1e-9, 'after two');
    assert.equal(p.vel.z, 0);
    assert.deepEqual(p.floor, { x: 12, z: 0 });
  });
  it('you walk on it as on any floor: with it, against it, across', () => {
    const run = (yaw: number) => {
      const p = at(30, 0, 0, yaw);
      go(p, BELT, 1.2, { forward: true });
      return p.vel;
    };
    near(run(EAST).x, 12 + WALK_SPEED, 0.05, 'with it');
    near(run(-EAST).x, 12 - WALK_SPEED, 0.05, 'against it');
    const p = at(30, 0, 2, 0);
    go(p, BELT, 0.35, { forward: true });
    near(p.vel.z, -WALK_SPEED, 0.2, 'across');
  });
  it('a jump takes its speed along, and so does the end of it', () => {
    const p = at(2, 0, 0);
    go(p, BELT, 1);
    const had = p.vel.x;
    p.step({ ...NONE, jumpPressed: true }, TICK_DT, BELT);
    go(p, BELT, 0.3);
    assert.ok(!p.onGround);
    near(p.vel.x, had, 1e-9, 'in the air');

    const short = map(carries(B(0, -1, -3, 20, 0, 3), 12, 0), B(-900, -60, -900, 900, -50, 900));
    const q = at(2, 0, 0);
    go(q, short, 3);
    assert.ok(q.pos.x > 25 && !q.onGround);
    near(q.vel.x, 12, 1e-9, 'thrown off its end');
  });
  it('on the floor after it you slow down as always', () => {
    const plain = at(105, 0, 0);
    plain.vel.x = 12;
    const p = at(99.8, 0, 0);
    p.vel.x = 12;
    while (p.floor || p.pos.x < 100) p.step(NONE, TICK_DT, BELT);
    near(p.vel.x, 12, 1e-9, 'the moment it is left');
    go(p, BELT, 0.3);
    go(plain, BELT, 0.3);
    near(p.vel.x, plain.vel.x, 1e-9, 'a moment later');
  });
  it('half on it: what your middle stands on counts', () => {
    assert.equal(carryUnder(BELT.boxes, { x: 100.1, y: 0, z: 0 }), null);
    assert.deepEqual(carryUnder(BELT.boxes, { x: 99.9, y: 0, z: 0 }), { x: 12, z: 0 });
    assert.equal(carryUnder(BELT.boxes, { x: 50, y: 0.5, z: 0 }), null, 'in the air above it');
  });

  // 30 m down over 60 m, in boxes of half a metre, then a pool's edge 3 m lower.
  const slide: MapBox[] = [];
  for (let i = 0; i < 120; i++) slide.push(carries(B(i * 0.5, 0, -1, i * 0.5 + 0.5, 30 - i * 0.25, 1), 16, 0));
  const SLIDE = map(...slide, B(-10, 0, -1, 0, 30, 1), B(60, -4, -20, 200, -3, 20));
  it('a slide holds you all the way down', () => {
    const p = at(0.3, 30, 0);
    p.vel.x = 4;
    let low = p.pos.y;
    let jump = 0;
    while (p.pos.x < 59) {
      p.step(NONE, TICK_DT, SLIDE);
      assert.ok(p.onGround, `in the air at ${p.pos.x.toFixed(1)}`);
      assert.ok(p.pos.y <= low, 'up again');
      jump = Math.max(jump, low - p.pos.y);
      low = p.pos.y;
      assert.equal(p.events.landed, false);
    }
    near(p.vel.x, 16, 1e-6, 'at the bottom');
    assert.ok(jump < 0.26, `${jump.toFixed(2)} m at once`);
    go(p, SLIDE, 0.3);
    assert.ok(!p.onGround && p.vel.x > 15.99, 'thrown off its end');
  });
  it('a jump or a boost leaves the slide', () => {
    for (const keys of [{ jumpPressed: true }, { boostPressed: true }]) {
      const p = at(10.2, 25.25, 0);
      go(p, SLIDE, 0.6);
      p.pitch = -1.5;
      p.step({ ...NONE, ...keys }, TICK_DT, SLIDE);
      const from = p.pos.y;
      go(p, SLIDE, 0.15);
      assert.ok(!p.onGround && p.pos.y > from);
    }
  });
  it('the same keys end at the same place, to the last bit', () => {
    const run = () => {
      const p = at(0.3, 30, 0, EAST);
      let i = 0;
      go(p, map(...SLIDE.boxes.map((b) => ({ ...b }))), 6, { forward: true }, () => {
        p.yaw = EAST + Math.sin(i++ / 9) * 0.4;
        if (i % 50 === 0) p.step({ ...NONE, jumpPressed: true }, TICK_DT, SLIDE);
      });
      return p;
    };
    const [a, b] = [run(), run()];
    assert.deepEqual([a.pos, a.vel], [b.pos, b.vel]);
  });
});
