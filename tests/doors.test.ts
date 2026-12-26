// The noclip doors: same speed, same way relative to the frame, nothing else
// gets through, and everybody (player, bots, server, other screens, replays)
// does the same sum.
//   node --import tsx --test tests/doors.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BACKROOMS } from '../src/game/arena-map-data';
import { BotBrain } from '../src/game/bot-brain';
import { findPath, LINK_DOOR, linkKind, navFor, nearestNode } from '../src/game/bot-nav';
import { rayAabb } from '../src/game/collision';
import { MAX_HORIZONTAL_SPEED, TICK_DT } from '../src/game/constants';
import { between, carried, DOOR, doorAt, doorWays, outOf, outward, transit, turned, type DoorWay } from '../src/game/doors/doors';
import { Player } from '../src/game/player';
import { shotFacts, type TrackPoint } from '../src/game/replay-pick';
import type { InputState, Vec3 } from '../src/game/types';
import { swimIn } from '../src/game/water/medium';
import { mediumAt } from '../src/game/water/pool';
import { moved, validPlayerMove } from '../server/game-validation';

const KEYS: InputState = { forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false, boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0 };
const WAYS = doorWays(BACKROOMS);
const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) <= e;
const name = (w: DoorWay) => `${w.from.id} → ${w.to.id}`;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Someone `out` metres in front of a door and `side` along it, coming in at
// `angle` off straight.
function walkIn(w: DoorWay, speed: number, angle: number, out = 1.2, side = 0, up = 0.001) {
  const n = outward(w.from);
  const p = new Player({ x: w.from.x + n.x * out + n.z * side, y: w.from.y + up, z: w.from.z + n.z * out - n.x * side });
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const d = { x: -n.x * c + -n.z * s, z: -n.z * c + n.x * s };
  p.vel = { x: d.x * speed, y: 0, z: d.z * speed };
  p.yaw = Math.atan2(-d.x, -d.z);
  return { p, d };
}

test('there are three pairs, each joining two places far apart', () => {
  assert.equal(WAYS.length, 6);
  for (const w of WAYS) assert.ok(Math.hypot(w.to.x - w.from.x, w.to.y - w.from.y, w.to.z - w.from.z) > 18, name(w));
});

test('there and back is the same spot', () => {
  for (let i = 0; i < WAYS.length; i++) {
    const p = { x: WAYS[i].from.x + 0.3, y: WAYS[i].from.y + 1, z: WAYS[i].from.z - 0.7 };
    const q = carried(WAYS[i ^ 1], carried(WAYS[i], p));
    assert.ok(near(p.x, q.x) && near(p.y, q.y) && near(p.z, q.z), name(WAYS[i]));
    assert.ok(near(Math.abs(Math.sin((WAYS[i].turn + WAYS[i ^ 1].turn) / 2)), 0));
  }
});

test('a player keeps speed and direction, at any speed', () => {
  for (const w of WAYS) {
    for (const speed of [5, 10, 16, 22, 35, MAX_HORIZONTAL_SPEED - 1]) {
      for (const angle of [-0.7, 0, 0.5]) {
        const { p } = walkIn(w, speed, angle, 0.6, Math.tan(angle) * 0.6, 0.6); // in the air: nothing slows it
        let through: DoorWay | null = null;
        for (let i = 0; i < 60 && !through; i++) {
          const was = { ...p.vel };
          const yaw = p.yaw;
          p.step(KEYS, TICK_DT, BACKROOMS);
          through = p.events.door;
          if (!through) continue;
          const want = turned(w, was);
          assert.equal(through, w, name(w));
          assert.ok(near(p.vel.x, want.x) && near(p.vel.z, want.z), `${name(w)} at ${speed} m/s: speed changed`);
          assert.ok(near(Math.hypot(p.vel.x, p.vel.z), speed, 1e-6));
          assert.ok(near(p.yaw - yaw, w.turn), 'the view turns with the body');
          const n = outward(w.to);
          assert.ok(p.vel.x * n.x + p.vel.z * n.z > 0, 'on the way out');
          assert.ok(outOf(w.to, p.pos) > -DOOR.sill && outOf(w.to, p.pos) < 1, 'just out of the other door');
        }
        assert.ok(through, `${name(w)}: ${speed} m/s at ${angle} did not go through`);
      }
    }
  }
});

test('nobody reaches the back of the recess, and nobody is put inside a wall', () => {
  const rand = rng(7);
  for (let i = 0; i < 3000; i++) {
    const w = WAYS[i % WAYS.length];
    const { p } = walkIn(w, 4 + rand() * 45, (rand() - 0.5) * 2, 0.6 + rand() * 2, (rand() - 0.5) * 3, rand() * 1.4);
    for (let t = 0; t < 24; t++) {
      p.step({ ...KEYS, forward: rand() < 0.5, dashPressed: rand() < 0.1, jumpPressed: rand() < 0.1 }, TICK_DT, BACKROOMS);
      assert.equal(doorAt(BACKROOMS, p.pos), null, 'left standing in the black');
      const { x, y, z } = p.pos;
      const stuck = BACKROOMS.boxes.some((b) => x + 0.39 > b.min.x && x - 0.39 < b.max.x && z + 0.39 > b.min.z && z - 0.39 < b.max.z && y + 1.79 > b.min.y && y + 0.01 < b.max.y);
      assert.ok(!stuck, `${name(w)}: inside a wall at ${x}, ${y}, ${z}`);
    }
  }
});

test('a rail stops in the doorway', () => {
  const rand = rng(3);
  for (const w of WAYS) {
    const n = outward(w.from);
    for (let i = 0; i < 200; i++) {
      const eye = { x: w.from.x + n.x * 6 + n.z * (rand() - 0.5) * 4, y: w.from.y + 1.6, z: w.from.z + n.z * 6 - n.x * (rand() - 0.5) * 4 };
      const at = { x: w.from.x + n.z * (rand() - 0.5) * 2.2, y: w.from.y + 0.2 + rand() * 2.8, z: w.from.z - n.x * (rand() - 0.5) * 2.2 };
      const len = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z);
      const dir = { x: (at.x - eye.x) / len, y: (at.y - eye.y) / len, z: (at.z - eye.z) / len };
      const hit = Math.min(...BACKROOMS.boxes.map((b) => rayAabb(eye, dir, b) ?? Infinity));
      const end = { x: eye.x + dir.x * hit, z: eye.z + dir.z * hit };
      assert.ok(outOf(w.from, end) > -DOOR.depth - 1e-6, `${name(w)}: a rail went ${-outOf(w.from, end)} m in`);
    }
  }
});

test("random play around the doors passes the server's checks, dropped updates and all", () => {
  let went = 0;
  for (let run = 0; run < 40; run++) {
    const rand = rng(run + 1);
    const { p } = walkIn(WAYS[run % WAYS.length], 8, 0, 3);
    let sent: Vec3 = { ...p.pos };
    let quiet = 0;
    for (let i = 0; i < 64 * 12; i++) {
      // Back and forth between the two ends, dodging, dashing, hopping.
      if (i % 16 === 0) {
        const home = [...WAYS].sort((a, b) => Math.hypot(a.from.x - p.pos.x, a.from.z - p.pos.z) + Math.abs(a.from.y - p.pos.y) * 4 - Math.hypot(b.from.x - p.pos.x, b.from.z - p.pos.z) - Math.abs(b.from.y - p.pos.y) * 4)[0].from;
        const away = rand() < 0.15;
        p.yaw = Math.atan2(p.pos.x - home.x, p.pos.z - home.z) + (away ? Math.PI : 0) + (rand() - 0.5) * 0.8;
      }
      p.medium = swimIn(mediumAt(BACKROOMS, i * TICK_DT * 1000));
      p.step({ ...KEYS, forward: true, left: rand() < 0.2, right: rand() < 0.2, jumpPressed: rand() < 0.05, dashPressed: rand() < 0.03 }, TICK_DT, BACKROOMS);
      if (p.events.door) went++;
      quiet++;
      if (rand() < 0.3 && quiet < 5) continue; // this one got lost
      assert.ok(validPlayerMove('backrooms', sent, p.pos), `rejected after ${quiet} ticks: ${JSON.stringify(sent)} → ${JSON.stringify(p.pos)}`);
      const { by } = moved('backrooms', sent, p.pos);
      assert.ok(Math.hypot(by.x, by.z) / (quiet * TICK_DT) < MAX_HORIZONTAL_SPEED * 1.1, 'read as a teleport');
      sent = { ...p.pos };
      quiet = 0;
    }
  }
  assert.ok(went > 150, `only ${went} trips`);
});

test('the server turns down a jump that did not go through the opening', () => {
  for (const w of WAYS) {
    const n = outward(w.from);
    const m = outward(w.to);
    const before = (out: number, side = 0) => ({ x: w.from.x + n.x * out + n.z * side, y: w.from.y + 0.01, z: w.from.z + n.z * out - n.x * side });
    const after = (out: number, side = 0) => ({ x: w.to.x + m.x * out + m.z * side, y: w.to.y + 0.01, z: w.to.z + m.z * out - m.x * side });
    assert.ok(validPlayerMove('backrooms', before(0.3), after(0.3)), `${name(w)}: the honest step`);
    const speed = (a: Vec3, b: Vec3) => { const { by } = moved('backrooms', a, b); return Math.hypot(by.x, by.z) / TICK_DT; };
    assert.ok(speed(before(0.3), after(0.3)) < 60);
    // Reaching the far side from across the room, or landing far out of it.
    assert.ok(speed(before(4), after(0.3)) > 80 || !validPlayerMove('backrooms', before(4), after(0.3)));
    assert.ok(speed(before(0.3), after(4)) > 80 || !validPlayerMove('backrooms', before(0.3), after(4)));
    // Past the frame instead of through it.
    assert.equal(transit(BACKROOMS, before(0.3, 2.2), after(0.3, -2.2)), null, `${name(w)}: past the frame`);
    // Somewhere else altogether.
    for (const s of BACKROOMS.spawns) if (Math.hypot(s.x - w.to.x, s.z - w.to.z) > 5) assert.ok(speed(before(0.3), s) > 80);
  }
});

// (Other screens, the server's rewind and the replays all call `between`.)
test('between two updates a body is at one door or at the other, never in between', () => {
  for (const w of WAYS) {
    for (const [out, speed, angle] of [[0.4, 10, 0.4], [0.8, 30, -0.3], [0.2, 5, 0]]) {
      const { p } = walkIn(w, speed, angle, out, 0, 0.5);
      const a = { ...p.pos, yaw: p.yaw };
      for (let i = 0; i < 40 && !p.events.door; i++) p.step(KEYS, TICK_DT, BACKROOMS);
      const b = { ...p.pos, yaw: p.yaw };
      let before = 0;
      let last = a;
      for (let k = 0; k <= 100; k++) {
        const q = between(BACKROOMS, a, b, k / 100)!;
        assert.ok(q, name(w));
        const near0 = Math.hypot(q.x - w.from.x, q.y - w.from.y, q.z - w.from.z) < 3;
        const near1 = Math.hypot(q.x - w.to.x, q.y - w.to.y, q.z - w.to.z) < 3;
        assert.ok(near0 !== near1, `${name(w)}: drawn at ${JSON.stringify(q)}`);
        if (near0) assert.equal(before, k, 'it goes over once, and does not come back');
        if (near0) before = k + 1;
        if (k && near0 === (Math.hypot(last.x - w.from.x, last.z - w.from.z) < 3 && Math.abs(last.y - w.from.y) < 3)) assert.ok(Math.hypot(q.x - last.x, q.z - last.z) < 0.1);
        last = q;
      }
      const end = between(BACKROOMS, a, b, 1)!;
      assert.ok(near(end.x, b.x, 1e-6) && near(end.z, b.z, 1e-6) && near(Math.sin(end.yaw - b.yaw), 0, 1e-6));
    }
  }
  // A respawn is not a door.
  assert.equal(between(BACKROOMS, { ...BACKROOMS.spawns[0] }, { ...BACKROOMS.spawns[8] }, 0.5), null);
});

test('bots plan through the doors, and the short cut really is the shortest', () => {
  const g = navFor(BACKROOMS);
  const cost = (path: number[]) => path.slice(1).reduce((s, id, i) => s + g.nodes[path[i]].links.find((l) => l.to === id)!.cost, 0);
  // Plain Dijkstra, to check the search never misses a cheaper way.
  const cheapest = (from: number) => {
    const best = new Float64Array(g.nodes.length).fill(Infinity);
    const todo = new Set([from]);
    best[from] = 0;
    while (todo.size) {
      let cur = -1;
      for (const i of todo) if (cur < 0 || best[i] < best[cur]) cur = i;
      todo.delete(cur);
      for (const l of g.nodes[cur].links) if (best[cur] + l.cost < best[l.to] - 1e-9) { best[l.to] = best[cur] + l.cost; todo.add(l.to); }
    }
    return best;
  };
  const rand = rng(11);
  let doors = 0;
  for (let k = 0; k < 12; k++) {
    const from = g.core[Math.floor(rand() * g.core.length)];
    const best = cheapest(from);
    for (let j = 0; j < 20; j++) {
      const to = g.core[Math.floor(rand() * g.core.length)];
      const path = findPath(g, from, to)!;
      assert.ok(path);
      assert.ok(near(cost(path), best[to], 1e-6), `${cost(path)} against ${best[to]}`);
      if (path.some((id, i) => i > 0 && linkKind(g, path[i - 1], id) === LINK_DOOR)) doors++;
    }
  }
  assert.ok(doors > 20, `${doors} of 240 routes use a door`);
});

test('bots walk through every door, both ways, and are never stuck in one', () => {
  const used = new Map<string, number>();
  const real = Math.random;
  Math.random = rng(5);
  try {
    for (let i = 0; i < 12; i++) {
      const at = BACKROOMS.spawns[i % BACKROOMS.spawns.length];
      const b = new BotBrain(`b${i}`, at, (['easy', 'medium', 'hard'] as const)[i % 3]);
      b.respawn(at, BACKROOMS);
      for (let t = 0; t < 64 * 240; t++) {
        const was = { ...b.pos };
        b.medium = mediumAt(BACKROOMS, t * TICK_DT * 1000);
        b.step(TICK_DT, BACKROOMS, []);
        assert.equal(doorAt(BACKROOMS, b.pos), null);
        const hop = transit(BACKROOMS, was, b.pos);
        if (hop) used.set(name(hop.way), (used.get(name(hop.way)) ?? 0) + 1);
        else assert.ok(Math.hypot(b.pos.x - was.x, b.pos.z - was.z) < 1.2, 'moved without a door');
      }
    }
  } finally {
    Math.random = real;
  }
  for (const w of WAYS) assert.ok((used.get(name(w)) ?? 0) >= 2, `${name(w)}: ${JSON.stringify([...used])}`);
  assert.ok(nearestNode(navFor(BACKROOMS), WAYS[0].from, 3) >= 0);
});

test('the turn a door gives you is not a flick, and its distance is not speed', () => {
  // The bath door lets you out facing another way.
  const w = WAYS.find((d) => Math.abs(Math.sin(d.turn)) > 0.5)!;
  const n = outward(w.from);
  const yaw = Math.atan2(n.x, n.z);
  const track: TrackPoint[] = [];
  for (let i = 0; i < 24; i++) {
    const out = (11.5 - i) * 0.15; // 9.6 m/s straight in
    const p = { x: w.from.x + n.x * out, y: w.from.y, z: w.from.z + n.z * out };
    const through = out < -DOOR.sill;
    track.push({ t: i / 64, ...(through ? carried(w, p) : p), yaw: through ? yaw + w.turn : yaw });
  }
  const last = track[track.length - 1];
  const ahead = turned(w, { x: -n.x, z: -n.z });
  const f = shotFacts({
    boxes: BACKROOMS.boxes, t: last.t, from: last, at: { x: last.x + ahead.x * 10, y: last.y, z: last.z + ahead.z * 10 }, shooter: track, victim: track,
  });
  assert.ok(f.flick < 2, `flick ${f.flick}`);
  assert.ok(Math.abs(f.speed - 9.6) < 0.3, `speed ${f.speed}`);
});
