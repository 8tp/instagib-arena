import type { ArenaMap } from '../arena-map-data';
import { B, C, shell, spawnAt, steps, sym, symPoints, type MapBox } from './kit';

// "Overdue": a library in daylight, made for two. 37 × 37 m inside, three
// floors, the same map when you turn it half round.
//
//   0     hall (stone) and the rooms round it (carpet)
//   3.8   upper floor: reading rooms east and west, galleries north and south,
//         two balconies in the hall
//   7.6   two lofts, north-east and south-west
//
// A loop within a loop: round the clock tower in the hall, and round the rooms
// outside it, on both lower floors; four doors a floor join them, never two in
// a line. Every room has three ways out at least.
//
// Signature line (past the clock): out of the high window of one loft, 21 m over
// the hall, close by the clock tower, in at the window of the other. The third
// loop, and only speed closes it: a run and both jumps fall short, into the
// middle of the hall.
const R = 18.5; // inside faces
const H = 10; // the hall's inside faces
const W = H + 1; // … and its wall's outside faces
const TOP = 13.2;
export const LIBRARY_LEVEL = { hall: 0, upper: 3.8, loft: 7.6 } as const;
const M = LIBRARY_LEVEL.upper;
const T = LIBRARY_LEVEL.loft;
const SLAB = 0.4;
const RUG = 0.03; // carpet laid wall to wall on the stone
const CASE = 0.4; // depth of the bookcases along the outer walls

type Rect = readonly [u0: number, v0: number, u1: number, v1: number];

// A sheet with rectangular holes, cut into as few pieces as columns allow.
function cut(r: Rect, holes: readonly Rect[]): Rect[] {
  const us = [...new Set([r[0], r[2], ...holes.flatMap((h) => [h[0], h[2]])])].filter((u) => u >= r[0] && u <= r[2]).sort((a, b) => a - b);
  let open: { key: string; u0: number; v0: number; v1: number }[] = [];
  const out: Rect[] = [];
  const close = (list: typeof open, u: number) => list.forEach((o) => out.push([o.u0, o.v0, u, o.v1]));
  for (let i = 0; i + 1 < us.length; i++) {
    let spans: [number, number][] = [[r[1], r[3]]];
    for (const h of holes) {
      if (h[0] >= us[i + 1] || h[2] <= us[i]) continue;
      spans = spans.flatMap(([a, b]): [number, number][] => (h[1] >= b || h[3] <= a ? [[a, b]] : ([[a, h[1]], [h[3], b]] as [number, number][]).filter(([p, q]) => q - p > 1e-6)));
    }
    const keys = spans.map(([a, b]) => `${a}:${b}`);
    close(open.filter((o) => !keys.includes(o.key)), us[i]);
    open = spans.map(([v0, v1], k) => open.find((o) => o.key === keys[k]) ?? { key: keys[k], u0: us[i], v0, v1 });
  }
  close(open, r[2]);
  return out;
}

// Walls: holes as [along0, y0, along1, y1].
const wallAlongX = (z0: number, z1: number, r: Rect, holes: readonly Rect[], tag: string): MapBox[] => cut(r, holes).map(([u0, y0, u1, y1]) => B(u0, y0, z0, u1, y1, z1, tag));
const wallAlongZ = (x0: number, x1: number, r: Rect, holes: readonly Rect[], tag: string): MapBox[] => cut(r, holes).map(([u0, y0, u1, y1]) => B(x0, y0, u0, x1, y1, u1, tag));
// The hall's walls, storey by storey: arcade, bookcases, plaster.
const courses = (wall: typeof wallAlongX, c0: number, c1: number, [u0, u1]: readonly [number, number], holes: readonly Rect[]): MapBox[] =>
  ([[0, M - SLAB, 'arcade'], [M - SLAB, T - SLAB, 'stacks'], [T - SLAB, TOP, 'clere']] as const).flatMap(([y0, y1, tag]) => wall(c0, c1, [u0, y0, u1, y1], holes, tag));
// Floors: footprint and holes as [x0, z0, x1, z1].
const floorAt = (top: number, r: Rect, holes: readonly Rect[], tag: string): MapBox[] => cut(r, holes).map(([x0, z0, x1, z1]) => B(x0, top - SLAB, z0, x1, top, z1, tag));

const { boxes: outer, bounds } = shell(R + 1, R + 1, TOP);

// One half of the building: the north room, the loft corner (north-east), the
// east reading room and the stair corner (south-east). The other half is this
// one turned round.
const HALF: MapBox[] = [
  // ── the hall's own walls ──
  ...courses(wallAlongX, -W, -H, [-W, W], [
    [-8.4, 1, -5, 3.2], // an arcade: over the desk
    [-3.8, 0, -0.6, 3.2],
    [0.6, 0, 3.8, 3.2],
    [5, 0, 8.4, 3.2],
    [2.6, M, 6.2, T], // gallery <-> balcony
    [-3.4, M, -0.6, T],
    [5.2, T, 9.2, TOP], // the high windows: out …
    [-2.4, T, 2.6, TOP], // … and in
  ]),
  ...courses(wallAlongZ, H, W, [-H, H], [
    [-7, 0, -3.6, 3.2], // hall <-> reading room, ground floor
    [7.2, 0, 9.6, 3.2],
    [0.6, 0, 3.8, 3.2],
    [2.6, M, 6.4, T],
    [-6.6, M, -3.4, T], // no balcony here: a drop
    [-1.8, M, 1, T],
  ]),
  B(-8.4, 0, -11.4, -5, 1, -9.6, 'desk'),
  // balcony: along the east wall and round to the south
  B(7.6, M - SLAB, -2.4, H, M, H, 'balcony'),
  B(-H, M - SLAB, 7.6, 7.6, M, H, 'balcony'),
  B(4.8, 0, -6.4, 6.4, 1.3, -2.6, 'catalog'),

  // ── north room: open to the roof, shelves, a gallery along the hall ──
  B(-W - 1, M - SLAB, -13.4, W + 1, M, -W, 'gallery'),
  B(-5.4, 0, -17, -4.2, 2.6, -13.4, 'shelf'),
  B(2.8, 0, -R, 4, 2.6, -15, 'shelf'),
  B(-R, 0, -R, R, RUG, -W, 'rug'),
  B(-8.2, 0, -R, 2.6, 3.2, -R + CASE, 'case'),
  B(4.2, 0, -R, W, 3.2, -R + CASE, 'case'),
  ...wallAlongZ(W, W + 1, [-R, 0, -W, M - SLAB], [[-17.9, 0, -15.2, 3], [-14.2, 0, -11.6, 3]], 'inner'),

  // ── loft corner (north-east) ──
  B(W + 1, M - SLAB, -14.6, R, M, -W - 1, 'upper'),
  B(12.8, 0, -17.2, 14.4, 1.2, -15.6, 'crate'),
  B(W + 1, 0, -R, R - CASE, 3.2, -R + CASE, 'case'),
  B(R - CASE, 0, -R, R, 3.2, -W - 1, 'case'),
  B(8, T - SLAB, -R, R, T, -W, 'loft'),
  B(2.6, T - SLAB, -13.4, 8, T, -W, 'loft'), // the way to the high windows
  B(-2.4, T - SLAB, -R, 2.6, T, -W, 'loft'), // where the leap comes in
  B(5.4, T - SLAB, -H, 9, T, -8.2, 'loft'), // … and the pulpit to jump from
  ...wallAlongX(-W - 1, -W, [W, 0, R, M - SLAB], [[15.4, 0, 18, 3], [11.8, 0, 14.4, 3]], 'inner'),
  ...wallAlongX(-W - 1, -W, [W, M - SLAB, R, T - SLAB], [[12, M, 15, 7]], 'inner'),

  // ── east reading room: two floors, a light well along the windows ──
  B(W, 0, -W, R, RUG, W, 'rug'),
  ...floorAt(M, [W, -W, R, W], [[15.4, 0.4, R, W]], 'upper'),
  B(13.2, 0, -1.6, 16.4, 2.2, -0.4, 'shelf'),
  ...steps('-z', -W, -3.4, 15.9, R, M, T, { maxRise: 0.5, tag: 'flight' }).slice(0, -1),
  B(12.2, M, -0.4, 14.6, M + 1.3, 0.8, 'shelf'),
  B(R - CASE, 0, -W, R, M - SLAB, 0.4, 'case'),
  B(R - CASE, 0, 0.6, R, 4, W, 'case'), // the map of the world, on the blue side
  B(14.6, 0, 1.6, 16, 1, 9.2, 'table'), // the long table, and what stands on it
  ...[2.8, 5.4, 8].map((z) => C(15.3, z, 0.24, 0.8, 1, 1.42, 'lamp')),
  ...wallAlongX(W, W + 1, [W, 0, R, TOP], [[12, 0, 14.6, 3], [16, 0, 18, 3], [12, M, 15.4, 7]], 'inner'),

  // ── stair corner (south-east) ──
  B(R - CASE, 0, W + 1, R, 3.2, 15.7, 'case'),
  B(15.05, 0, 15.7, R, M - SLAB, R, 'case'), // the corner under the gallery, no pocket to hide in
  ...steps('+x', 8.4, 16, 15.7, R, 0, M, { maxRise: 0.5, tag: 'stair' }).slice(0, -1),
  B(12, 0, 14.2, 13.8, 1.2, 15.7, 'crate'),
  B(W + 1, M - SLAB, W + 1, R, M, 13.4, 'gallery'),
  B(15.05, M - SLAB, 13.4, R, M, R, 'gallery'),
];

// In the corners, away from the hall: of the places tried, lives that began in
// a reading room or on a gallery ended within 3 s half again as often, and more.
const SPAWNS = symPoints(
  [
    spawnAt(17, 13.4), // stair corner, ground floor
    spawnAt(16.6, -16.4), // loft corner, ground floor
    spawnAt(17, 17.2, M), // behind the top of the stairs
    spawnAt(9.4, -16), // north room, by the corner
  ],
  'rot',
);

// Stone rings through the house, the old wooden flights further still; boards
// creak, carpet keeps quiet.
const FLOORS = { floor: 2, plinth: 2, stair: 2, flight: 3, balcony: 1.5, gallery: 1.5, rug: 1, upper: 1, loft: 1 };

export const LIBRARY: ArenaMap = {
  name: 'Overdue',
  bounds,
  boxes: [...outer, C(0, 0, 4.8, 4.8, 0, 5.4, 'tower'), C(0, 0, 3, 3, 5.4, TOP, 'tower'), C(0, 0, 6.2, 6.2, 0, 0.45, 'plinth'), ...sym(HALF, 'rot')],
  spawn: SPAWNS[0],
  spawns: SPAWNS,
  duel: [SPAWNS[0], SPAWNS[4]], // the two stair corners
  accent: 0xd8a24a,
  shots: [{ cx: 0, cz: 0, rx: 12.6, rz: 12.6, y: 5.5, a0: 0.77, span: 0.05, target: { x: -3, y: 5.6, z: -3.4 } }], // from a balcony corner: the clock, blue on the left, green on the right
  floors: FLOORS,
};
