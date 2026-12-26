// Look for Deep End: a tall old swimming hall on a bright afternoon. Timber
// roof with three long bays of glass, warm plaster over glazed teal tile, sand
// coloured decks, coral cabins. Everything warm and dry-looking is there to
// make the water the coolest, most saturated thing in the room; what the water
// does to the tiles is drawn by water/shade.ts.
import type { MapBox } from '../../maps/kit';
import { bake, panel, planksField, type Field } from '../../textures';
import { ROOF } from '../../water/shade';
import { FACE_NORMAL, defaultSlot, norm, type Decor, type Face, type Inlay, type LightDef, type WorldTheme } from '../theme-kit';

const tile = (c: number, m: number, n: number, seed: number, seamDark = 0.8, rough = 0.32) => () =>
  panel(c, m, { cols: n, rows: n, seamHalf: 0.7, bevel: 0.8, depth: 1, rivets: 'none', rough, seamDark, tone: 0.035, grain: 0.004, seed });

// planksField lays boards flat; stood on end they are changing-cabin cladding.
function upright(f: Field): Field {
  const turn = (a: Float32Array): Float32Array => {
    const n = Math.round(Math.sqrt(a.length));
    const o = new Float32Array(a.length);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) o[y * n + x] = a[x * n + y];
    return o;
  };
  const g: Field = { ...f, h: turn(f.h), seam: turn(f.seam), centre: turn(f.centre) };
  if (f.tone) g.tone = turn(f.tone);
  return g;
}

const TEXTURES: WorldTheme['textures'] = {
  floor: tile(0xc4e6e6, 2, 8, 11, 0.8),
  wall: tile(0xfcf1dd, 2, 4, 21, 0.93, 0.6),
  ceiling: () =>
    bake(
      planksField({ size: 256, rows: 6, segs: 1, gap: 0.8, bevel: 1.2, depth: 1.8, grain: 0.7, tone: 0.09, seed: 31 }),
      { base: 0xa8713f, seamDark: 0.4, toneNoise: 0.05, grain: 0.02, rough: { base: 0.72, seam: 0.1, centre: 0.03, blotch: 0.05, grain: 0.03 }, ao: 0.6, aoBlur: 3, seed: 33 },
      3,
    ),
  platform: tile(0xe3d6bf, 2, 5, 41, 0.84, 0.5),
  cover: () =>
    bake(
      upright(planksField({ size: 256, rows: 8, segs: 0, gap: 0.5, bevel: 1.4, depth: 1.2, grain: 0.25, tone: 0.025, seed: 51 })),
      { base: 0xf2efe8, seamDark: 0.68, toneNoise: 0.02, grain: 0.008, rough: { base: 0.42, seam: 0.2, centre: 0.03, blotch: 0.05, grain: 0.02 }, ao: 0.5, aoBlur: 2, seed: 52 },
      1.6,
    ),
  tower: tile(0xf0efe8, 2, 8, 61, 0.82),
};

const CORAL = 0xe9694a;
const SUN = 0xf2bb3a;
const TEAL = 0x5fb9c6;
const TIMBER = 0xc98f55;
const TINT: Record<string, number> = {
  cabin: CORAL, locker: SUN, stand: TIMBER, step: SUN, board: 0xf6f3ea, tower: 0xf4f1ea, gantry: SUN, bulkhead: 0xf6f3ea,
  float: SUN, screen: TEAL, rail: CORAL, column: 0xffffff,
};
const SLOT: Record<string, 'platform' | 'cover' | 'tower' | 'floor'> = {
  basin: 'floor', shallow: 'floor', wellstep: 'floor', poolstep: 'floor', deck: 'platform', cabin: 'cover', locker: 'cover', stand: 'cover', step: 'cover',
  board: 'cover', tower: 'tower', gantry: 'cover', bulkhead: 'cover', float: 'cover', screen: 'cover', rail: 'cover', column: 'tower',
};

const WARM = 0xffd6a0;
const POOL = 0xa8f2f2;
const window_ = (x: number, z: number, face: '+z' | '-z'): LightDef => ({ at: [x, 15.5, z], face, size: [5.2, 9], color: 0xdcf0fa, intensity: 0, range: 1, kind: 'window', level: 1.7 });
const spill = (x: number, z: number, face: '+z' | '-z'): LightDef => ({
  at: [x, 15.5, z], face, size: [0.1, 0.1], color: 0xe6f2f6, intensity: 520, range: 44, out: 0.8, radius: 0.35, fixture: false,
  spot: { dir: norm([0, -0.7, FACE_NORMAL[face][2]]), angle: 1.45, penumbra: 1 },
});
const bulb = (x: number, z: number, face: '+z' | '-z'): LightDef => ({
  at: [x, 9.95, z], face, size: [0.7, 0.35], color: 0xffe2bd, intensity: 38, range: 15, out: 0.9, radius: 0.3, level: 1.05,
  spot: { dir: norm([0, -1, FACE_NORMAL[face][2] * 0.4]), angle: 1.3, penumbra: 0.5 },
});
const tunnel = (x: number, z: number): LightDef => ({
  at: [x, 5.4, z], face: '-y', size: [2.4, 0.22], color: POOL, intensity: 34, range: 11, out: 0.3, radius: 0.4, kind: 'strip', level: 0.7,
  spot: { dir: [0, -1, 0], angle: 1.3, penumbra: 0.7 },
});
const porthole = (at: [number, number, number], face: '+x' | '-x' | '+z' | '-z'): LightDef => ({
  at, face, size: [0.6, 0.6], color: POOL, intensity: 12, range: 11, out: 0.45, radius: 0.3, level: 1.1,
});
const glass = (z: number): LightDef => ({ at: [0, ROOF.y, z], face: '-y', size: [ROOF.x * 2, ROOF.half * 2], color: 0xcdeaf6, intensity: 0, range: 1, kind: 'strip', level: 0.92 });

const xs = [-18, -9, 0, 9, 18];
const LIGHTS: LightDef[] = [
  ...ROOF.bays.map(glass),
  ...xs.flatMap((x) => [window_(x, -21, '+z'), window_(x, 21, '-z')]),
  ...[-18, 0, 18].flatMap((x) => [spill(x, -21, '+z'), spill(x, 21, '-z')]),
  ...[-13.5, -4.5, 4.5, 13.5, 22].flatMap((x) => [bulb(x, -21, '+z'), bulb(x, 21, '-z')]),
  // washing up over the mosaic and the boards
  ...[-14, -5, 5, 14].map((z): LightDef => ({
    at: [27, 9.55, z], face: '-x', size: [1.1, 0.16], color: WARM, intensity: 62, range: 17, out: 1.5, radius: 0.4, level: 1,
    spot: { dir: norm([0.3, 1, 0]), angle: 1.25, penumbra: 1 },
  })),
  ...[-9, 0, 9].map((z): LightDef => ({
    at: [-27, 13.2, z], face: '+x', size: [1.1, 0.16], color: WARM, intensity: 58, range: 16, out: 1.5, radius: 0.4, level: 1,
    spot: { dir: norm([-0.3, 1, 0]), angle: 1.25, penumbra: 1 },
  })),
  ...[-10, -3, 11.5].flatMap((x) => [tunnel(x, 12.75), tunnel(x, -12.75)]),
  ...[7, 11.5].flatMap((x) => [porthole([x, 1, 5.5], '-z'), porthole([x, 1, -5.5], '+z')]),
];

// ── on the walls ──────────────────────────────────────────────────────────
const DECOR: Decor[] = [];
const hang = (face: Face, plane: number, u: number, y: number, w: number, h: number, color: number, d = 0.04, fine = false) =>
  DECOR.push({ face, at: face[1] === 'x' ? [plane, y, u] : [u, y, plane], size: [w, h], color, d, fine });

// Behind the dive tower: a sun coming up out of the water, in 0.6 m mosaic.
{
  const T = 0.6;
  const RINGS: Array<[number, number]> = [[3.4, 0xf7d98c], [5.4, 0xf3bd7e], [7.6, 0xeba07c], [9.9, 0xe3b9a0], [12.4, 0xeed9bd]];
  const WAVES = [0x4f9fb0, 0x79bcc6, 0xa6d5d6];
  for (let row = 0; row < 22; row++) {
    const y = 9.75 + (row + 0.5) * T;
    const cells: number[] = [];
    for (let i = 0; i < 70; i++) {
      const z = -21 + (i + 0.5) * T;
      const crest = 9.75 + 1.75 + Math.sin(z * 0.75) * 0.62 + Math.sin(z * 0.31 + 2) * 0.4;
      const r = Math.hypot(z, y - 11.2);
      const under = Math.floor((crest - y) / T);
      cells.push(y < crest ? WAVES[Math.min(2, 2 - Math.min(2, under))] : (RINGS.find(([R]) => r < R)?.[1] ?? -1));
    }
    for (let a = 0, b; a < 70; a = b) {
      for (b = a + 1; b < 70 && cells[b] === cells[a]; b++);
      if (cells[a] >= 0) hang('-x', 27, -21 + ((a + b) / 2) * T, y, (b - a) * T, T, cells[a]);
    }
  }
}

// Over the stands: timber boards and the pool clock.
hang('+x', -27, 0, 19.4, 30, 11.6, 0xd2a06a, 0.05);
for (const z of [-10, -5, 0, 5, 10]) hang('+x', -27, z, 19.4, 0.28, 11.6, 0x9a6a3e, 0.09, true);
{
  const R = 2.5;
  const n = 14;
  for (let i = 0; i < n; i++) {
    const v = -R + ((i + 0.5) / n) * 2 * R;
    const w = 2 * Math.sqrt(R * R - v * v);
    hang('+x', -27, 0, 19.6 + v, w + 0.5, (2 * R) / n + 0.02, 0x2b5560, 0.1);
    if (Math.abs(v) < R - 0.35) hang('+x', -27, 0, 19.6 + v, w - 0.12, (2 * R) / n + 0.02, 0xfaf5ea, 0.115);
  }
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    hang('+x', -27, Math.sin(a) * 1.95, 19.6 + Math.cos(a) * 1.95, 0.16, 0.16, k % 3 ? 0x2b5560 : CORAL, 0.13);
  }
  hang('+x', -27, 0, 20.2, 0.14, 1.4, 0x2b5560, 0.14); // hands: ten to …
  for (let k = 0; k < 6; k++) hang('+x', -27, -0.12 - k * 0.15, 19.66 + k * 0.1, 0.17, 0.12, 0x2b5560, 0.14);
}

const TOWELS = [0xe9694a, 0xf6f1e4, 0x3f9fae, 0xf2bb3a, 0xf6f1e4, 0xd9826a, 0x6fb7a8];
for (const s of [1, -1]) {
  const face: Face = s > 0 ? '-z' : '+z';
  const wall = s * 21;
  // timber posts between the tall windows
  for (const x of [-22.5, -13.5, -4.5, 4.5, 13.5, 22.5]) hang(face, wall, x, 17.9, 1.1, 15.9, 0xd2a06a, 0.12);
  hang(face, wall, 0, 10.55, 54, 0.35, 0xc08a54, 0.13);
  // pegs and towels behind the cabins
  for (const [x0, x1] of [[-14.6, -3.4], [9.8, 17.8]]) {
    hang(face, wall, (x0 + x1) / 2, 8.55, x1 - x0, 0.22, 0xb98250, 0.07);
    for (let x = x0 + 0.7, k = s > 0 ? 0 : 3; x < x1 - 0.4; x += 1.12, k++) {
      if (k % 5 === 4) continue; // somebody is using theirs
      const h = 1.05 + ((k * 7) % 3) * 0.14;
      hang(face, wall, x, 8.45 - h / 2, 0.7, h, TOWELS[k % TOWELS.length], 0.1);
      hang(face, wall, x, 8.45 - h + 0.2, 0.7, 0.09, TOWELS[(k + 2) % TOWELS.length], 0.115, true);
    }
  }
  // lifebuoys
  for (const x of [5, -20.5]) {
    for (let k = 0; k < 16; k++) {
      const a = ((k + 0.5) / 16) * Math.PI * 2;
      hang(face, wall, x + Math.cos(a) * 0.52, 8.1 + Math.sin(a) * 0.52, 0.27, 0.27, Math.floor(k / 2) % 2 ? 0xf8f4ea : CORAL, 0.1 + (k % 2) * 0.012);
    }
  }
}
// The columns wear the wall's teal as high as the wall does.
for (const x of [-12.5, 10.5]) {
  for (const z of [-9.2, 9.2]) {
    for (const [face, plane, u] of [['+x', x + 0.7, z], ['-x', x - 0.7, z], ['+z', z + 0.7, x], ['-z', z - 0.7, x]] as Array<[Face, number, number]>) {
      hang(face, plane, u, 7.7, 1.4, 3.4, 0x74bccb, 0.02);
      hang(face, plane, u, 9.5, 1.48, 0.22, 0xf0c063, 0.04);
    }
  }
}

const TILE_LINE = 0x1f7f8c;
const INLAYS: Inlay[] = [
  // the pool's edge: a dark nosing round the basin and the two notches
  { min: [-15.45, 6, -8], max: [-15.05, 6, 8], color: TILE_LINE },
  { min: [15.05, 6, -8], max: [15.45, 6, 8], color: TILE_LINE },
  ...[1, -1].flatMap((s): Inlay[] => {
    const z = (a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a]);
    const [z0, z1] = z(8.05, 8.45);
    const [n0, n1] = z(11, 21);
    return [
      { min: [-15.45, 6, z0], max: [2, 6, z1], color: TILE_LINE },
      { min: [8, 6, z0], max: [15.45, 6, z1], color: TILE_LINE },
      { min: [1.55, 6, n0], max: [1.95, 6, n1], color: TILE_LINE },
      { min: [8.05, 6, n0], max: [8.45, 6, n1], color: TILE_LINE },
    ];
  }),
  // the Dive: take-off and landing
  { min: [-5.45, 10.8, -1.3], max: [-5, 10.8, 1.3], color: 0xc9a227, hazard: true },
  { min: [5, 9.6, -1.6], max: [5.45, 9.6, 1.6], color: 0xc9a227, hazard: true },
];

export const POOL_HALL: WorldTheme = {
  id: 'pool',
  textures: TEXTURES,
  openSky: false,
  slots: {
    floor: { metalness: 0, normalScale: 0.35, ao: 0.6 },
    ceiling: { metalness: 0, normalScale: 0.6, ao: 0.5 },
    wall: { metalness: 0, normalScale: 0.3, ao: 0.4 },
    cover: { metalness: 0, normalScale: 0.4, ao: 0.6 },
    platform: { metalness: 0, normalScale: 0.35, ao: 0.5 },
    tower: { metalness: 0, normalScale: 0.35, ao: 0.5 },
  },
  wainscot: { color: 0x7fc4d6, y: 9.4 },
  slotFor: (i, b: MapBox, k) => (i === 0 ? 'floor' : (b.tag && SLOT[b.tag]) || defaultSlot(i, b, k)),
  tintFor: (_i, b: MapBox) => (b.tag ? TINT[b.tag] ?? null : null),
  trim: null,
  dress: { slot: 'cover', tint: 0xf4efe4, bright: 1, edges: { h: 0.12, d: 0.035, only: 'cover' }, beams: { spacing: 5.5, w: 0.5, d: 0.15 } },
  inlays: INLAYS,
  decor: DECOR,
  lights: LIGHTS,
  bake: {
    ambientUp: 0xffe8c6, ambientDown: 0xeed9b8, ambient: 0.56, sky: null,
    ao: { radius: 2.2, strength: 0.6 }, sunShadow: true, sunIgnorePerimeter: true, sunIgnoreCeiling: true, texel: 0.4, maxTexels: 170_000,
  },
  // High enough that the roof glass lands on the pool.
  sun: { dir: norm([0.34, 1, 0.12]), color: 0xffe6bc, intensity: 2.5, mapScale: 1.05 },
  hemi: { sky: 0xfff0dc, ground: 0xcfe0da, intensity: 0.75, mapScale: 0.22 },
  fill: { dir: norm([-0.6, 0.35, -0.5]), color: 0xcfe6f2, intensity: 0.5, mapScale: 0.25 },
  env: { intensity: 0.4, mapScale: 0.5 },
  worldSaturation: 1,
  satCap: 0.8,
  exposure: 1.0,
  fog: { color: 0xcfc8b8, near: 90, far: 420 },
  background: 0x6b5138,
  sky: { mode: 'interior', top: 0x6b5138, horizon: 0x6b5138 },
};
