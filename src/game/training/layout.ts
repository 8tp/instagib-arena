// Where everything in the training range is: the one place that ties the drills
// (src/game/training), the look (world/looks/training.ts) and the checks to the
// boxes in maps/training.ts. Pure data, no three.js.
//
// Metres, world axes. Standing positions are feet, 0.05 m over the surface.

import type { ArenaMap } from '../arena-map-data';
import { DECK, E1_TOP, E2_TOP, E3_TOP, HIGH, PIT, TOP, TRAINING } from '../maps/training';
import { B, pt, type MapBox } from '../maps/kit';
import type { AABB, Vec3 } from '../types';

export type Mark = { pos: Vec3; yaw: number }; // yaw: 0 looks north (−z), π/2 west
export const NORTH = 0;
export const WEST = Math.PI / 2;
export const EAST = -Math.PI / 2;
export const SOUTH = Math.PI;

const stand = (x: number, z: number, top: number, yaw = NORTH): Mark => ({ pos: pt(x, top + 0.05, z), yaw });
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): AABB => B(x0, y0, z0, x1, y1, z1);

// Looks at the range; the gates of the pit and the course stand to its right and left.
export const HUB: Mark = stand(15, 23.5, DECK, 1.38);

export const RANGE = {
  mark: stand(-18, 20.4, DECK),
  // Aim drills are shot from here; whoever leaves is put back on the mark.
  zone: box(-24.6, DECK - 0.5, 17.8, -11.4, DECK + 8, 23),
  line: 20, // z the distances are measured from
} as const;

export const DUEL = {
  area: box(PIT.x0, -1, PIT.z0, PIT.x1, DECK, PIT.z1),
  spawns: [stand(28, 11, 0), stand(7, -11, 0), stand(20, -11, 0), stand(14, 10.5, 0), stand(6, 0, 3), stand(23, -5.5, 0), stand(29, -1, 0)],
} as const;

// ── the course ──────────────────────────────────────────────────────────────
// Every gate has the place you go on from when you fall before reaching it, and
// the height that counts as fallen: you are put back at once, view unchanged,
// and the clock keeps running.
export type PartId = 'hop' | 'corner' | 'dash' | 'boost' | 'walls' | 'all';
export type Gate = { part: PartId; box: AABB; back: Vec3; low: number };
const gate = (part: PartId, area: AABB, back: Mark, low: number): Gate => ({ part, box: area, back: back.pos, low });
export const COURSE = {
  start: stand(0.4, 32.5, DECK, WEST),
  line: box(-4.6, DECK, 28, -3.6, DECK + 6, 37), // the clock starts here
  gates: [
    gate('hop', box(-20.4, DECK, 29.6, -16.1, DECK + 1.8, 35.4), stand(-9, 32.5, DECK), DECK - 2.5),
    gate('hop', box(-28.9, DECK, 29.6, -24.6, DECK + 1.8, 35.4), stand(-18.2, 32.5, DECK), DECK - 2.5),
    gate('hop', box(-39.9, DECK, 29.6, -32.6, DECK + 1.8, 35.4), stand(-26.7, 32.5, DECK), DECK - 2.5),
    gate('corner', box(-42.9, DECK, 5.6, -35.6, DECK + 3, 25.4), stand(-34.5, 32.5, DECK), DECK - 2.5),
    gate('dash', box(-43.4, DECK, -22.4, -35.6, DECK + 3, -13.6), stand(-39.5, 14, DECK), DECK - 2.5),
    gate('boost', box(-46.4, HIGH, -38, -30.6, HIGH + 2.5, -24.6), stand(-39.5, -16, DECK), DECK - 2.5),
    gate('walls', box(-17.4, TOP, -38, -6.6, TOP + 3, -27.6), stand(-39, -30, HIGH), HIGH - 3),
    gate('all', box(13.6, E1_TOP, -37.4, 21.4, E1_TOP + 4, -29.6), stand(-14, -33, TOP), E1_TOP - 3),
    gate('all', box(28.6, E2_TOP, -34.4, 37.4, E2_TOP + 4, -25.6), stand(17.5, -33.5, E1_TOP), E1_TOP - 3),
    gate('all', box(37.6, E3_TOP, -10.4, 45.4, E3_TOP + 4, -2.6), stand(33, -29, E2_TOP), E3_TOP - 3),
    gate('all', box(36, DECK, 14, 46, DECK + 4, 28), stand(41.5, -6, E3_TOP), DECK - 2.5),
  ] as Gate[],
  finish: box(16, DECK, 14, 17, DECK + 5, 28),
} as const;

// ── the first minute ───────────────────────────────────────────────────────
// Along the lane, from west to east: a step to jump on, a block to boost on, a
// gap to dash over. `from`: where a board is read from.
const [STEP, BLOCK] = [DECK + 1.4, DECK + 6.9];
const lane = (x: number, y: number) => pt(x, y, 32.5);
export const FIRST = {
  start: stand(4.5, 32.5, DECK, EAST),
  zone: box(-0.5, DECK - 3, 20.5, 47, DECK + 20, 38.8),
  robots: [pt(6.2, DECK + 0.05, 23.4), pt(15, BLOCK + 0.05, 31)], // one to turn to, one up where you will go
  ring: lane(12.9, STEP + 0.03), // on the floor: boost off here
  goals: { jump: lane(11, STEP + 3.4), boost: lane(16, BLOCK + 2.6), dash: lane(38, DECK + 3.4), go: lane(45, DECK + 4) },
  boards: {
    look: { pos: lane(9.6, DECK + 2.7), from: lane(4.5, DECK), size: 1.1 },
    shoot: [{ pos: pt(8.6, DECK + 1.6, 24.3), from: lane(4.5, DECK), size: 1.3 }, { pos: pt(14.6, BLOCK + 1.4, 34), from: lane(4.5, DECK), size: 1.7 }],
    jump: { pos: lane(13.9, STEP + 2.2), from: lane(4.5, DECK), size: 1.75 },
    boost: { pos: lane(13.95, STEP + 2.5), from: lane(9, DECK), size: 1.15 },
    dash: { pos: lane(29, BLOCK + 3.8), from: lane(17, DECK), size: 3.2 },
    go: { pos: lane(45.6, DECK + 2.2), from: lane(40, DECK), size: 2.4 },
  },
  back: {
    look: lane(4.5, DECK + 0.05), shoot: lane(4.5, DECK + 0.05), jump: lane(4.5, DECK + 0.05), boost: lane(10.5, STEP + 0.05), dash: lane(15.5, BLOCK + 0.05), go: lane(42, DECK + 0.05),
  },
} as const;

// ── what a robot or a bot has to know of the map ───────────────────────────
// Fewer boxes to test per step, and a bot that cannot leave its pit.
export function cut(area: AABB): ArenaMap {
  const b = TRAINING.boxes;
  return {
    ...TRAINING,
    boxes: [b[0], b[1], ...b.slice(2).filter((o) => o.max.x > area.min.x && o.min.x < area.max.x && o.max.z > area.min.z && o.min.z < area.max.z && o.max.y > area.min.y && o.min.y < area.max.y)],
  };
}

// The pit as an arena of its own: walls to the sky around the hole.
export function pitMap(): ArenaMap {
  const { x0, x1, z0, z1 } = PIT;
  const h = 14;
  const walls: MapBox[] = [
    B(x0 - 1, -1, z0 - 1, x1 + 1, 0, z1 + 1, 'floor'),
    B(x0 - 1, h, z0 - 1, x1 + 1, h + 1, z1 + 1, 'cap'),
    B(x0 - 1, 0, z0 - 1, x0, h, z1 + 1, 'perimeter'),
    B(x1, 0, z0 - 1, x1 + 1, h, z1 + 1, 'perimeter'),
    B(x0, 0, z0 - 1, x1, h, z0, 'perimeter'),
    B(x0, 0, z1, x1, h, z1 + 1, 'perimeter'),
  ];
  const inner = TRAINING.boxes.slice(2).filter((o) => o.min.x >= x0 && o.max.x <= x1 && o.min.z >= z0 && o.max.z <= z1);
  const spawns = DUEL.spawns.map((s) => s.pos);
  return {
    name: 'Pit',
    boxes: [...walls, ...inner],
    spawns,
    spawn: spawns[0],
    bounds: { min: { x: x0 - 1, y: -1, z: z0 - 1 }, max: { x: x1 + 1, y: h + 1, z: z1 + 1 } },
    openTop: true,
  };
}
