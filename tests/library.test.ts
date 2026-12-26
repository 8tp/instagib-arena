// Overdue: the same map for both players, a leap that only speed carries,
// two starting places that see nothing of each other, and floors that carry
// steps as far for the bots as for the players' speakers.
import assert from 'node:assert/strict';
import test from 'node:test';
import { mapById, MAPS } from '../src/game/arena-map-data';
import { TICK_DT } from '../src/game/constants';
import { duelStart } from '../src/game/duel-starts';
import { stepReach, tagUnder } from '../src/game/floors';
import { Player } from '../src/game/player';
import { canSee } from '../src/game/spawns';
import type { InputState } from '../src/game/types';

const map = mapById('library');
const LOFT = 7.6;
const KEYS: InputState = { forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false, boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0 };

test('turned half round, it is the same map', () => {
  const key = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => [x0, y0, z0, x1, y1, z1].map((v) => (Math.round(v * 1000) || 0) / 1000).join();
  const all = new Set(map.boxes.map((b) => key(b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z)));
  for (const b of map.boxes) assert.ok(all.has(key(-b.max.x, b.min.y, -b.max.z, -b.min.x, b.max.y, -b.min.z)), `no twin for ${JSON.stringify(b)}`);
  for (const s of map.spawns) assert.ok(map.spawns.some((t) => Math.abs(t.x + s.x) < 1e-9 && Math.abs(t.z + s.z) < 1e-9 && t.y === s.y));
});

// Off the pulpit at `speed`, one jump at the edge, one once falling at `fall` m/s; brakes inside the window.
function leap(speed: number, fall: number, dash = false): boolean {
  const from = { x: 7.4, z: -8.2 };
  const len = Math.hypot(-0.5 - from.x, 10.6 - from.z);
  const dx = (-0.5 - from.x) / len;
  const dz = (10.6 - from.z) / len;
  const back = dash ? 3 : 0.4;
  const p = new Player({ x: from.x - dx * back, y: LOFT + 0.001, z: from.z - dz * back });
  p.vel = { x: dx * speed, y: 0, z: dz * speed };
  p.yaw = Math.atan2(-dx, -dz);
  p.onGround = true;
  let up = false;
  let again = false;
  for (let t = 0; t < 3; t += TICK_DT) {
    const go = !up && (t > 0 || !dash) && (p.pos.x - from.x) * dx + (p.pos.z - from.z) * dz > -0.41;
    const second = up && !again && p.vel.y < -fall;
    const inside = p.pos.z > 10.2;
    p.step({ ...KEYS, forward: !inside, back: inside && p.vel.z > 1, dash: dash && t === 0, dashPressed: dash && t === 0, jumpPressed: go || second }, TICK_DT, map);
    up ||= go;
    again ||= second;
    if (up && p.onGround && t > 0.1) return p.pos.z > 10 && Math.abs(p.pos.y - LOFT) < 0.05;
  }
  return false;
}
const FALLS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

test('past the clock: a run and both jumps fall short, speed carries', () => {
  for (const v of [10, 11, 12]) assert.deepEqual(FALLS.filter((f) => leap(v, f)), [], `${v} m/s must not do`);
  assert.ok(FALLS.filter((f) => leap(16, f)).length >= 5, 'a strafed run must carry, whenever the second jump comes');
  assert.ok(FALLS.filter((f) => leap(10, f, true)).length >= 5, 'so must a jump out of a dash');
});

test('duels begin out of sight, as far from everything as the other', () => {
  for (const m of MAPS) {
    if (!m.map.duel) continue;
    const [a, b] = m.map.duel;
    assert.ok(!canSee(m.map, a, b) && !canSee(m.map, b, a), `${m.id}: the starts see each other`);
    for (const s of [a, b]) {
      const solid = m.map.boxes.filter((q) => s.x > q.min.x - 0.6 && s.x < q.max.x + 0.6 && s.z > q.min.z - 0.6 && s.z < q.max.z + 0.6);
      assert.ok(solid.some((q) => Math.abs(q.max.y - s.y) < 0.06), `${m.id}: no floor under a start`);
      assert.ok(!solid.some((q) => q.max.y > s.y + 0.1 && q.min.y < s.y + 1.9), `${m.id}: no room at a start`);
    }
    assert.equal(duelStart(m.map, [], 0.2), a);
    assert.equal(duelStart(m.map, [], 0.8), b);
    assert.equal(duelStart(m.map, [{ x: a.x, z: a.z }], 0.2), b);
    assert.equal(duelStart(m.map, [{ x: b.x, z: b.z }], 0.8), a);
    assert.equal(duelStart(m.map, [a, b], 0.5), null, 'a third body: an ordinary spawn');
  }
  assert.ok(map.duel);
  const [a, b] = map.duel;
  assert.ok(Math.abs(a.x + b.x) < 1e-9 && Math.abs(a.z + b.z) < 1e-9 && a.y === b.y);
  assert.equal(duelStart(mapById('causeway'), [], 0.2), null);
});

test('the old stairs are heard further than stone, stone further than carpet', () => {
  const at = (tag: string) => {
    const b = map.boxes.find((q) => q.tag === tag)!;
    const p = { x: (b.min.x + b.max.x) / 2, y: b.max.y, z: (b.min.z + b.max.z) / 2 };
    assert.equal(tagUnder(map, p), tag);
    return stepReach(map, p, 10, 0);
  };
  const stone = stepReach(map, { x: 0, y: 0, z: 5 }, 10, 0);
  assert.ok(at('flight') > stone && stone > at('balcony') && at('balcony') > at('rug'));
  assert.equal(stepReach(map, { x: 0, y: 0, z: 5 }, 10, 60), 0); // out of anybody's hearing
});

test('on every other map a step carries as far as it always did', () => {
  for (const m of MAPS) {
    if (m.id === 'library') continue;
    assert.equal(m.map.floors, undefined, m.id);
    for (const s of m.map.spawns) for (const [reach, dist] of [[6, 5], [10, 10], [14, 30]]) assert.equal(stepReach(m.map, s, reach, dist), reach, m.id);
  }
});
