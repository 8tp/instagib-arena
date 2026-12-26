// Look for the Plaza (id 'plaza'): a drive-in cinema when the sun has just gone. Asphalt and
// grass, painted cars, a cream screen with a rust-red back, warm lamps over the market.
import type { MapBox } from '../../maps/kit';
import { GATE, NAMES, PLAZA_PLACES, RIDES, STRINGS, strung, TABLE } from '../../maps/plaza';
import { R, bake, planksField, type SurfaceKind } from '../../textures';
import { downLight, mast, mastLamp, norm, prop, type Face, type Inlay, type LightDef, type SkyProp, type WorldTheme } from '../theme-kit';
import type { V3 } from '../lightmap';
import { DUSK } from './nuketown';

// Tags are "material.color" (maps/plaza.ts).
const MATERIAL: Record<string, SurfaceKind> = { shape: 'cover', paint: 'cover', boards: 'platform', stone: 'tower', clad: 'ceiling', ground: 'floor' };
export const PLAZA_COLOR: Record<string, number> = {
  trunk: 0x5a4438,
  cream: 0xe9dfca, ink: 0x3a3438, tire: 0x222226, red: 0xb8402f, rust: 0x8a4034, teal: 0x2f8f86, yellow: 0xe0ab38, mustard: 0xe8c56a, blue: 0x4a72a8, sky: 0x8fb2cf,
  pink: 0xcf8f86, salmon: 0xd98a70, orange: 0xd06a20, green: 0x4f8a5c, felt: 0x2f8a5c, olive: 0x7d6350, plum: 0x7a5f98, wine: 0x7c3440, black: 0x26242a,
  wood: 0xa87448, crate: 0xc89a5c, steel: 0x77727a, paper: 0xd8cfbd, pale: 0xb9ae9c, ice: 0xdbe4ea, bank: 0xb6b48c, weed: 0x5e7e3c,
};
const FENCE = 0x8a7a86;
const slotOf = (b: MapBox, k: SurfaceKind): SurfaceKind => (b.tag === 'perimeter' ? 'ceiling' : b.tag === 'belt' ? 'cover' : MATERIAL[b.tag?.split('.')[0] ?? ''] ?? k);
const tintOf = (b: MapBox): number | null => (b.tag === 'perimeter' ? FENCE : b.tag === 'belt' ? 0x4c6a78 : PLAZA_COLOR[b.tag?.split('.')[1] ?? ''] ?? null);

// Later ones lie over earlier ones, 2 mm each.
let coat = 0;
const inlay = (x0: number, z0: number, x1: number, z1: number, color: number): Inlay => ({ min: [x0, 0.002 * coat, z0], max: [x1, 0.002 * coat++, z1], color });
const GROUND: Inlay[] = [
  inlay(-43, -43, 43, -26, 0x3c4636), inlay(-43, -26, 43, 43, 0x5c555e), inlay(-23, 25.7, 21, 29.3, 0x7a6c62),
  inlay(-42.7, -26, -31.4, -12.4, 0x8a7488), // the hall's carpet: its pattern darkens it (hub/ground.ts)
  inlay(20.4, -3.6, 25, 1, 0x4fa4b4), // the pool
];

const SHINE: Record<string, number> = { popcorn: 0xffb060, double: 0xe0a0ff, overcharge: 0x70b8ff, poker: 0xff9440, mines: 0xa8e080 };
const WARM = 0xffc27a, LAMP = 0xffa850, SODIUM = 0xffb060, SCREEN = 0xa8c4e8;
const MASTS: [V3, Face][] = [[[44.4, 7, -4], '-x'], [[-44.4, 7, 26], '+x'], [[44.4, 7, 28], '-x'], [[-8, 7, 44.4], '-z'], [[20, 7, 44.4], '-z']];
const unseen = (l: LightDef): LightDef => ({ ...l, fixture: false });
const LIGHTS: LightDef[] = [
  ...MASTS.map(([at, f]) => mastLamp(at, f, SODIUM, 90, 26, { size: [0.9, 0.4], down: 1.1, angle: 1, radius: 0.4 })),
  // the screen's own light over the first rows
  ...([[0, 460, 52], [-10, 190, 44], [10, 190, 44]] as const).map(([x, intensity, range]): LightDef => ({ at: [x, 12, -31.1], face: '+z', size: [0.1, 0.1], color: SCREEN, intensity, range, out: 2, radius: 3, fixture: false })),
  // the snack bar
  ...[-4.5, 0, 4.5].flatMap((x) => [5, 12.2].map((z) => downLight([x, 2.5, z], WARM, 42, 10, { size: [2.6, 0.3], angle: 1.3 }))),
  // under every string of lamps, a pool each four metres or so
  ...STRINGS.flatMap((l) => {
    const n = Math.max(1, Math.round(Math.hypot(l[1][0] - l[0][0], l[1][2] - l[0][2]) / 4.4));
    return Array.from({ length: n }, (_, i) => unseen(downLight(strung(l, (i + 0.5) / n), LAMP, 34, 9.5, { angle: 1.4, out: 0.2 })));
  }),
  // headlights, and the little that comes from the other end
  ...RIDES.filter((r) => r.lit).flatMap((r): LightDef[] => [-0.7, 0.7].map((d) => ({ at: [r.x + d, r.y + 0.72, r.z + r.nose * 2.9], face: r.nose < 0 ? '-z' : '+z', size: [0.1, 0.1], color: 0xffdca0, intensity: 46, range: 9, out: 0.15, radius: 0.1, spot: { dir: norm([0, -0.16, r.nose]), angle: 0.55, penumbra: 0.6 }, fixture: false }))),
  ...RIDES.filter((r) => r.lit).map((r): LightDef => ({ at: [r.x, r.y + 0.65, r.z - r.nose * 2.75], face: r.nose < 0 ? '+z' : '-z', size: [0.1, 0.1], color: 0xff3a24, intensity: 5, range: 4, out: 0.2, radius: 0.5, fixture: false })),
  // in every open trunk
  ...RIDES.filter((r) => r.open).map((r) => unseen(downLight([r.x, r.y + 1.95, r.z - r.nose * 1.7], LAMP, 9, 4, { angle: 1.2, out: 0.05 }))),
  // the car wash, the flatbed, the gate
  ...[-8, 0, 8].map((z) => downLight([32.5, 4, z], 0xbfe8ff, 60, 9, { size: [3, 0.3], angle: 1.3 })), unseen(downLight([29, 6, 23], 0xff8a5a, 60, 11, { angle: 1.2 })), ...[-1, 1].flatMap((k) => [-27, -23.6, -20.2].map((x) => unseen(downLight([x, GATE.y0, GATE.z + k * 0.9], LAMP, 42, 10, { angle: 1.35, out: 0.1 })))),
  ...([['+z', 0, 1.7], ['-z', 0, -1.7], ['+x', 1.8, 0], ['-x', -1.8, 0]] as const).map(([face, dx, dz]): LightDef => ({ at: [GATE.booth.x + dx, 1.7, GATE.booth.z + dz], face, size: [0.1, 0.1], color: WARM, intensity: 9, range: 6, out: 0.1, radius: 0.5, fixture: false })),
  // the hall: every machine's own color, and little from above
  ...(PLAZA_PLACES.seats ?? []).filter((q) => q.screen).map((q): LightDef => ({ at: [q.screen!.x, 1.5, q.z], face: q.yaw > 0 ? '+x' : '-x', size: [0.1, 0.1], color: SHINE[q.game], intensity: 3, range: 6, out: 0.7, radius: 0.4, fixture: false })),
  ...NAMES.map((n) => unseen(downLight([n.x + (n.yaw < 0 ? 1.1 : -1.1), 3.5, n.z + 0.5], SHINE[n.game], n.game === 'popcorn' ? 4 : 8, 7, { angle: 1.35, out: 0.05 }))),
  ...[-1.9, 0, 1.9].map((d): LightDef => ({ at: [TABLE.x + d, 1.9, -25.8], face: '+z', size: [0.1, 0.1], color: 0xd880e0, intensity: 7, range: 8, out: 0.9, radius: 0.6, fixture: false })),
  ...[-1.05, 1.05].map((d) => unseen(downLight([TABLE.x + d, 2.5, TABLE.z - 0.1], 0xffc890, 6, 6, { angle: 1.25, out: 0.05 }))),
  ...[-40.3, -34.1].flatMap((x) => [-23, -18.5, -14].map((z) => unseen(downLight([x, 3.85, z], WARM, 11, 7.5, { angle: 1.35, out: 0.05 })))), ...[-17.6, -14].map((z) => unseen(downLight([-29.9, 3.85, z], WARM, 22, 7, { angle: 1.3, out: 0.05 }))),
  unseen(downLight([-35.8, 13.5, -22], WARM, 70, 13, { angle: 1.3 })), unseen(downLight([-35.6, 4.4, 24.4], WARM, 22, 6, { angle: 1.2 })),
];

// The country round it: flat, dark, with a few houses (its trees: hub/lot.ts).
const ring = (x: number, X: number, top: number, c: number): SkyProp[] => [prop(-X, top - 0.2, -X, X, top, -x, c), prop(-X, top - 0.2, x, X, top, X, c), prop(-X, top - 0.2, -x, -x, top, x, c), prop(x, top - 0.2, -x, X, top, x, c)];
// Somebody is at home: a window is a lamp outside that lights nothing.
type House = readonly [x: number, z: number, w: number, d: number, h: number, wall: number, face: Face, windows: readonly number[]];
const HOUSES: readonly House[] = [
  [-62, 30, 9, 13, 5.4, 0x7a6a80, '+x', [-4, -1.2, 3.8]], [-64, -16, 9, 12, 5.8, 0x8a6a62, '+x', [-3.4, 3]], [64, 18, 9, 14, 5.6, 0x6a7488, '-x', [-4.4, -1.4, 4]], [63, -22, 9, 11, 5.2, 0x7f7468, '-x', [-2.6, 2.8]],
  [-26, 63, 14, 9, 5.6, 0x6a7488, '-z', [-4.8, -1.6, 4.4]], [12, 64, 13, 9, 5.8, 0x8a6a62, '-z', [-4, 1.4, 4.2]], [-44, -66, 13, 9, 5.4, 0x7a6a80, '+z', [-3.6, 3.4]], [38, -68, 14, 9, 5.8, 0x7f7468, '+z', [-4.4, 1, 4.4]],
];
const houses = HOUSES.flatMap(([x, z, w, d, h, c]) => [
  prop(x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2, c), prop(x - w / 2 - 0.5, h, z - d / 2 - 0.5, x + w / 2 + 0.5, h + 0.5, z + d / 2 + 0.5, 0x3a3038),
  prop(x - w * 0.36, h + 0.5, z - d * 0.36, x + w * 0.36, h + 1.5, z + d * 0.36, 0x443840), prop(x - w * 0.18, h + 1.5, z - d * 0.18, x + w * 0.18, h + 2.4, z + d * 0.18, 0x4c4048), prop(x + w * 0.22, h + 0.5, z - 0.4, x + w * 0.22 + 0.9, h + 3.1, z + 0.5, 0x54403c),
]);
const windows = HOUSES.flatMap(([x, z, w, d, , , face, at]) => at.map((o, i): LightDef => {
  const side = face === '+x' || face === '-x', k = face[0] === '+' ? 1 : -1;
  return { at: side ? [x + (k * w) / 2, i % 2 ? 4 : 3.4, z + o] : [x + o, i % 2 ? 4 : 3.4, z + (k * d) / 2], face, size: [1.7, 1.3], color: i % 3 === 1 ? 0xffe0a8 : 0xffb868, intensity: 0, range: 1, kind: 'window', level: 0.55, free: true };
}));

export const PLAZA_LOOK: WorldTheme = {
  ...DUSK,
  id: 'plaza',
  textures: { ...DUSK.textures, platform: () => bake(planksField({ size: R, rows: 8, segs: 0, gap: 0.6, bevel: 1.2, depth: 1.4, grain: 0.35, tone: 0.05, seed: 46 }), { base: 0xc9ae90, seamDark: 0.74, toneNoise: 0.03, grain: 0.012, rough: { base: 0.76, seam: 0.1, centre: 0.03, blotch: 0.05, grain: 0.03 }, ao: 0.4, aoBlur: 3, seed: 47 }, 3.2) },
  slotFor: (_i, b, k) => slotOf(b, k),
  tintFor: (_i, b) => tintOf(b),
  inlays: GROUND,
  decor: [],
  lights: [...LIGHTS, ...windows],
  skyline: [
    ...ring(44, 420, -0.03, 0x3a4c36), ...ring(50, 57, -0.02, 0x37353f), ...MASTS.map(([a, f]) => mast(a, f)), ...houses,
  ],
  bake: { ...DUSK.bake, texel: 0.5, maxTexels: 260_000, ambientUp: 0x9a98c8, ambientDown: 0x7a6e88, ambient: 0.3, sky: { color: 0x7a88cc, intensity: 0.55 } },
  sun: { ...DUSK.sun, dir: norm([-0.72, 0.3, 0.6]), color: 0xd89a9a, intensity: 0.8 },
  hemi: { ...DUSK.hemi, sky: 0x8a94cc, intensity: 0.6 },
  fog: { color: 0x7a6488, near: 80, far: 340 },
  background: 0x3a3a68,
  exposure: 1.12,
  sky: { ...DUSK.sky, top: 0x1e2c62, mid: 0x6a5490, horizon: 0xe8906e, ground: 0x3c3450, sunGlow: 0.3 },
};
