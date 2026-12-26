// The Plaza's map: there is room for everybody, every place can be reached, and one can cross it
// over the roofs. The way over them is run by the real movement (helpers/plaza-run.ts).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validPlayerMove } from '../server/game-validation';
import { runOn, type CourseNews, type Runner } from '../server/hub-course';
import { MAPS } from '../src/game/arena-map-data';
import { arenaNet, isOutOfBounds, ONLINE_MAP_POOL } from '../src/game/arena-data';
import { rayAabb } from '../src/game/collision';
import { TICK_DT } from '../src/game/constants';
import { closeCasino } from '../src/game/hub/casino';
import { HUB, HUB_MAP } from '../src/game/hub/protocol';
import type { Sign } from '../src/game/hub/places';
import { PLAZA, PLAZA_PLACES as at, SCREEN, SLIDE, SLIDE_TOPS } from '../src/game/maps/plaza';
import { Player } from '../src/game/player';
import { spawnYaw } from '../src/game/spawns';
import type { AABB, Vec3 } from '../src/game/types';
import { COURSE, LINES, NONE, run } from './helpers/plaza-run';

const near = (b: AABB, p: Vec3, r: number) => p.x + r > b.min.x && p.x - r < b.max.x && p.z + r > b.min.z && p.z - r < b.max.z;
const blocked = (boxes: readonly AABB[], p: Vec3, r = 0.38, tall = 1.8) => boxes.find((b) => near(b, p, r) && p.y + tall > b.min.y && p.y + 0.02 < b.max.y);
const floor = (p: Vec3) => PLAZA.boxes.some((b) => near(b, p, 0) && Math.abs(b.max.y - p.y) < 0.06);

// Where one gets on foot, without a jump, in steps of half a metre.
const walkable = (boxes: readonly AABB[]) => {
  const N = 176, at = (i: number) => -43.75 + i * 0.5;
  const shut = new Uint8Array(N * N);
  for (const b of boxes) {
    if (b.min.y > 1.7 || b.max.y < 0.51) continue;
    for (let i = Math.max(0, Math.ceil((b.min.x - 0.4 + 43.75) * 2)); i < N && at(i) < b.max.x + 0.4; i++) for (let j = Math.max(0, Math.ceil((b.min.z - 0.4 + 43.75) * 2)); j < N && at(j) < b.max.z + 0.4; j++) shut[i * N + j] = 1;
  }
  const cell = (p: Vec3) => Math.round((p.x + 43.75) * 2) * N + Math.round((p.z + 43.75) * 2);
  const seen = new Uint8Array(N * N);
  const next = [cell(PLAZA.spawn)];
  while (next.length) {
    const c = next.pop()!;
    if (seen[c] || shut[c]) continue;
    seen[c] = 1;
    next.push(c + 1, c - 1, c + N, c - N);
  }
  return (p: Vec3, reach: number) => {
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (seen[i * N + j] && Math.hypot(at(i) - p.x, at(j) - p.z) < reach) return true;
    return false;
  };
};

describe('the Plaza', () => {
  it('is a map of its own, in no pool of a match, and small enough for a frame', () => {
    assert.equal(MAPS.find((m) => m.id === HUB_MAP)?.map, PLAZA);
    assert.ok(!ONLINE_MAP_POOL.includes(HUB_MAP));
    for (const v of [PLAZA.bounds.min, PLAZA.bounds.max]) assert.ok(Math.abs(v.x) < 128 && Math.abs(v.z) < 128);
  });
  it('has a spot for everybody, apart from one another, and they arrive looking at the screen', () => {
    assert.ok(PLAZA.spawns.length >= HUB.people);
    PLAZA.spawns.forEach((s, i) => {
      assert.ok(!blocked(PLAZA.boxes, s, 0.5) && floor(s), JSON.stringify(s));
      for (const o of PLAZA.spawns.slice(i + 1)) assert.ok(Math.hypot(o.x - s.x, o.z - s.z) > 1.5, `${JSON.stringify(s)} ${JSON.stringify(o)}`);
      const yaw = spawnYaw(PLAZA, s);
      const [dx, dz] = [SCREEN.at.x - s.x, SCREEN.at.z - s.z];
      assert.ok((-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / Math.hypot(dx, dz) > 0.99);
    });
  });
  it('every place in it can be reached on foot', () => {
    const open = walkable(PLAZA.boxes);
    for (const s of [...at.stalls, ...at.residents.filter((r) => r.at.y === 0).map((r) => r.at), ...Object.values(at.statues), at.casino!.dealer]) assert.ok(open(s, 3), JSON.stringify(s));
    for (const s of at.seats!) assert.ok(open(s, 1), `${s.game} ${s.x} ${s.z}`);
    assert.equal(at.stalls.length, HUB.stalls);
    for (const s of [...at.stalls, ...Object.values(at.statues)]) assert.ok(floor(s) && !blocked(PLAZA.boxes, s, 0.2, 0.8), JSON.stringify(s));
    for (const { id, box: b } of at.secrets) {
      const stands = PLAZA.boxes.some((f) => near(f, { x: (b.min.x + b.max.x) / 2, y: 0, z: (b.min.z + b.max.z) / 2 }, 0) && f.max.y >= b.min.y - 0.01 && f.max.y < b.max.y);
      assert.ok(stands, id);
    }
  });
});

describe('the games hall', () => {
  it('has a place at every machine, where a body fits', () => {
    const count: Record<string, number> = {};
    for (const s of at.seats!) {
      count[s.game] = (count[s.game] ?? 0) + 1;
      assert.ok(floor(s) && !blocked(PLAZA.boxes, s), `${s.game} ${s.x} ${s.z}`);
    }
    assert.deepEqual(Object.values(count), [2, 2, 2, 2, 2, 5, 3]);
    const pots = at.casino!.pots.map((p) => p.game);
    assert.ok(new Set(pots).size === 3 && pots.every((g) => count[g] === 2));
    // they look at something to play on
    for (const s of at.seats!) {
      const dir = { x: -Math.sin(s.yaw), y: -0.35, z: -Math.cos(s.yaw) };
      assert.ok(PLAZA.boxes.slice(6).some((b) => (rayAabb({ ...s, y: 1.3 }, dir, b) ?? 9) < (s.stand ? 3 : 1.3)), `${s.game} ${s.x} ${s.z}`);
    }
  });
  it('has a screen on every cabinet, a light at every place, and room for the numbers', () => {
    // just before a wall, and that wall is there
    const lies = (s: Sign, off = 0.06) => PLAZA.boxes.some((b) => {
      const [dx, dz] = [-Math.sin(s.yaw), -Math.cos(s.yaw)];
      const along = (k: number, h: number) => ({ x: s.x - dx * off + dz * k * s.w / 2, y: s.y + h * s.h / 2, z: s.z - dz * off - dx * k * s.w / 2 });
      const holds = (p: Vec3) => p.x > b.min.x && p.x < b.max.x && p.y > b.min.y && p.y < b.max.y && p.z > b.min.z && p.z < b.max.z;
      return [-1, 1].every((k) => [-1, 1].every((h) => holds(along(k, h)))) && !holds(s);
    });
    for (const s of at.seats!) {
      assert.equal(!!s.screen, !/blackjack|drop/.test(s.game));
      if (s.screen) assert.ok(lies(s.screen) && Math.abs(Math.cos(s.yaw - s.screen.yaw) + 1) < 1e-9, `${s.game} ${s.z}`);
      assert.ok(PLAZA.boxes.some((b) => near(b, s.lamp!, 0.01) && Math.abs(b.max.y - s.lamp!.y) < 0.01), `${s.game} ${s.x} ${s.z}`);
    }
    for (const s of [at.casino!.most!, at.casino!.board, at.board]) assert.ok(lies(s), JSON.stringify(s));
    for (const s of at.casino!.pots) assert.ok(PLAZA.boxes.some((b) => near(b, s, 0) && s.y - s.h / 2 > b.min.y && s.y + s.h / 2 < b.max.y), `${s.game}: its sign is there, turned to whoever comes in`);
    assert.ok(floor(at.casino!.fountain));
  });
  it('switched off, nobody gets in, and all else is as before', () => {
    const closed = closeCasino(PLAZA);
    assert.equal(closeCasino(PLAZA), closed);
    assert.deepEqual(closed.boxes.slice(0, PLAZA.boxes.length), PLAZA.boxes);
    assert.ok(closed.hub && !closed.hub.casino && !closed.hub.seats);
    const open = walkable(closed.boxes);
    for (const s of at.seats!) assert.ok(!open(s, 0.6), `${s.game} ${s.x} ${s.z}`);
    for (const s of [...at.stalls, ...PLAZA.spawns]) assert.ok(open(s, 3));
  });
});

it('nothing stands in the projector light, up to the picture', () => {
  const { at: m, w, h, lens } = SCREEN;
  for (let u = -0.5; u <= 0.5; u += 0.05) for (let v = -0.5; v <= 0.5; v += 0.1) {
    const d = { x: m.x + u * w - lens.x, y: m.y + v * h - lens.y, z: m.z - lens.z };
    const hit = PLAZA.boxes.find((b) => (rayAabb(lens, d, b) ?? 9) <= 1);
    assert.ok(!hit, `${u.toFixed(2)} ${v.toFixed(2)}: ${JSON.stringify(hit)}`);
  }
});

describe('over the roofs', () => {
  it('the course: the real player gets round, the server follows, and that is worth gold', () => {
    const { start, finish } = at.course!;
    const runner: Runner = { run: null, ready: false };
    const news: CourseNews[] = [];
    let was: Vec3 | null = null;
    let tick = 0;
    const r = run(COURSE, { x: (start.min.x + start.max.x) / 2 - 1, y: 3.2, z: 7 }, (p) => {
      const now = { ...p.pos };
      assert.ok(!isOutOfBounds(now, arenaNet(HUB_MAP)));
      if (was) {
        assert.ok(validPlayerMove(HUB_MAP, was, now), `refused: ${JSON.stringify(was)} ${JSON.stringify(now)}`);
        const n = runOn(runner, at.course!, was, now, tick, 1000 + tick * TICK_DT * 1000);
        if (n) news.push(n);
      }
      was = now;
      tick++;
    });
    assert.equal(r.failed, null);
    assert.ok(finish.min.x < r.player.pos.x && finish.max.x > r.player.pos.x);
    assert.deepEqual(news.map((n) => n.state), ['start', ...at.course!.gates.map(() => 'gate'), 'finish']);
    const last = news.at(-1)!;
    assert.ok(last.state === 'finish' && last.medal === 3 && last.ms > 18_000, JSON.stringify(last));
  });
  for (const [name, line] of Object.entries(LINES)) it(`${name}: ${line.legs.map((l) => l.name).join(', ')}`, () => assert.equal(run(line.legs, line.from).failed, null));

  it('the slide takes you down without a key, into the pool', () => {
    assert.ok(SLIDE_TOPS.every((y, i) => i === 0 || (SLIDE_TOPS[i - 1] - y <= 0.4 && SLIDE_TOPS[i - 1] >= y)));
    const p = new Player({ x: SLIDE.x, y: SLIDE_TOPS[0] + 1e-3, z: SLIDE.z0 + 0.45 }); // a step off the edge
    p.step(NONE, TICK_DT, PLAZA);
    let t = 0;
    let fastest = 0;
    for (; p.pos.z < SLIDE.z1 - 0.3; t += TICK_DT) {
      assert.ok(t < 6 && p.onGround, `at ${p.pos.z.toFixed(1)} after ${t.toFixed(1)} s`);
      fastest = Math.max(fastest, p.vel.z);
      p.step(NONE, TICK_DT, PLAZA);
    }
    for (let k = 0; k < 96; k++) p.step(NONE, TICK_DT, PLAZA);
    assert.ok(p.pos.z < 1 && p.pos.y < 0.1, `in the pool: ${JSON.stringify(p.pos)}`);
    assert.ok(fastest > 10 && t > 1.5, `${fastest} m/s, ${t} s`);
  });
});
