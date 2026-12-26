// The course and the places of the range, checked with the real player on the real
// boxes: every part can be done with the move it is there for and not without it,
// nobody is put back into a wall, and whoever steps out in a drill can be seen.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HIT_HEIGHT, PLAYER_RADIUS } from '../src/game/constants';
import { DECK, E1_TOP, E2_TOP, E3_TOP, HIGH, TOP, TRAINING } from '../src/game/maps/training';
import { SPOTS } from '../src/game/training/drills';
import { COURSE, DUEL, FIRST, HUB, RANGE } from '../src/game/training/layout';
import { sees } from '../src/game/training/robots';
import type { AABB, Vec3 } from '../src/game/types';
import { search, type Moves, type Quest } from './helpers/movement-search';

const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): AABB => ({ min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } });
const [W, N, E] = [Math.PI / 2, 0, -Math.PI / 2];
const at = (x: number, y: number, z: number, yaw: number) => ({ pos: { x, y: y + 0.01, z }, yaw, speed: 10 });
const gate = (i: number) => COURSE.gates[i].box;
type Leg = Omit<Quest, 'map' | 'moves' | 'land'>;
const LEGS: Record<string, { leg: Leg; with: Moves; not?: Moves }> = {
  hop: { leg: { area: box(-46, 0, 27, 0, 30, 39), from: [at(-11, DECK, 32.5, W)], via: [gate(0), gate(1)], to: gate(2), low: 3.5, seconds: 4 }, with: { jump: true, air: true }, not: { jump: true } },
  corner: { leg: { area: box(-46.5, 0, 5, -30, 14, 39), from: [at(-36, DECK, 31, W), at(-36, DECK, 34, W)], to: gate(3), low: 3, seconds: 3 }, with: { jump: true, air: true }, not: { jump: true, air: true, steer: false } },
  dash: { leg: { area: box(-46.5, 0, -23, -35, 24, 26), from: [at(-40, DECK, 12, N)], to: gate(4), low: 2.5, seconds: 4 }, with: { jump: true, air: true, dash: true }, not: { jump: true, air: true } },
  boost: { leg: { area: box(-46.5, 0, -38.5, -30, 30, -13), from: [at(-40, DECK, -16, N)], to: gate(5), low: 3.5, seconds: 4 }, with: { jump: true, air: true, boost: true }, not: { jump: true, air: true, dash: true } },
  walls: { leg: { area: box(-46.5, 0, -38.5, -6, 32, -26), from: [at(-36, HIGH, -29.7, E)], to: gate(6), low: 7, seconds: 5 }, with: { jump: true, air: true, wall: true }, not: { jump: true, air: true, dash: true } },
  'all, dash': { leg: { area: box(-17, 0, -38.5, 30, 34, -20), from: [at(-14, TOP, -33, E)], to: gate(7), low: 8, seconds: 4 }, with: { jump: true, air: true, dash: true }, not: { jump: true, air: true } },
  'all, up': { leg: { area: box(10, 0, -38.5, 46.5, 36, -15), from: [at(16, E1_TOP, -33, E)], to: gate(8), low: 8, seconds: 4 }, with: { jump: true, air: true, boost: true }, not: { jump: true, air: true, dash: true } },
  'all, across': { leg: { area: box(26, 0, -38.5, 46.5, 36, 2), from: [at(32, E2_TOP, -30, E)], to: gate(9), low: 8, seconds: 4 }, with: { jump: true, air: true, dash: true }, not: { jump: true } },
  'all, home': { leg: { area: box(26, 0, -12, 46.5, 36, 28), from: [at(41.5, E3_TOP, -9, Math.PI)], to: gate(10), low: 3.5, seconds: 5 }, with: { jump: true } },
};
for (const [name, l] of Object.entries(LEGS)) {
  test(`course, ${name}: with its move, and only with it`, () => {
    const quest = { map: TRAINING, land: true, ...l.leg };
    assert.ok(search({ ...quest, moves: l.with }), 'cannot be done');
    if (l.not) assert.equal(search({ ...quest, moves: l.not }), null, 'can be done without');
  });
}

const free = (p: Vec3): string | null => {
  const r = PLAYER_RADIUS;
  for (const b of TRAINING.boxes) if (p.x + r > b.min.x && p.x - r < b.max.x && p.z + r > b.min.z && p.z - r < b.max.z && p.y + HIT_HEIGHT > b.min.y && p.y < b.max.y) return `inside ${b.tag}`;
  return TRAINING.boxes.some((b) => p.x > b.min.x && p.x < b.max.x && p.z > b.min.z && p.z < b.max.z && Math.abs(p.y - b.max.y) < 0.1) ? null : 'over nothing';
};
test('everywhere you or a robot is put there is a floor and nothing else', () => {
  const places: [string, Vec3][] = [
    ['hub', HUB.pos], ['range', RANGE.mark.pos], ['course', COURSE.start.pos], ['first', FIRST.start.pos],
    ...DUEL.spawns.map((s, i): [string, Vec3] => [`duel ${i}`, s.pos]),
    ...COURSE.gates.map((g, i): [string, Vec3] => [`back at gate ${i}`, g.back]),
    ...Object.entries(FIRST.back).map(([k, v]): [string, Vec3] => [`first ${k}`, v]),
    ...FIRST.robots.map((v, i): [string, Vec3] => [`first robot ${i}`, v]),
    ...SPOTS.flatMap((s, i): [string, Vec3][] => [[`spot ${i} hidden`, s.hide], [`spot ${i} shown`, s.show]]),
  ];
  assert.deepEqual(places.flatMap(([n, p]) => (free(p) ? [`${n}: ${free(p)}`] : [])), []);
});
test('who steps out is hidden before and in view after', () => {
  SPOTS.forEach((s, i) => {
    assert.equal(sees(TRAINING, RANGE.mark.pos, s.hide), false, `spot ${i} can be seen while it hides`);
    assert.equal(sees(TRAINING, RANGE.mark.pos, s.show), true, `spot ${i} cannot be seen`);
  });
});
test('a fall ends soon after the jump that failed, and never on a floor', () => {
  for (const [i, g] of COURSE.gates.entries()) {
    const goal = Math.min(g.back.y, g.box.min.y); // the lower of where you come from and where you go
    assert.ok(goal - g.low <= 3.1, `gate ${i} lets you fall ${(goal - g.low).toFixed(1)} m under it`);
    assert.ok(g.low < g.box.min.y, `gate ${i} is under its own catch`);
  }
});
