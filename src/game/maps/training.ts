import type { ArenaMap } from '../arena-map-data';
import type { Vec3 } from '../types';
import { B, shell, slab, spawnAt, steps, type MapBox } from './kit';

// "Training Range": three places around a small hub (open sky). 94 × 78 m.
//
//                       north (−z)
//   ┌── H 10.5 ══ wall-jumps ══ K 15.5 ──── dash ──── E1 13 ── boost ── E2 18.5 ┐
//   │  boost up  ┌────── backstop ──────┐                                  │
//   │  D         │                      │   (ground)                       │ E3
//   │            │   RANGE, 8 to 45 m   ├────────────────────┐             │
//   │  dash gap  │                      │                    │             │ E4
//   │            │                      │   PIT, 28 × 28 m   │             │
//   │  C         │  ══ firing line ══   │   5 m down         │             │
//   │  corner    │                 HUB ▣└────────────────────┘ finish ◄────┤
//   │   ◄─ P3 ◄── P2 ◄── P1 ◄── start  │  first minute: jump, boost, dash ►│
//   └──────────────────────────────────┴───────────────────────────────────┘
//
// One deck, 5 m above the ground, carries the hub and the range. The pit is a
// hole in it, so from the hub you look into it. The course runs around all of
// it, clockwise, and ends where it starts.
//
// What each thing is for, and every position the drills use: training/layout.ts.
// tests/training-course.test.ts drives the real player over every part.

export const HX = 47;
export const HZ = 39;
const CAP = 40;
export const DECK = 5; // the hub's and the range's floor

// The hole.
export const PIT = { x0: 4, x1: 32, z0: -14, z1: 14 } as const;

// Heights along the course.
export const HIGH = DECK + 5.5; // H: past a double jump (3.4 m), an easy boost (6.4 m)
export const TOP = HIGH + 5; // K: the wall-jumps climb this much
export const E1_TOP = 13;
export const E2_TOP = 18.5;
export const E3_TOP = 14;
export const E4_TOP = 9.5;

const deck: MapBox[] = [
  B(-36, 0, -28, PIT.x0, DECK, 28, 'deck'), // the range, and the hub's west half
  B(PIT.x0, 0, PIT.z1, 46, DECK, 28, 'deck'), // the hub's east half and the run home
  B(PIT.x1, 0, -18, 36, DECK, PIT.z1, 'deck'), // the pit's east rim
  B(PIT.x0, 0, -18, PIT.x1, DECK, PIT.z0, 'deck'), // … and its north rim
];

// ── the range ───────────────────────────────────────────────────────────────
// Firing line at z 20 (x −24 … −12), looking north. "m" = metres from it.
const R = DECK;
const range: MapBox[] = [
  B(-36, R, -28, 1, R + 15, -26, 'backstop'),
  B(-36, R, -26, -35, R + 5, 28, 'sidewall'),
  B(-35, R, 27, -13, R + 3, 28, 'sidewall'), // its back, toward the course
  B(0, R, -26, 1, R + 1.1, 10, 'parapet'), // open to the pit and the hub
  B(-25, R, 17.6, -11, R + 0.9, 18, 'line'), // the counter you shoot over

  // Near, 9 to 14 m, off to both sides so the far shots stay open: a doorway
  // on the left, a ledge on the right. (Half of all kills on the real maps
  // happen at 10 to 22 m, one in four closer than 10 m.)
  B(-32, R, 11.5, -28.8, R + 3, 12.3, 'house'),
  B(-26.8, R, 11.5, -24.4, R + 3, 12.3, 'house'),
  B(-28.8, R + 2.4, 11.5, -26.8, R + 3, 12.3, 'house'),
  B(-10.5, R, 10, -5.5, R + 3, 13, 'stand'),

  // The house, 18 m: three doors, a roof to walk on, a second roof behind it.
  B(-32, R, 1, -29.4, R + 3, 2, 'house'),
  B(-27.4, R, 1, -25, R + 3, 2, 'house'),
  B(-23, R, 1, -20.6, R + 3, 2, 'house'),
  B(-18.6, R, 1, -16, R + 3, 2, 'house'),
  B(-29.4, R + 2.4, 1, -27.4, R + 3, 2, 'house'),
  B(-25, R + 2.4, 1, -23, R + 3, 2, 'house'),
  B(-20.6, R + 2.4, 1, -18.6, R + 3, 2, 'house'),
  B(-32, R, -5, -31, R + 3, 1, 'house'),
  B(-17, R, -5, -16, R + 3, 1, 'house'),
  slab(-32, -5, -16, 2, R + 3.5, 'roof'), // the lower ledge
  B(-32, R, -10, -16, R + 7, -5, 'house2'), // the higher one

  // The open lane beside it, all the way to 45 m.
  B(-13.5, R, 5, -8, R + 1.35, 5.8, 'chest'), // 14 m, chest high: only heads show
  B(-7, R, -4, -4, R + 2.3, -2.5, 'cover'), // 23 m
  B(-7, R, -14, -1, R + 5, -10, 'stand'), // 32 m, a ledge at 5 m
  B(-15, R, -16.8, -9, R + 1.35, -16, 'chest'), // 36 m
  // Behind the house, 40 m: seen over nothing but beside it.
  B(-13.2, R, -23, -10.2, R + 2.3, -21.5, 'cover'),

  // One that has had enough, in the corner behind the line: sitting, its head
  // beside it.
  B(-34.4, R + 0.18, 26.55, -33.8, R + 0.85, 26.9, 'bot'),
  B(-34.4, R, 25.8, -34.15, R + 0.22, 26.9, 'bot-dark'),
  B(-34.05, R, 25.95, -33.8, R + 0.22, 26.9, 'bot-dark'),
  B(-33.4, R, 26.2, -32.98, R + 0.4, 26.62, 'bot'),
];

// ── the pit ─────────────────────────────────────────────────────────────────
// Two floors, 0 and 3 m, and a ledge at 4.6 m that takes a boost from below or
// a hop from the balcony's end. One doorway, one flight of stairs, one long lane.
const pit: MapBox[] = [
  slab(4, -14, 11, 4, 3, 'balcony'), // the balcony along the west side, a room under it
  B(10.2, 0, -14, 11, 2.5, -9.5, 'pitwall'), // … closed toward the middle but for two ways in
  B(10.2, 0, -7, 11, 2.5, -1, 'pitwall'),
  ...steps('-z', 4, 10, 4, 8, 0, 3, { maxRise: 0.5, tag: 'stairs' }), // up to it
  // The wall across the middle, with the doorway.
  B(11, 0, -4.5, 14.6, 4.2, -3.5, 'pitcover'),
  B(16.8, 0, -4.5, 21, 4.2, -3.5, 'pitcover'),
  B(14.6, 2.6, -4.5, 16.8, 4.2, -3.5, 'pitcover'),
  B(25, 0, -14, 32, 4.6, -7, 'boostledge'), // north-east
  B(17, 0, 4, 19.4, 1.3, 6.4, 'crate'),
  B(25.5, 0, 4.5, 27, 3.2, 9, 'pitcover'), // breaks the long lane once
];

// ── the course ──────────────────────────────────────────────────────────────
const course: MapBox[] = [
  // Start, flush with the hub.
  B(-12, 0, 28, 1, DECK, 37, 'run'),
  // 1 hop: one landing every 7 to 8 m, which is one hop.
  B(-20, 0, 30, -16.5, DECK, 35, 'run'),
  B(-28.5, 0, 30, -25, DECK, 35, 'run'),
  B(-39.5, 0, 30, -33, DECK, 35, 'run'),
  // 2 corner: a fin to fly around, the landing tucked in behind it.
  B(-42.5, 0, 26, -36, 14, 27, 'fin'),
  // 3 dash gap: 20 m.
  B(-42.5, 0, 6, -36, DECK, 26, 'run'),
  B(-43, 0, -22, -36, DECK, -14, 'run'),
  // 4 boost up.
  slab(-46, -38, -31, -25, HIGH, 'high', 0.8),
  // 5 wall-jumps: between the backstop and a wall of its own, 3.5 m apart, with
  // a roof over the way in.
  B(-33, 0, -32.5, -17, TOP + 4, -31.5, 'chimney'),
  slab(-34, -31.5, -28.5, -28, HIGH + 3.8, 'chimney', 0.5),
  slab(-17, -38, -7, -28, TOP, 'high', 0.8),
  // 6 everything at once.
  B(14, E1_TOP - 0.8, -37, 21, E1_TOP, -30, 'high'),
  B(29, E2_TOP - 0.8, -34, 37, E2_TOP, -26, 'high'),
  B(38, E3_TOP - 0.8, -10, 45, E3_TOP, -3, 'high'),
  B(38.5, E4_TOP - 0.8, 4, 44.5, E4_TOP, 8, 'high'),
];

// What holds the high parts up, out of the way of every line.
const pillar = (x: number, z: number, top: number, w = 1.2) => B(x - w / 2, 0, z - w / 2, x + w / 2, top - 0.8, z + w / 2, 'pillar');
const pillars: MapBox[] = [
  pillar(-45.2, -37.2, HIGH),
  pillar(-31.8, -37.2, HIGH),
  pillar(-45.2, -25.8, HIGH),
  pillar(-16.2, -37.2, TOP),
  pillar(-7.8, -37.2, TOP),
  pillar(17.5, -33.5, E1_TOP, 1.8),
  pillar(33, -30, E2_TOP, 1.8),
  pillar(41.5, -6.5, E3_TOP, 1.8),
  pillar(41.5, 6, E4_TOP, 1.8),
];

// ── the hub ─────────────────────────────────────────────────────────────────
// Three gates, one per place, each with a board you can read from the spawn, and
// the warm-up's block as the nearest and largest thing. world/looks paints them.
export const GATES = {
  range: B(-9.6, R + 3.8, 19.5, -9, R + 8.8, 24.5, 'gate-range'),
  pit: B(5.5, R + 3.8, 14.2, 10.5, R + 8.8, 14.8, 'gate-pit'),
  course: B(-1.6, R + 3.8, 30, -1, R + 8.8, 35, 'gate-course'),
  warmup: B(7, R + 0.6, 17.4, 7.8, R + 5.4, 22.2, 'gate-warmup'),
} as const;
const leg = (x0: number, z0: number, x1: number, z1: number, top: number, tag: string) => B(x0, R, z0, x1, R + top, z1, tag);
const hub: MapBox[] = [
  ...Object.values(GATES),
  leg(-9.6, 18.9, -9, 19.5, 8.8, 'leg-range'),
  leg(-9.6, 24.5, -9, 25.1, 8.8, 'leg-range'),
  leg(4.9, 14.2, 5.5, 14.8, 8.8, 'leg-pit'),
  leg(10.5, 14.2, 11.1, 14.8, 8.8, 'leg-pit'),
  leg(-1.6, 29.4, -1, 30, 8.8, 'leg-course'),
  leg(-1.6, 35, -1, 35.6, 8.8, 'leg-course'),
  leg(7, 17.4, 7.8, 22.2, 0.6, 'leg-warmup'),
];

// ── the first minute ────────────────────────────────────────────────────────
const first: MapBox[] = [
  B(1, 0, 28, 9, DECK, 37, 'run'), // flush with the hub and the course's start: no slot to fall into
  B(9, 0, 28, 14, DECK + 1.4, 37, 'step'), // a jump
  B(14, 0, 28, 20, DECK + 6.9, 37, 'boost'), // a boost (5.5 m)
  B(34.5, 0, 28, 46, DECK, 37, 'run'), // past a gap of 14.5 m: a dash off the edge carries 17 to 19, a jump 12
];

export const TRAINING: ArenaMap = (() => {
  const { boxes: base, bounds } = shell(HX, HZ, CAP);
  const boxes: MapBox[] = [...base, ...deck, ...range, ...pit, ...course, ...first, ...pillars, ...hub];
  const spawns: Vec3[] = [
    spawnAt(15, 23.5, DECK), // the hub
    spawnAt(-18, 24, DECK),
    spawnAt(2, 24, DECK),
    spawnAt(-6, 32.5, DECK),
    spawnAt(28, 11),
    spawnAt(7, -11),
    spawnAt(20, -11),
    spawnAt(14, 10.5),
    spawnAt(-24, -16, DECK),
    spawnAt(42, 21, DECK),
  ];
  return { name: 'Training Range', boxes, spawns, spawn: spawns[0], bounds, accent: 0xffb34a, openTop: true };
})();
