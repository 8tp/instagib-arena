import type { ArenaMap } from '../arena-map-data';
import { DOOR, doorWall, type DoorSpec } from '../doors/doors';
import { B, C, shell, spawnAt, steps, type MapBox } from './kit';

// "Backrooms": the yellow office that goes on for ever, and the tiled pools
// underneath it. 2–6 players, 52 × 42 m, two floors, nothing mirrored on
// purpose: every corner has one thing nobody else has (the callouts below).
//
//   0     bottom of the deep basin under the pit
//   2     shallows (ankle to thigh deep, the water is 2.3 to 2.8)
//   3.2   pool deck
//   8.2   Level 0: carpet, 7 m to the tiles (3.4 m in the short links)
//   15.4  the crawl space over the ceiling, through four missing tiles
//
// Up from the pools: the wet stairs, a boost through any of the holes, two
// doors. Down: jump. Doors (doors/doors.ts) join the EXIT room to the shallows,
// the wrong room to the pillar hall, and the bath to the middle of the south.
//
// Signature line (the pit): 12 m of run-up in either hall, 10 m to the carpet
// island, 10 m on; missing it is a swim, not a death.
const HX = 26;
const HZ = 21;
const CAP = 18;
const X = 25; // inside faces
const Z = 20;
export const BACKROOMS_LEVEL = { deep: 0, shallow: 2, deck: 3.2, under: 7.4, carpet: 8.2, soffit: 11.6, ceiling: 15.2, crawl: 15.4 } as const;
const L = BACKROOMS_LEVEL;
const Y = L.carpet;

export type Rect = readonly [x0: number, z0: number, x1: number, z1: number];
export const PIT: Rect = [-12, -6, 12, 6];

// The way you walk out of each, and what players call the place it stands in.
const DOORS = {
  exit: { id: 'exit', x: 16, y: Y, z: -18.6, face: '+z' },
  shallows: { id: 'shallows', x: -23.6, y: L.shallow, z: -3, face: '+x' },
  wrong: { id: 'wrong', x: 23.6, y: Y, z: 15, face: '-x' },
  pillars: { id: 'pillars', x: -23.6, y: Y, z: -15, face: '+x' },
  bath: { id: 'bath', x: 23.6, y: L.deck, z: 0, face: '-x' },
  south: { id: 'south', x: -2, y: Y, z: 18.6, face: '-z' },
} as const satisfies Record<string, DoorSpec>;

// A plate with holes, cut into as few boxes as rows allow.
function plate(r: Rect, y0: number, y1: number, holes: readonly Rect[], tag: string): MapBox[] {
  const zs = [...new Set([r[1], r[3], ...holes.flatMap((h) => [h[1], h[3]])])].filter((z) => z >= r[1] && z <= r[3]).sort((a, b) => a - b);
  const open = new Map<string, MapBox>();
  const out: MapBox[] = [];
  for (let i = 0; i + 1 < zs.length; i++) {
    const [z0, z1] = [zs[i], zs[i + 1]];
    let spans: [number, number][] = [[r[0], r[2]]];
    for (const h of holes) {
      if (h[1] >= z1 || h[3] <= z0) continue;
      spans = spans.flatMap(([a, b]): [number, number][] => (h[0] >= b || h[2] <= a ? [[a, b]] : ([[a, h[0]], [h[2], b]] as [number, number][]).filter(([p, q]) => q - p > 1e-6)));
    }
    const seen = new Set<string>();
    for (const [a, b] of spans) {
      const key = `${a}:${b}`;
      seen.add(key);
      const box = open.get(key);
      if (box) box.max.z = z1;
      else {
        const made = B(a, y0, z0, b, y1, z1, tag);
        open.set(key, made);
        out.push(made);
      }
    }
    for (const k of [...open.keys()]) if (!seen.has(k)) open.delete(k);
  }
  return out;
}

const inside: Rect = [-X, -Z, X, Z];

// ── the pools ───────────────────────────────────────────────────────────────
// Every room down there, cut out of one solid block: [footprint, floor].
const POOL_ROOMS: readonly [Rect, number][] = [
  [PIT, L.deep], // the deep, right under the pit
  [[-12, -10, 12, -6], L.deck], // north gallery
  [[-12, 6, 12, 10], L.deck], // south gallery
  [[-X, -10, -12, 10], L.shallow], // the shallows
  [[-17.5, -17.5, -12, -10], L.shallow], // under the pillar hall's hole
  [[-12, -16, 14, -12.6], L.deck], // north tunnel
  [[-4, -12.6, 4, -10], L.deck],
  [[-X, 10, -20.4, Z], L.shallow], // flooded corridor to the stairs
  [[-20.4, 16.2, -12.6, Z], L.shallow], // the stairs themselves
  [[-20.4, 12.4, 19, 15.6], L.deck], // south tunnel
  [[-5, 10, 3, 12.4], L.deck],
  [[13.5, 10, 19, 12.4], L.deck],
  [[12, -10, 16, 10], L.deck], // the bath room, round a sunken bath
  [[16, -10, 22, -4], L.deck],
  [[16, 4, 22, 10], L.deck],
  [[16, -4, 22, 4], 1],
  [[22, -10, X, 10], L.deck],
  [[14, -Z, X, -10], L.deck], // light well under the EXIT room
];

const STAIRS = steps('+x', -20.4, -12.6, 16.2, Z, L.shallow, Y, { maxRise: 0.5, tag: 'stair' }).slice(0, -1);
const onStairs = (b: MapBox) => ({ x: (b.min.x + b.max.x) / 2, y: b.max.y, z: (16.2 + Z) / 2 });

function pools(): MapBox[] {
  return [
    ...plate(inside, 0, L.under, POOL_ROOMS.map(([r]) => r), 'poolwall'),
    ...POOL_ROOMS.filter(([, y]) => y > 0).map(([r, y]) => B(r[0], 0, r[1], r[2], y, r[3], y >= L.deck ? 'pooldeck' : 'poolfloor')),
    ...doorWall(DOORS.shallows, -10, 4, L.under, 'poolwall'),
    ...doorWall(DOORS.bath, -4.6, 4.6, L.under, 'poolwall'),
    // tiled screens between the three halls (clear of the deep's own edge)
    B(-14.6, L.shallow, -2.6, -14, L.under, 2.6, 'poolscreen'),
    B(-12.6, L.shallow, -10, -12, L.under, -8, 'poolscreen'),
    B(-12.6, L.shallow, 7.6, -12, L.under, 10, 'poolscreen'),
    B(13.7, L.deck, -2, 14.3, L.under, 5, 'poolscreen'),
    B(12, L.deck, -10, 12.6, L.under, -8, 'poolscreen'),
    B(17.5, L.deck, -10.6, 21.5, L.under, -10, 'poolscreen'), // bath room | light well
    // columns
    ...[[-7, -6.6], [6, -6.6], [-5, 6.6], [8, 6.6], [-18.5, 5.5], [-18.5, -6.5], [16.4, -15.4]].map(([x, z]) => C(x, z, 1.2, 1.2, x < -12 ? L.shallow : L.deck, L.under, 'poolcolumn')),
    // a tiled bench and block: the way up from the shallows without swimming
    B(-X, L.shallow, 7.4, -22.6, L.deck, 10, 'poolstep'),
    B(-14.4, L.shallow, -10, -12.6, L.deck, -8, 'poolstep'),
    // low links: 3.4 m clear, like the ones upstairs
    B(-4, L.deck + 3.4, -12.6, 4, L.under, -10, 'poolwall'),
    B(-5, L.deck + 3.4, 10, 3, L.under, 12.4, 'poolwall'),
    B(13.5, L.deck + 3.4, 10, 19, L.under, 12.4, 'poolwall'),
    // the wet stairs, tile at the bottom, carpet at the top: low enough to walk
    ...STAIRS,
  ];
}

// ── Level 0 ─────────────────────────────────────────────────────────────────
export const HOLES: readonly Rect[] = [
  PIT,
  [-17.2, -17.2, -12.4, -12.4], // pillar hall
  [18.4, -16.8, 23, -12], // EXIT room
  [-X, 16.2, -12.6, Z], // the stairs
];
// The islands: tops of three pillars that stand in the deep.
export const ISLANDS: readonly Rect[] = [
  [-1.75, -1.75, 1.75, 1.75],
  [-7.6, 2.4, -5, 5],
  [5, -5, 7.6, -2.4],
];
export const TILES: readonly Rect[] = [
  [-21.2, 3.4, -18, 6.6], // over the chair
  [-10.6, -15, -7.4, -11.8], // pillar hall
  [-1.6, -9.6, 1.6, -6.4], // north edge of the pit
  [13.8, -16, 17, -12.8], // in front of the EXIT
];
export const CRAWL: readonly Rect[] = [
  [-22, -16.6, 18, -11.6],
  [-22, -11.6, -17.2, 7.5],
  [-2.5, -11.6, 2.5, -5.5],
];

function level0(): MapBox[] {
  const wall = (x0: number, z0: number, x1: number, z1: number, y0: number = Y, y1: number = L.ceiling, tag = 'wall') => B(x0, y0, z0, x1, y1, z1, tag);
  const alongX = (z: number, ...spans: [number, number][]) => spans.map(([a, b]) => wall(a, z - 0.3, b, z + 0.3));
  const alongZ = (x: number, ...spans: [number, number][]) => spans.map(([a, b]) => wall(x - 0.3, a, x + 0.3, b));
  return [
    ...plate(inside, L.under, Y, HOLES, 'carpet'),
    ...ISLANDS.map((r) => B(r[0], 0, r[1], r[2], Y, r[3], 'island')),
    // the ceiling, and the crawl space cut into what is above it
    ...plate(inside, L.ceiling, L.crawl, TILES, 'tiles'),
    ...plate(inside, L.crawl, CAP, CRAWL, 'roof'),

    // two long walls that never quite make rooms of the north and the south
    ...alongX(-10, [-X, -23], [-18.5, -11], [-5.5, -2.5], [2.5, 7.5], [14.5, 21.5]),
    wall(-2.5, -10.3, 2.5, -9.7, L.soffit),
    ...alongX(10, [-X, -19], [-12.8, -5], [2.6, 11.6], [18, 22]),
    // the screens in the west and the east hall
    ...alongZ(-15, [-9.7, -4]),
    ...alongZ(15, [4, 9.7]),

    // pillar hall (NW)
    ...doorWall(DOORS.pillars, -Z, -10.3, L.ceiling, 'wall'),
    ...[[-19.4, -12.4], [-19.4, -16], [-14.6, -18.8], [-9.6, -17.6], [-11.2, -11.4]].map(([x, z]) => C(x, z, 1.2, 1.2, Y, L.ceiling, 'pillar')),
    ...alongZ(-6, [-Z, -19.4], [-15.4, -12.6]),

    // low corridors round a block (N)
    wall(-5.7, -Z, 6.3, -10.3, L.soffit),
    wall(-3.4, -16.8, 3.4, -13.2),
    ...alongZ(6, [-Z, -17], [-12.4, -10.3]),

    // EXIT room (NE)
    ...doorWall(DOORS.exit, 6.3, X, L.ceiling, 'wall'),
    B(8.8, Y, -15.4, 12.8, Y + 1.2, -14.2, 'counter'),

    // wet corner (SW)
    wall(-22, 15.9, -15.6, 16.2),
    ...alongZ(-9, [10.3, 13.6]),

    // the high door (S)
    ...doorWall(DOORS.south, -9, 6.3, L.ceiling, 'wall'),
    ...alongZ(6, [14.6, 18.6 + DOOR.depth]),

    // the wrong room (SE): one wall that gave up half way
    ...doorWall(DOORS.wrong, 10.3, Z, L.ceiling, 'wrong'),
    wall(12.4, 14.4, 17.6, 15.4, Y, Y + 2.8, 'half'),

    // the chair (W)
    C(-19.6, 5, 3.2, 1.6, Y, Y + 0.8, 'desk'),
    C(-20.2, 5, 1.6, 1.6, Y + 0.8, Y + 1.6, 'desk'),
  ];
}

export const BACKROOMS: ArenaMap = (() => {
  const { boxes: [floor, cap], bounds } = shell(HX, HZ, CAP);
  // The outer walls in three layers: tile, wallpaper, and the dark above.
  const outside = ([[0, Y, 'poolwall'], [Y, L.ceiling, 'wall'], [L.ceiling, CAP, 'roof']] as const).flatMap(([y0, y1, tag]) => [
    B(-HX, y0, -HZ, -X, y1, HZ, tag),
    B(X, y0, -HZ, HX, y1, HZ, tag),
    B(-X, y0, -HZ, X, y1, -Z, tag),
    B(-X, y0, Z, X, y1, HZ, tag),
  ]);
  const boxes = [floor, cap, ...outside, ...pools(), ...level0()];
  return {
    name: 'Backrooms',
    boxes,
    bounds,
    // None south-west of the pit: the ways out of there lead straight into view.
    spawns: [
      spawnAt(-22, -18.6, Y), // pillar hall, far corner
      spawnAt(0, -18.6, Y), // low corridors
      spawnAt(8, -16.8, Y), // EXIT room, west end
      spawnAt(23.8, -13, Y), // EXIT room, behind the light well
      spawnAt(8, 18.4, Y), // wrong room, west end
      spawnAt(22, 11.8, Y), // wrong room, north-east
      spawnAt(-23.7, 8.7, L.deck), // shallows, on the bench
      spawnAt(23.6, 8.4, L.deck), // bath room
      spawnAt(23, -18.4, L.deck), // light well
      spawnAt(-8, 14, L.deck), // south tunnel
    ],
    spawn: spawnAt(-20, 0, Y),
    accent: 0xffd84a,
    shots: [
      // over the south edge of the pit to the red EXIT; along the pit from the pillar hall
      { cx: 15, cz: -18, rx: 30.4, rz: 30.4, y: 12.4, a0: 2.03, span: 0.1, target: { x: 11.5, y: 8.4, z: -12 } },
      { cx: 12, cz: 7, rx: 29, rz: 29, y: 10.8, a0: -2.61, span: -0.05, target: { x: 12, y: 8, z: 7 } },
    ],
    stairs: [[{ x: -21.4, y: L.shallow, z: 18.1 }, ...STAIRS.filter((_, i) => i % 2 === 1).map(onStairs), { x: -11.6, y: Y, z: 18.1 }]],
    doors: [
      { a: DOORS.exit, b: DOORS.shallows },
      { a: DOORS.wrong, b: DOORS.pillars },
      { a: DOORS.bath, b: DOORS.south },
    ],
    water: {
      x0: -X,
      z0: -Z,
      x1: X,
      z1: Z,
      well: { x: -8, z: -3 },
      tide: { low: 2.3, high: 2.8, highHold: 20, drain: 40, lowHold: 20, rise: 40, warn: 0 },
    },
  };
})();
export default BACKROOMS;
