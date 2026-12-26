// The residents of the Drive-in at a case battle: they come, stand where they are in nobody's
// way, are glad, clap and go back to exactly what they did. On the real map, many battles.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mapById } from '../src/game/arena-map-data';
import { BEAT, burstAt } from '../src/game/hub/battle-beats';
import { showsNow } from '../src/game/hub/battle-talk';
import { covers, Crowd, Ground, type Show } from '../src/game/hub/crowd';
import { Day, WATCHING } from '../src/game/hub/habits';
import type { Resident } from '../src/game/hub/plan';
import { HUB_MAP } from '../src/game/hub/protocol';
import type { Tier } from '../src/game/items/types';
import { clearLine } from '../src/game/replay-camera';
import type { Vec3 } from '../src/game/types';

const map = mapById(HUB_MAP);
const residents = map.hub!.residents;
const DT = 1 / 30;
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const far = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const round = (a: number) => Math.abs(a - Math.round(a / (Math.PI * 2)) * Math.PI * 2);
const inWall = (p: Vec3) => map.boxes.some((b) => p.x > b.min.x - 0.1 && p.x < b.max.x + 0.1 && p.z > b.min.z - 0.1 && p.z < b.max.z + 0.1 && p.y + 1.7 > b.min.y && p.y + 0.35 < b.max.y);

// Floor for two and nothing between them.
function hasRoom(mid: Vec3, x: number, z: number, boxes: typeof map.boxes): boolean {
  const at = (k: number, h = 0): Vec3 => ({ x: mid.x + x * k, y: mid.y + h, z: mid.z + z * k });
  return [0.5, 1.4].every((h) => clearLine(boxes, at(-2.25, h), at(2.25, h))) && [-1.8, -0.9, 0.9, 1.8].map((k) => at(k)).every((p) => boxes.some((o) => p.x > o.min.x && p.x < o.max.x && p.z > o.min.z && p.z < o.max.z && Math.abs(o.max.y - p.y) <= 0.12));
}
type Watch = { crowd: Crowd; at: Vec3; eye: Vec3; sec: number; clock: number; people: Vec3[]; tiers: Tier[]; rounds: number; gone: boolean };
function battle(near: Vec3, sec: number, rounds = 3): Watch | null {
  for (let i = 0; i < 40; i++) {
    const at = { x: near.x + (rnd() - 0.5) * 16, y: 0, z: near.z + (rnd() - 0.5) * 16 }, yaw = rnd() * 6.283;
    const [x, z] = [-Math.sin(yaw), -Math.cos(yaw)];
    if (!hasRoom(at, x, z, map.boxes)) continue;
    const eye = { x: at.x + z * 4.4, y: 1.7, z: at.z - x * 4.4 }; // from the side
    return { crowd: new Crowd(residents), at, eye, sec, clock: 0, people: [-1.8, 1.8].map((k) => ({ x: at.x + x * k, y: 0, z: at.z + z * k })), tiers: Array<Tier>(rounds).fill('common'), rounds, gone: false };
  }
  return null;
}
function step(w: Watch): void {
  w.sec += DT;
  w.clock += DT * 1000;
  w.gone ||= w.clock > burstAt(0, w.rounds - 1) + 4_000;
  const show: Show = { id: 1, at: w.at, startAt: 0, rounds: w.rounds, clock: w.clock, tiers: w.tiers.slice(0, Math.max(0, Math.floor((w.clock - 3_000) / 5_000) + 1)) };
  w.crowd.step(DT, w.sec, w.gone ? [] : [show], w.eye, w.people, map.boxes);
}
// Those who are not where their day has them.
const away = (w: Watch) => residents.flatMap((r, i) => (w.crowd.sees(i, { x: 999, y: 0, z: 0 }) ? [i] : []));
const dayOf = (r: Resident) => new Day(r);

describe('the residents at a case battle', () => {
  it('ninety of them: never through a wall, never too fast, out of the picture\'s way, and back to the same moment', () => {
    let came = 0;
    for (let n = 0; n < 90; n++) {
      const sec = rnd() * 5_000;
      const free = residents.filter((r) => ['sweep', 'stroll', 'tea', 'wall', 'sit'].includes(r.habit));
      const w = battle(dayOf(free[n % free.length]).at(sec).pos, sec, [1, 3, 5][n % 3]);
      if (!w) continue;
      let was = residents.map((_, i) => w.crowd.at(i, w.sec));
      was = was.map((p) => ({ ...p }));
      const standing = new Map<number, number>();
      for (let t = 0; t < 75; t += DT) {
        step(w);
        const there = new Set(away(w));
        assert.ok(there.size <= 4 + 3, `${there.size} at once`);
        for (const [i, r] of residents.entries()) {
          const now = w.crowd.at(i, w.sec);
          const moved = far(now.pos, was[i].pos);
          assert.ok(moved < 3.6 * DT + 0.02, `${r.name} jumps ${moved.toFixed(2)} m, battle ${n}`);
          assert.ok(round(now.yaw - was[i].yaw) < 5.2 * DT + 0.02, `${r.name} spins`);
          if (moved > 0.01 && far(now.pos, dayOf(r).at(0).pos) > 1.2) assert.ok(!inWall(now.pos), `${r.name} is in a wall at ${now.pos.x.toFixed(1)}, ${now.pos.z.toFixed(1)}, battle ${n}`);
          if (there.has(i) && now.motion === WATCHING[r.habit]().stand && moved < 0.001) {
            standing.set(i, (standing.get(i) ?? 0) + DT);
            const d = far(now.pos, w.at);
            if (standing.get(i)! > 1 && d < 6) assert.ok(d > 2.9 && !covers(w.eye, w.at, now.pos), `${r.name} is in the way, battle ${n}`);
          } else standing.delete(i);
          was[i] = { ...now };
        }
        if (there.size && !w.gone && w.clock > burstAt(0, w.rounds - 1)) came = Math.max(came, there.size);
      }
      // All of them are back, a little late at most, and that goes away.
      for (let t = 0; t < 660; t += 0.5) w.crowd.step(0.5, (w.sec += 0.5), [], w.eye, [], map.boxes);
      for (const [i, r] of residents.entries()) assert.deepEqual(w.crowd.at(i, w.sec), dayOf(r).at(w.sec), `${r.name} is still behind, battle ${n}`);
    }
    assert.ok(came >= 2, 'never more than one came');
  });

  // By the snack bar, where some of them are.
  const standing = (w: Watch) => away(w).filter((i) => far(w.crowd.at(i, w.sec).pos, w.at) < 5.2);
  const beside = () => {
    for (let n = 0; n < 400; n++) {
      const w = battle({ x: 2, y: 0, z: 9 }, rnd() * 5_000, 3)!;
      while (w.clock < 7_500) step(w);
      if (standing(w).length >= 2) return w;
    }
    throw new Error('nobody comes');
  };
  it('glad about gold and red, not about less; they clap at the end', () => {
    const w = beside();
    w.tiers = ['common', 'epic', 'relic'];
    const seen = { early: new Set<string>(), late: new Set<string>() };
    while (w.clock < burstAt(0, 2) + BEAT.call + 1_200) {
      step(w);
      for (const i of away(w)) {
        const { motion } = w.crowd.at(i, w.sec), can = WATCHING[residents[i].habit]();
        for (const what of ['glad', 'clap'] as const) if (motion === can[what]) seen[w.clock < burstAt(0, 2) ? 'early' : 'late'].add(what);
      }
    }
    assert.deepEqual([[...seen.early], [...seen.late].sort()], [[], ['clap', 'glad']]);
  });
  it('whoever stands before the lens, or where a person comes to, goes somewhere else', () => {
    const w = beside();
    while (w.clock < 9_500) step(w);
    const [i] = standing(w);
    const spot = { ...w.crowd.at(i, w.sec).pos };
    const d = far(spot, w.at);
    w.eye = { x: w.at.x + ((spot.x - w.at.x) / d) * 9, y: 1.7, z: w.at.z + ((spot.z - w.at.z) / d) * 9 }; // now from behind them
    assert.ok(covers(w.eye, w.at, spot));
    for (let t = 0; t < 6; t += DT) step(w);
    for (const o of away(w)) assert.ok(!covers(w.eye, w.at, w.crowd.at(o, w.sec).pos), 'still before the lens');
    const next = { ...w.crowd.at(i, w.sec).pos };
    w.people.push(next);
    for (let t = 0; t < 1.5; t += DT) step(w);
    assert.ok(far(w.crowd.at(i, w.sec).pos, next) > 0.8, 'does not make room');
  });
  it('a battle that ends early, or no battle at all: back at once, and nothing to do', () => {
    const w = beside();
    w.gone = true;
    for (let t = 0; t < 30; t += DT) step(w);
    assert.equal(away(w).length, 0);
    const quiet = new Crowd(residents);
    quiet.step(DT, 500, [], w.eye, [], map.boxes);
    for (const [i, r] of residents.entries()) assert.deepEqual(quiet.at(i, 500), dayOf(r).at(500));
  });
  it('a way round a wall, and none where there is none', () => {
    const floor = { min: { x: -9, y: -1, z: -9 }, max: { x: 9, y: 0, z: 9 } };
    const wall = { min: { x: -6, y: 0, z: 4.8 }, max: { x: 9, y: 3, z: 5.2 } };
    const mid = { x: 0, y: 0, z: 0 };
    const g = new Ground(mid, [floor, wall] as typeof map.boxes);
    const way = g.way({ x: 3, y: 0, z: 7 }, { x: 3, y: 0, z: 3.6 })!;
    assert.ok(way.length > 1 && way.some((p) => p.x < -6), JSON.stringify(way));
    assert.ok(way.every((p, i) => i === 0 || g.line(way[i - 1], p)));
    assert.equal(new Ground(mid, [floor, { ...wall, min: { ...wall.min, x: -9 } }] as typeof map.boxes).way({ x: 3, y: 0, z: 7 }, { x: 3, y: 0, z: 3.6 }), null);
    assert.equal(g.free({ x: 1, y: 0, z: 1 }), false, 'the middle is for the two');
  });
  it('your own battle runs by your own clock, with all it is told', () => {
    const drop = (tier: Tier) => ({ tier }) as never;
    const seen = { id: 4, at: { x: 1, y: 0, z: 2 }, startAt: 100, rounds: 3, drops: [{ a: drop('common'), b: drop('relic') }] };
    const now = { seen: new Map([[4, seen], [5, { ...seen, id: 5 }]]), fight: { battle: 4, startAt: 90, rounds: [{ you: drop('rare'), they: drop('common') }, { you: drop('epic'), they: drop('legendary') }] } };
    const [mine, theirs] = showsNow(1_000, { now, time: () => 6_000 } as never);
    assert.deepEqual([mine.startAt, mine.clock, mine.tiers], [90, 6_000, ['rare', 'legendary']]);
    assert.deepEqual([theirs.startAt, theirs.clock, theirs.tiers], [100, 1_000, ['relic']]);
  });
});
