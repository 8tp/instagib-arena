// The Plaza: a drive-in cinema at dusk. x runs east, z south; the screen stands in the north,
// one comes in through the gate in the south-west. Tags are "material.color", both looked up
// in world/looks/plaza.ts. HIDDEN boxes are steps under a slope that hub/scenery.ts draws,
// "shape." ones are baked like walls and drawn as what they really are (hub/rides.ts, hub/lot.ts).
//
// To cross the lot without touching the ground: transporter > bus > games hall > board in the
// west, car roofs > vans > snack bar in the middle, ramp > flatbed > box truck > car wash roof
// in the east. And round it: up the screen, down the slide, through the car wash, over the ramp.
import type { ArenaMap } from '../arena-map-data';
import type { Casino, HubPlaces, HubSeat } from '../hub/places';
import { CAST } from '../hub/plan';
import { HUB_NAME } from '../hub/protocol';
import * as Math from '../sim-math';
import type { AABB, Vec3 } from '../types';
import { B, C, carries, HIDDEN, pt, shell, SHAPED, slab, spawnAt, steps, type MapBox } from './kit';

const paint = (c: string) => `paint.${c}`;
const boards = (c = 'wood') => `boards.${c}`;
const stone = (c: string) => `stone.${c}`;
const clad = (c: string) => `clad.${c}`;
const shape = (c: string) => `${SHAPED}.${c}`;
const [NORTH, SOUTH, EAST, WEST] = [0, Math.PI, -Math.PI / 2, Math.PI / 2]; // which way somebody looks

const lift = (y: number, list: MapBox[]): MapBox[] => list.map((b) => ({ ...b, min: { ...b.min, y: b.min.y + y }, max: { ...b.max, y: b.max.y + y } }));
const post = (x: number, z: number, y0: number, y1: number, w = 0.3, c = 'ink') => C(x, z, w, w, y0, y1, paint(c));
const wheels = (x: number, z: number, w: number, at: number[]) => at.flatMap((d) => [-1, 1].map((k) => C(x + k * (w / 2 - 0.13), z + d, 0.26, 0.75, 0, 0.66, paint('tire'))));

// ── Cars ────────────────────────────────────────────────────────────────────
// What stands there, for whoever draws it (hub/rides.ts). `boxes`: what one bumps into.
export type Make = 'sedan' | 'fins' | 'bug' | 'tarp' | 'wreck' | 'van' | 'ices' | 'pickup';
export type Ride = { make: Make; x: number; y: number; z: number; nose: 1 | -1; color: string; open: boolean; lit: boolean; boxes: readonly MapBox[] };
const rides: Ride[] = [];
export const RIDES: readonly Ride[] = rides;
const ride = (make: Make, x: number, y: number, z: number, nose: 1 | -1, color: string, boxes: MapBox[], o: { open?: boolean; lit?: boolean } = {}): MapBox[] => {
  const placed = lift(y, boxes);
  rides.push({ make, x, y, z, nose, color, open: !!o.open, lit: !!o.lit, boxes: placed });
  return placed;
};
type Nose = '-z' | '+z';
// Its roof is 1.62 m up. `open`: the trunk stands open.
function carBoxes(x: number, z: number, nose: Nose, tag: string, open = false): MapBox[] {
  const k = nose === '-z' ? 1 : -1;
  const b = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => B(x + x0, y0, z + k * z0, x + x1, y1, z + k * z1, tag);
  return [
    b(-1, 0.35, -2.3, 1, 1, open ? 1.1 : 2.3),
    ...(open ? [b(-1, 0.35, 1.1, 1, 0.7, 2.3), b(-1, 1, 0.95, 1, 2.05, 1.12)] : []),
    b(-0.86, 1, -0.9, 0.86, 1.62, open ? 0.95 : 1.3),
    ...[-0.98, 0.72].flatMap((u) => [b(u, 0, -1.8, u + 0.26, 0.62, -1.1), b(u, 0, 1.1, u + 0.26, 0.62, 1.8)]),
  ];
}
const car = (x: number, z: number, nose: Nose, c: string, make: Make = 'sedan', o: { y?: number; open?: boolean; lit?: boolean } = {}): MapBox[] =>
  ride(make, x, o.y ?? 0, z, nose === '-z' ? -1 : 1, c, carBoxes(x, z, nose, shape(c), o.open), o);
const treads = (x: number, z: number, w: number, at: number[]) => wheels(x, z, w, at).map((b) => ({ ...b, tag: shape('tire') }));
const van = (x: number, z: number, c: string, o: { h?: number; y?: number; make?: Make; lit?: boolean } = {}): MapBox[] =>
  ride(o.make ?? 'van', x, o.y ?? 0, z, -1, c, [C(x, z, 2.1, 5, 0.35, o.h ?? 2.3, shape(c)), C(x, z - 2.9, 2, 0.9, 0.35, 1.15, shape(c)), ...treads(x, z, 2.1, [-1.7, 1.6])], o);
// Backed in: the bed looks at the screen.
const pickup = (x: number, z: number, c: string): MapBox[] => ride('pickup', x, 0, z, 1, c, [
  C(x, z + 1.9, 2, 1.4, 0.4, 1.05, shape(c)), C(x, z + 0.45, 2, 1.5, 0.4, 1.8, shape(c)), C(x, z - 1.5, 2, 2.4, 0.4, 0.75, shape(c)),
  ...[-1, 1].map((k) => C(x + k * 0.94, z - 1.5, 0.12, 2.4, 0.75, 1.1, shape(c))), ...treads(x, z, 2, [-1.6, 1.8]),
]);
// A lamp post with strings of light between it and the next (hub/lot.ts).
const pole = (x: number, z: number, h: number): MapBox => post(x, z, 0, h, 0.16);

// ── The screen ──────────────────────────────────────────────────────────────
// Two walls. Between them a shaft at the west end, and a room nobody mentions at the east.
const TOP = 24.4; // of the screen: one can walk along it
export const SCREEN = { at: pt(0, 14.2, -31.1), yaw: SOUTH, w: 40, h: 18.2, lens: pt(0, 5, 10.2) };
const screen: MapBox[] = [
  ...[-19.4, -6.6, 6.6, 19.4].flatMap((x) => [C(x, -31.4, 1.6, 1, 0, 5, paint('rust')), C(x, -35.6, 1.6, 1, 0, 5, paint('rust'))]),
  B(-21.4, 4.6, -31.8, 21.4, 24, -31.2, stone('paper')),
  // the back wall, with a way into the shaft and one into the room
  B(-21.4, 4.6, -36, -20, 24, -35.4, clad('rust')), B(-20, 15, -36, -16.4, 24, -35.4, clad('rust')), B(-20, 4.6, -36, -16.4, 11.6, -35.4, clad('rust')),
  B(-16.4, 4.6, -36, 1, 24, -35.4, clad('rust')), B(1, 12, -36, 4, 24, -35.4, clad('rust')), B(4, 4.6, -36, 21.4, 24, -35.4, clad('rust')),
  B(-21.4, 4.6, -35.4, -20.9, 24, -31.8, clad('rust')), B(20.9, 4.6, -35.4, 21.4, 24, -31.8, clad('rust')), B(-16, 4.6, -35.4, -15.5, 23, -31.8, clad('rust')),
  B(-20.9, 11.2, -35.4, -16, 11.6, -31.8, boards()), B(-15.5, 4.6, -35.4, 20.9, 5, -31.8, boards()),
  B(-21.4, 24, -31.8, -15.5, TOP, -30.8, boards()), B(-15.5, 24, -32.6, 24, TOP, -30.8, boards()), B(21.4, 24, -34.6, 24, TOP, -32.6, boards()),
  // the scaffold behind it, each deck a double jump above the last
  B(11, 6, -39.4, 21, 6.4, -36.2, boards()), B(-3, 8.6, -39.4, 6, 9, -36.2, boards()), B(-19, 11.2, -39.4, -8, 11.6, -36.2, boards()),
  ...[-18.6, -8.4, -2.6, 5.6, 11.4, 20.6].map((x, i) => post(x, -39.1, 0, i < 2 ? 11.2 : i < 4 ? 8.6 : 6, 0.25)),
];
// Under it: the three winners, and swings.
const PLINTHS = [0, -6, 6];
const stage: MapBox[] = [
  B(-10, 0, -30.4, 10, 0.6, -26.6, boards()), ...PLINTHS.map((x) => C(x, -28.4, 1.8, 1.8, 0.6, x ? 1.6 : 2.2, stone('pale'))),
  post(-18.4, -28.4, 0, 3, 0.2, 'red'), post(-12.4, -28.4, 0, 3, 0.2, 'red'), B(-18.4, 2.9, -28.5, -12.4, 3.1, -28.3, paint('red')),
  C(-16.6, -28.4, 0.8, 0.3, 0.6, 0.7, paint('ink')), C(-14.2, -28.4, 0.8, 0.3, 0.6, 0.7, paint('ink')),
];

// ── The slide ───────────────────────────────────────────────────────────────
// From the end of the screen into a paddling pool. A stair of boxes a quarter of a metre long
// that carry you (carry.ts): flat at first and slow, steep, and flat again.
export const SLIDE = { x: 22.7, w: 2.4, z0: -30.8, z1: -3.6, y1: 0.35, step: 0.25 };
const slideTops: number[] = [];
const slide: MapBox[] = (() => {
  const { x, w, z0, z1, y1, step } = SLIDE;
  const n = Math.round((z1 - z0) / step);
  const share = Array.from({ length: n }, (_, i) => Math.min(1, 0.2 + i / (n * 0.22), (n - i) / (n * 0.3)));
  const all = share.reduce((a, b) => a + b, 0);
  let y = TOP;
  const out = share.map((s, i) => {
    y -= ((TOP - y1) * s) / all;
    slideTops.push(y);
    return carries(B(x - w / 2, y - 0.6, z0 + i * step, x + w / 2, y, z0 + (i + 1) * step, HIDDEN), 0, 3 + 11 * Math.min(1, i / 36));
  });
  // its sides, in pieces of a metre
  for (let i = 0; i < n; i += 4) for (const k of [-1, 1]) {
    const last = Math.min(n, i + 4) - 1;
    out.push(B(x + (k * w) / 2, slideTops[last] - 0.6, z0 + i * step, x + k * (w / 2 + 0.16), slideTops[i] + 0.45, z0 + (last + 1) * step, HIDDEN));
  }
  return out;
})();
export const SLIDE_TOPS: readonly number[] = slideTops;
const pool = [B(19.9, 0, -4, 25.5, 0.35, -3.6, stone('ice')), B(19.9, 0, 1, 25.5, 0.9, 1.5, stone('ice')), B(19.9, 0, -3.6, 20.4, 0.45, 1, stone('ice')), B(25, 0, -3.6, 25.5, 0.45, 1, stone('ice'))];

// ── The games hall ──────────────────────────────────────────────────────────
// Low, open to the south (one looks into it from the gate) and round its corner to the lot.
// Every machine in the shape its window has (hub/hall.ts draws them round these boxes).
// Switched off, two shutters close it (hub/casino.ts) and nothing of it is seen.
export const HALL = { x0: -43, x1: -31.4, z0: -26.4, z1: -12.4, porch: -28.4, roof: 4.6 };
const SLOTS = [-23.9, -19.7, -15.5]; // the middles of the three pairs, along the west wall
export const TABLE = { x: -37.2, z: -20.4 };
const ROUND: readonly (readonly [number, number, number])[] = [[-1.85, 0.9, -1.12], [-1.09, 1.74, -0.56], [0, 2.05, 0], [1.09, 1.74, 0.56], [1.85, 0.9, 1.12]]; // round the table: x, z, which way
// The three slot machines, by their names in docs/casino.md: the calm one, the one with free spins, the wild one.
const MACHINES = ['popcorn', 'double', 'overcharge'];
const TALL: Record<string, number> = { popcorn: 2.1, double: 2.1, overcharge: 2.1, poker: 2.27, mines: 1.8 };
const cabinet = (game: string, x: number, z: number) => C(x, z, 1, 1.1, 0, TALL[game], shape('ink'));
// What is written over the machines, turned a little to whoever comes in. The slots' have room for a number, too.
const ASKEW = 0.44;
export const NAMES: readonly { game: string; x: number; y: number; z: number; yaw: number; w: number; h: number }[] = [
  ...SLOTS.map((z, k) => ({ game: MACHINES[k], x: -42, y: 3.1, z, yaw: EAST - ASKEW, w: 3, h: 1.2 })),
  { game: 'poker', x: -32.6, y: 3.1, z: -24.5, yaw: WEST + ASKEW, w: 2.5, h: 0.62 }, { game: 'mines', x: -32.2, y: 3.1, z: -21, yaw: WEST + ASKEW, w: 2.5, h: 0.62 },
];
const at = (game: string, x: number, z: number, yaw: number): HubSeat => ({ game, x, y: 0, z, yaw });
// Before a cabinet: its face is 0.75 m from the hips.
const before = (game: string, z: number, side: -1 | 1): HubSeat => {
  const x = side < 0 ? -40.95 : -33.45, face = x + side * 0.74;
  return { ...at(game, x, z, side < 0 ? WEST : EAST), screen: { x: face, y: 1.3, z, yaw: side < 0 ? EAST : WEST, w: 0.84, h: 0.62 }, lamp: pt(x + side * 1.25, TALL[game], z) };
};
const seats: HubSeat[] = [
  ...SLOTS.flatMap((z, k) => [before(MACHINES[k], z - 0.75, -1), before(MACHINES[k], z + 0.75, -1)]),
  before('poker', -25.1, 1), before('poker', -23.55, 1), before('mines', -22, 1), before('mines', -20.45, 1),
  ...ROUND.map(([x, z, yaw]) => ({ ...at('blackjack', TABLE.x + x, TABLE.z + z, yaw), lamp: pt(TABLE.x + x - Math.sin(yaw) * 0.95, 0.95, TABLE.z + z - Math.cos(yaw) * 0.95) })),
  ...[-1.5, 0, 1.5].map((d): HubSeat => ({ ...at('drop', TABLE.x + d, -23.5, NORTH), stand: true, lamp: pt(TABLE.x + d, 0.4, -25.4) })),
];
// 3 cm before the plate it is written on.
const field = ({ game, x, y, z, yaw }: (typeof NAMES)[number]) => ({ game, x: x - Math.sin(yaw) * 0.11, y: y - 0.23, z: z - Math.cos(yaw) * 0.11, yaw, w: 2.7, h: 0.62 });
const casino: Casino = {
  pots: NAMES.slice(0, 3).map(field),
  most: { x: -35.8, y: 9.6, z: -24.95, yaw: SOUTH, w: 12.2, h: 2.9 } /* over the word JACKPOT: under it the hall's front would hide it from the benches */,
  board: { x: TABLE.x, y: 2.1, z: -25.8, yaw: SOUTH, w: 5.2, h: 3.4 },
  dealer: { x: TABLE.x, y: 0, z: TABLE.z - 1.1, yaw: SOUTH },
  fountain: pt(-30.4, 14, -25.5),
  room: B(HALL.x0, 0, HALL.z0, HALL.x1, 4, HALL.z1),
  shutters: [B(HALL.x0, 0, HALL.z1 - 0.2, HALL.x1 - 0.3, 4, HALL.z1, clad('steel')), B(HALL.x1 - 0.3, 0, -19.4, HALL.x1, 4, HALL.z1 - 0.3, clad('steel'))],
};
export const HALL_WALLS: readonly MapBox[] = [
  B(HALL.x0, 0, HALL.z0, HALL.x0 + 0.3, 4, HALL.z1 - 0.2, clad('wine')), B(HALL.x0, 0, HALL.z0, HALL.x1, 4, HALL.z0 + 0.4, clad('wine')), B(HALL.x1 - 0.3, 0, HALL.z0 + 0.4, HALL.x1, 4, -19.4, clad('wine')),
];
export const HALL_ROOF = B(HALL.x0, 4, HALL.z0, HALL.porch, HALL.roof, HALL.z1, paint('ink'));
// On its roof: the largest jackpot, to be read from the gate.
export const BILLBOARD = B(-42.6, 5.2, -25.6, -29, 11.6, -25, stone('cream'));
export const HALL_THINGS: Record<string, MapBox[]> = { // whose light a machine takes
  ...Object.fromEntries(seats.filter((s) => s.screen).map((s) => [`${s.game} ${s.z}`, [cabinet(s.game, s.x + (s.yaw === WEST ? -1.25 : 1.25), s.z)]])),
  ...Object.fromEntries(NAMES.map((n) => [n.game, [n.yaw < 0 ? B(-42.7, 2.5, n.z - 1.4, -41.3, 3.7, n.z + 1.4, shape('ink')) : B(-33.2, 2.75, n.z - 1.2, -31.7, 3.45, n.z + 1.2, shape('ink'))]])),
  blackjack: [C(TABLE.x, TABLE.z - 0.1, 3, 0.8, 0.8, 0.95, shape('teal')), C(TABLE.x, TABLE.z + 0.55, 2.5, 0.5, 0.8, 0.95, shape('teal')), C(TABLE.x, TABLE.z + 1, 1.6, 0.4, 0.8, 0.95, shape('teal')), C(TABLE.x, TABLE.z + 0.2, 1.6, 0.8, 0, 0.8, shape('wine'))],
  drop: [B(TABLE.x - 2.7, 0.3, -26, TABLE.x + 2.7, 3.9, -25.85, shape('plum')), B(TABLE.x - 2.95, 0, -25.85, TABLE.x + 2.95, 0.4, -25.3, shape('teal'))],
};
const hall: MapBox[] = [
  ...HALL_WALLS, HALL_ROOF, BILLBOARD, ...Object.values(HALL_THINGS).flat(),
  post(HALL.x1 - 0.15, HALL.z1 - 0.15, 0, 4, 0.3, 'teal'), post(-28.7, HALL.z1 - 0.3, 0, 4, 0.3, 'teal'), post(-28.7, -19.2, 0, 4, 0.3, 'teal'),
  C(-30.4, -25.5, 1.8, 1.4, 12.1, 14, shape('red')), // a tub of popcorn on top of it all, and the jackpot's coins fly out of it
  B(-42.8, 11.6, -26, -28.8, 12.1, -25, paint('red')), ...[-41, -35.8, -30.6].map((x) => C(x, -25.3, 0.6, 0.5, HALL.roof, 5.2, paint('rust'))),
];

// ── West: the transporter and the bus ───────────────────────────────────────
// Up its back, over its upper deck, off its front, over the bus onto the hall. They stand
// along the wall, so that one looks past them into the hall.
export const HAUL = { x: -41.3, w: 3.2, foot: 24, top: 12, end: 4.8, y: 3.6 };
const transporter: MapBox[] = [
  ...steps('-z', HAUL.top, HAUL.foot, HAUL.x - 1.6, HAUL.x + 1.6, 0, HAUL.y, { maxRise: 0.45, tag: HIDDEN }),
  B(HAUL.x - 1.6, HAUL.y - 0.25, HAUL.end, HAUL.x + 1.6, HAUL.y, HAUL.top, boards('steel')), B(HAUL.x - 1.6, 0.8, HAUL.end, HAUL.x + 1.6, 1, HAUL.top, paint('ink')),
  ...[5.2, 11.6].flatMap((z) => [-1.5, 1.5].map((d) => post(HAUL.x + d, z, 1, HAUL.y - 0.25, 0.2))),
  ...car(HAUL.x, 8.4, '-z', 'teal', 'bug', { y: 0.7 }).slice(0, 2),
  ...wheels(HAUL.x, 8.4, 3.2, [-2.2, 2.2]), C(HAUL.x, 2.9, 2.8, 2.6, 0.5, 3, paint('red')), ...wheels(HAUL.x, 2.9, 2.8, [-0.6]),
];
const bus: MapBox[] = [
  B(HAUL.x - 1.3, 0.5, -8.4, HAUL.x + 1.3, 3, -1.2, paint('yellow')), B(HAUL.x - 1.2, 0.5, -9.7, HAUL.x + 1.2, 1.4, -8.4, paint('yellow')),
  ...wheels(HAUL.x, -5.2, 2.6, [-2.6, 2.6]),
];
// The way from the gate to the hall: lamps along it, and tables before the open front.
export const AVENUE = { x: -27.2, poles: [19, 9, -1] as const, hall: [-38.6, -1] as const };
const TABLES: readonly (readonly [number, number])[] = [[-36, -7.4], [-31, -5.6], [-35.4, -2]];
const avenue: MapBox[] = [
  ...AVENUE.poles.map((z) => pole(AVENUE.x, z, 5.2)), pole(AVENUE.hall[0], AVENUE.hall[1], 5.2),
  ...TABLES.flatMap(([x, z]) => [C(x, z, 1.8, 0.8, 0.7, 0.78, boards()), C(x, z, 0.3, 0.3, 0, 0.7, paint('ink')), ...[-1, 1].map((k) => C(x, z + k * 0.85, 1.8, 0.32, 0, 0.45, boards()))]),
];

// ── The middle: rows of cars ────────────────────────────────────────────────
// Every row stands on a low bank, as in any drive-in. Roofs 2 m up, 5 to 6 m from one another.
const ROW = 0.4;
export const BANKS = [-13, -3, 7].flatMap((z) => [{ x0: -25.4, x1: -8.2, z }, { x0: 8.2, x1: z === -13 ? 25 : 18.8, z }]);
const parked: [x: number, z: number, color: string, make: Make, lit?: boolean][] = [
  [-22, -13, 'olive', 'wreck'], [-16, -13, 'cream', 'fins', true], [-10.4, -13, 'teal', 'sedan'], [10, -13, 'yellow', 'bug', true], [21.6, -13, 'plum', 'sedan'],
  [-22, -3, 'blue', 'bug', true], [-10.4, -3, 'orange', 'fins', true], [10.4, -3, 'red', 'fins'], [16, -3, 'green', 'sedan', true],
  [-22, 7, 'cream', 'sedan', true], [-16.4, 7, 'plum', 'fins', true], [-11, 7, 'red', 'bug'], [11, 7, 'teal', 'tarp'], [16.6, 7, 'blue', 'sedan', true],
];
// Beside every car a post with a speaker and its small green lamp.
export const SPEAKERS: readonly Vec3[] = [...parked.map(([x, z]) => pt(x + 1.75, ROW, z - 0.7)), pt(-14.2, ROW, -3.9), pt(13.6, ROW, -13.9)];
const lot: MapBox[] = [
  ...BANKS.map((b) => slab(b.x0, b.z - 3.2, b.x1, b.z + 3.2, ROW, 'ground.bank', ROW)),
  ...parked.flatMap(([x, z, c, make, lit]) => car(x, z, '-z', c, make, { y: ROW, lit })), ...van(-16.2, -3, 'pink', { y: ROW, lit: true }), ...van(15.6, -13, 'cream', { y: ROW, h: 2.7, make: 'ices' }),
  ...SPEAKERS.map((p) => C(p.x, p.z, 0.1, 0.1, p.y, p.y + 1.15, paint('steel'))),
  ...pickup(-3.4, -5, 'red'), ...pickup(3.4, -6.4, 'blue'),
];
// Something to run up, `to` high at its end: steps, with a slope drawn over them.
export type Ramp = { x0: number; x1: number; foot: number; end: number; to: number };
export const RAMPS: readonly Ramp[] = [
  { x0: -1.7, x1: 1.7, foot: -11.4, end: -15.4, to: 1 }, // at the winners' stage
  { x0: 30.4, x1: 34.6, foot: 13.2, end: 17.8, to: 1.5 }, // out of the car wash, over the flatbed
  { x0: 26, x1: 30, foot: 38.4, end: 29.6, to: 2.4 }, // at the flatbed
];
const ramps = RAMPS.flatMap((r) => steps(r.end < r.foot ? '-z' : '+z', Math.min(r.end, r.foot), Math.max(r.end, r.foot), r.x0, r.x1, 0, r.to, { maxRise: 0.3, tag: HIDDEN }));

// ── The snack bar and the projector ─────────────────────────────────────────
// Its counter looks at the screen (hub/snacks.ts draws what is on it), and somebody stands behind
// it: 1.6 m from there to the roof, so nobody gets in.
export const SNACKS = { x: 7, z0: 4, z1: 13, back: 6.6, wall: 10.4, top: 0.9 };
export const SNACK_BOXES: readonly MapBox[] = [
  B(-7, 0, 4, 7, 0.9, 4.7, clad('salmon')), B(-7, 0, 4.7, -6.5, 0.9, 13, clad('salmon')), B(6.5, 0, 4.7, 7, 0.9, 13, clad('salmon')), B(-6.5, 0, 6.6, 6.5, 0.9, 13, clad('salmon')),
  B(-6.5, 0.9, 6.6, 6.5, 2.5, 6.9, stone('yellow')), B(-4.4, 0.9, 6.9, 4.4, 2.5, 10.4, stone('yellow')),
];
export const CUP = C(-5, 11.2, 1.8, 1.8, 3.2, 5.8, shape('teal'));
const snackBar: MapBox[] = [
  ...SNACK_BOXES, CUP, B(-7, 2.5, 4, 7, 3.2, 13, stone('cream')), ...[-6.6, -2.2, 2.2, 6.6].flatMap((x) => [post(x, 4.4, 0.9, 2.5, 0.3, 'cream'), post(x, 12.6, 0.9, 2.5, 0.5, 'cream')]),
  B(-2.2, 3.2, 10.4, 2.2, 5.6, 13, clad('sky')), B(-2.5, 5.6, 10.1, 2.5, 5.9, 13.3, paint('ink')),
  C(0, 4.8, 1.7, 1.5, 3.2, 4.9, clad('crate')), C(1.5, 4.8, 1.3, 1.3, 3.2, 4.05, clad('crate')), // whoever stands on it stands in the light
  ...steps('-x', 7, 11, 9.8, 12.6, 0, 3.2, { maxRise: 0.4, tag: boards() }),
  B(-6.9, 4.13, 4.43, -4.4, 4.25, 4.53, paint('ink')), post(-6.8, 4.48, 3.2, 4.13, 0.1), post(-4.5, 4.48, 3.2, 4.13, 0.1), // a railing to lean on
  B(-5.4, 0.35, 1, -2.4, 0.5, 1.5, boards()), C(-5.1, 1.25, 0.2, 0.4, 0, 0.35, paint('ink')), C(-2.7, 1.25, 0.2, 0.4, 0, 0.35, paint('ink')), // and a bench
];

// ── East: box truck, car wash, tank, flatbed ────────────────────────────────
const east: MapBox[] = [
  C(22.4, 8, 3, 7.4, 0.8, 3.7, stone('mustard')), C(22.4, 3.2, 3, 1.9, 0.5, 2.6, paint('ink')), ...wheels(22.4, 8, 3, [-3, 2]),
  // its floor pulls you through, from the pool's side, and out over the ramp
  B(29, 0, -12, 29.5, 4, 12, stone('ice')), B(35.5, 0, -12, 36, 4, 12, stone('ice')), B(28.4, 4, -12.6, 36.6, 4.6, 12.6, paint('teal')), B(29, 4.6, 11, 36, 6.4, 11.6, stone('cream')),
  carries(B(29.5, 0, -12.6, 35.5, 0.12, 12.6, 'belt'), 0, 12),
  // the tank: hollow, with a hole in its lid
  ...[26.4, 31.6].flatMap((x) => [post(x, -27.6, 0, 8.2, 0.6, 'rust'), post(x, -22.4, 0, 8.2, 0.6, 'rust')]), C(29, -25, 7, 7, 8.2, 8.6, boards()),
  B(27, 8.6, -27, 31, 12.4, -26.7, stone('ice')), B(27, 8.6, -23.3, 31, 12.4, -23, stone('ice')), B(27, 8.6, -26.7, 27.3, 12.4, -23.3, stone('ice')), B(30.7, 8.6, -26.7, 31, 12.4, -23.3, stone('ice')),
  B(27, 12.4, -27, 31, 12.6, -26, stone('ice')), B(27, 12.4, -24, 31, 12.6, -23, stone('ice')), B(27, 12.4, -26, 28, 12.6, -24, stone('ice')), B(30, 12.4, -26, 31, 12.6, -24, stone('ice')),
  // the flatbed with the music
  B(24, 0.9, 20.5, 34, 1.2, 25.5, boards()), B(20.6, 0.4, 21.3, 23.6, 3, 24.7, paint('blue')), C(25, 21.3, 1.4, 1.2, 1.2, 3.4, paint('ink')), C(25, 24.7, 1.4, 1.2, 1.2, 3.4, paint('ink')),
  ...[26, 32].flatMap((x) => [C(x, 21.1, 1.2, 0.5, 0, 0.9, paint('tire')), C(x, 24.9, 1.2, 0.5, 0, 0.9, paint('tire'))]),
  C(38.6, -33.4, 3, 3, 0, 2.6, clad('crate')), C(40.4, -29.6, 2, 2, 0, 1.3, clad('crate')), ...van(40.6, 32, 'teal', { lit: true }),
];

// ── The market: cars with open trunks either side of a lane ─────────────────
// Twelve spots. Whose car stands on one changes (hub/booths.ts draws them), what one bumps into doesn't.
const TAIL = 3.6; // m from the middle of a car to whoever looks into its trunk
const row = (z: number, nose: 1 | -1, from: number) => Array.from({ length: 6 }, (_, i) => ({ x: Math.round((from + i * 6.6) * 10) / 10, z, nose }));
export const SPOTS: readonly { x: number; z: number; nose: 1 | -1 }[] = [...row(21, -1, -19), ...row(34, 1, -15.7)];
const market: MapBox[] = SPOTS.flatMap(({ x, z, nose }) => carBoxes(x, z, nose === 1 ? '+z' : '-z', shape('cream'), true));
// Lamps in a zigzag over it.
export const LAMPS: readonly (readonly [x: number, z: number])[] = [[-9.1, 22], [4.1, 22], [17.3, 22], [-12.4, 33], [0.8, 33], [14, 33]];
market.push(...LAMPS.map(([x, z]) => pole(x, z, 5.8)));

// ── The gate ────────────────────────────────────────────────────────────────
// One arrives just outside it: the booth on the left, the last car of the market on the right,
// the sign overhead, and through it the screen.
export const GATE = { x0: -30.2, x1: -17, z: 31, y0: 5.3, y1: 7.3, booth: pt(-32.6, 0, 31.6) };
const gate: MapBox[] = [
  post(-29.8, GATE.z, 0, GATE.y0, 0.5, 'rust'), post(-17.4, GATE.z, 0, GATE.y0, 0.5, 'rust'), B(GATE.x0, GATE.y0, GATE.z - 0.4, GATE.x1, GATE.y1, GATE.z + 0.4, stone('cream')),
  C(GATE.booth.x, GATE.booth.z, 2.8, 2.6, 0, 1, clad('salmon')), C(GATE.booth.x, GATE.booth.z, 2.6, 2.4, 1, 2.2, shape('cream')), C(GATE.booth.x, GATE.booth.z, 2.8, 2.6, 2.2, 2.7, stone('cream')), C(GATE.booth.x, GATE.booth.z, 3.6, 3.4, 2.7, 2.95, paint('red')),
  // beside it a fence, and trees behind that
  B(-43, 0, 30.8, -34, 2.4, 31, clad('plum')), ...[[-41.4, 34.4], [-37.8, 36.4], [-41, 39.6], [-36.6, 41.4]].map(([x, z]) => C(x, z, 0.5, 0.5, 0, 2.2, shape('trunk'))),
];
export const TREES: readonly (readonly [x: number, z: number, h: number])[] = [[-41.4, 34.4, 9.5], [-37.8, 36.4, 11], [-41, 39.6, 12], [-36.6, 41.4, 10]];

// Who plays where: on two posts beside the way to the hall.
export const BOARD = { x: -35.6, z: 23.4, w: 4.6, y0: 1.1, y1: 3.6 };
gate.push(...[-1, 1].map((k) => post(BOARD.x + k * (BOARD.w / 2 - 0.2), BOARD.z, 0, BOARD.y0, 0.22, 'rust')), C(BOARD.x, BOARD.z, BOARD.w, 0.3, BOARD.y0, BOARD.y1, stone('cream')), C(BOARD.x, BOARD.z, BOARD.w + 0.3, 0.5, BOARD.y1, BOARD.y1 + 0.2, paint('red')));

// ── Strings of lamps ────────────────────────────────────────────────────────
// From post to post, `sag` deep in the middle: drawn by hub/lot.ts, lit by the look, mirrored in the puddles.
type P3 = readonly [x: number, y: number, z: number];
type Line = readonly [from: P3, to: P3, sag: number];
export const STRINGS: readonly Line[] = (() => {
  const [a, b, c, d, e, f] = LAMPS.map(([x, z]): P3 => [x, 5.7, z]);
  const [p, q, r] = AVENUE.poles.map((z): P3 => [AVENUE.x, 5.1, z]);
  const [house, patio]: [P3[], P3] = [[[-2.4, 5.9, 13.2], [2.4, 5.9, 13.2]], [AVENUE.hall[0], 5.1, AVENUE.hall[1]]];
  return [
    [house[0], a, 0.7], [house[1], b, 0.7], [house[1], c, 1.5], [a, d, 0.9], [a, e, 1], [b, e, 0.9], [b, f, 1], [c, f, 0.9], [d, [GATE.x1, 7.2, GATE.z], 0.5],
    [[GATE.x0 + 0.6, 7.2, GATE.z], p, 1.2], [p, q, 0.8], [q, r, 0.8], [r, [-28.6, 4.5, -12.3], 0.8], [r, patio, 1], [patio, [-42.6, 4.5, -12.3], 0.8], [patio, [-34, 4.5, -12.3], 0.9],
  ];
})();
export const strung = ([a, b, sag]: Line, t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
export const lampsOn = ([a, b]: Line): number => Math.max(3, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 1.25));

// ── Where things are ────────────────────────────────────────────────────────
const { boxes: walls, bounds } = shell(44, 44, 40);
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): AABB => ({ min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } });

export const PLAZA_PLACES: HubPlaces = {
  look: SCREEN.at,
  stalls: SPOTS.map(({ x, z, nose }) => ({ x, y: 0, z: z - nose * TAIL, yaw: nose === 1 ? NORTH : SOUTH })),
  statues: { weekly: { x: 0, y: 2.2, z: -28.4, yaw: SOUTH }, ranked: { x: -6, y: 1.6, z: -28.4, yaw: SOUTH }, kills: { x: 6, y: 1.6, z: -28.4, yaw: SOUTH } },
  board: { x: BOARD.x, y: (BOARD.y0 + BOARD.y1) / 2, z: BOARD.z + 0.16, yaw: SOUTH, w: BOARD.w - 0.3, h: BOARD.y1 - BOARD.y0 - 0.3 },
  // Snack bar, box truck, car wash, tank, scaffold, up the shaft, along the screen, down the slide.
  course: {
    start: box(3, 3.2, 5.6, 6.8, 5.4, 9),
    gates: [box(20.6, 3.7, 4.2, 24.2, 6.4, 11.8), box(25.4, 8.6, -28.6, 32.6, 13.6, -21.4), box(-19.2, 11.6, -39.6, -7.8, 15, -36), box(-21.6, TOP, -32.8, -9, 27.5, -30.6), box(21.3, TOP - 1, -31, 24.1, 27.5, -29)],
    finish: box(20.2, 0, -4, 25.2, 2.6, 1.2),
    medals: [60_000, 38_000, 27_000],
  },
  secrets: [
    { id: 'film', box: box(5, 5, -35.4, 20.9, 9, -31.8) }, // behind it, where it is brightest
    { id: 'tank', box: box(27.3, 8.6, -26.7, 30.7, 12.3, -23.3) },
    { id: 'last', box: box(-36.2, 0, -39.5, -33.8, 2.6, -31) }, // the car nobody drives
  ],
  seats,
  casino,
  residents: [
    { ...CAST.dusty, habit: 'sweep', at: pt(-8, 0, 15.4), yaw: EAST, path: [pt(-8, 0, 15.4), pt(0, 0, 16.6), pt(8, 0, 15.4)] },
    { ...CAST.earl, habit: 'tea', at: pt(4.6, 0, 3), yaw: 0.35 },
    { ...CAST.disco, habit: 'dance', at: pt(28, 1.2, 23), yaw: WEST },
    { ...CAST.moss, habit: 'rail', at: pt(-5.7, 3.2, 4.9), yaw: NORTH },
    { ...CAST.brick, habit: 'wall', at: pt(-31.1, 0, -20.6), yaw: EAST },
    { ...CAST.otis, habit: 'stroll', at: pt(-21, 0, 28.4), yaw: EAST, path: [pt(-21, 0, 28.4), pt(20, 0, 28.4), pt(20, 0, 26.6), pt(-21, 0, 26.6)] },
    { ...CAST.gus, habit: 'deal', at: pt(-1.1, 0, 5.5), yaw: NORTH },
    { ...CAST.flo, habit: 'deal', at: pt(TABLE.x, 0, TABLE.z - 1.1), yaw: SOUTH },
    { ...CAST.pip, habit: 'sit', at: pt(-4.3, 0, 1.1), yaw: NORTH },
  ],
};

// Everybody arrives before the gate, a few just inside.
const spawns: Vec3[] = [
  ...[-33, -31, -29, -27, -25, -23, -21].flatMap((x) => [34.6, 36.6, 38.6, 40.6].map((z) => spawnAt(x, z))),
  ...[-29, -27, -25, -23].flatMap((x) => [28.4, 26.4].map((z) => spawnAt(x, z))),
];

export const PLAZA: ArenaMap = {
  name: HUB_NAME,
  boxes: [...walls, ...screen, ...stage, ...slide, ...pool, ...hall, ...transporter, ...bus, ...avenue, ...lot, ...ramps, ...snackBar, ...east, ...market, ...gate, ...car(-35, -36, '-z', 'black', 'fins', { open: true })],
  spawn: spawnAt(-25, 38.6),
  spawns,
  bounds,
  openTop: true,
  hub: PLAZA_PLACES,
};
