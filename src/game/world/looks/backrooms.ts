// Look for Backrooms: an office with nobody in it, yellow all the way through,
// and under its carpet white tiled rooms full of still, blue-green water.
// Upstairs the light is a grid of tubes that hum; downstairs it comes from
// nowhere at all. Drawn from the shared internet idea only (the 2019 photo,
// "Level 0", "the Poolrooms").
import { BACKROOMS, CRAWL, PIT, TILES } from '../../maps/backrooms';
import type { MapBox } from '../../maps/kit';
import { bake, flatField, hash, newField, noiseField, panel, panelField, type Field } from '../../textures';
import { norm, type Decor, type Face, type FaceInfo, type FaceLook, type Inlay, type LightDef, type RoomsLook, type WorldTheme } from '../theme-kit';

const UNDER = 7.4;
const CARPET = 8.2;
const Y = CARPET;
const SOFFIT = 11.6;
const CEIL = 15.2;

// ── surfaces ────────────────────────────────────────────────────────────────
// Wallpaper: pale stripes with a chain of arrowheads up the darker ones,
// printed cheaply, a little out of register. 3.2 m to the repeat.
function wallpaper(): Field {
  const size = 512;
  const f = newField(size);
  const tone = (f.tone = new Float32Array(size * size));
  const mix = (f.mix = new Float32Array(size * size));
  const wob = noiseField(size, 64, 71);
  const fine = noiseField(size, 3, 72);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const s = x % 32; // 0.2 m
      const band = s < 15 ? 1 : 0;
      const line = s === 16 || s === 31 ? 1 : 0;
      // arrowheads, one every 0.15 m
      const u = Math.abs(s - 23.5);
      const v = ((y + (x >> 5) * 8) % 24) - 12;
      const arrow = Math.abs(v + u * 1.1 - 3) < 1.5 && u < 6 ? 1 : 0;
      mix[i] = band ? 0 : 0.4 + arrow * 0.6;
      tone[i] = (band ? 0.012 : 0) - line * 0.035 + (fine[i] - 0.5) * 0.04;
      f.h[i] = (wob[i] - 0.5) * 0.5 + (fine[i] - 0.5) * 0.35 + arrow * 0.25;
      f.centre[i] = wob[i];
    }
  }
  return f;
}

// Short, matted pile: no weave left to see, only direction and wear.
function pile(): Field {
  const size = 256;
  const f = newField(size);
  const tone = (f.tone = new Float32Array(size * size));
  const a = noiseField(size, 3, 81);
  const b = noiseField(size, 8, 82);
  const c = noiseField(size, 64, 83);
  for (let i = 0; i < size * size; i++) {
    const n = hash(i % size, (i / size) | 0, 84) - 0.5;
    f.h[i] = (a[i] - 0.5) * 1.6 + (b[i] - 0.5) * 1.1 + n * 0.8;
    f.centre[i] = 0;
    tone[i] = (a[i] - 0.5) * 0.2 + (b[i] - 0.5) * 0.12 + (c[i] - 0.5) * 0.08 + n * 0.08;
  }
  return f;
}

// Ceiling tiles, 0.6 m, in a pale metal grid; pitted like old mineral board.
function tilesField(): Field {
  const size = 512;
  const f = panelField({ size, cols: 4, rows: 4, seamHalf: 2.6, bevel: 1.6, depth: -1.6, rivets: 'none', wobble: 0.3, seed: 91 });
  const tone = (f.tone = new Float32Array(size * size));
  const pits = noiseField(size, 4, 92);
  const each = (x: number, y: number) => (hash((x / 128) | 0, (y / 128) | 0, 93) - 0.5) * 0.05;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (f.seam[i] > 0.5) continue;
      const pit = pits[i] > 0.74 ? 1 : 0;
      tone[i] = each(x, y) - pit * 0.16;
      f.h[i] -= pit * 0.7;
    }
  }
  return f;
}

const pool = (seed: number, base: number) => () =>
  panel(base, 2, { cols: 10, rows: 10, seamHalf: 0.8, bevel: 0.9, depth: 1, rivets: 'none', rough: 0.24, seamDark: 0.9, tone: 0.035, grain: 0.004, seed });

const TEXTURES: WorldTheme['textures'] = {
  wall: () =>
    bake(wallpaper(), {
      base: 0xdcc572, base2: 0xcfb562, seamDark: 1, toneNoise: 0.05, grain: 0.02,
      stain: { color: 0xb09048, amount: 0.3, cell: 100, bias: 0.64, rough: 0.05, seed: 73 },
      rough: { base: 0.88, seam: 0, centre: 0, blotch: 0.04, grain: 0.02 }, ao: 0.2, aoBlur: 3, seed: 74,
    }, 3.2),
  platform: () =>
    bake(pile(), {
      base: 0xb49c62, seamDark: 1, toneNoise: 0.06, grain: 0.04,
      stain: { color: 0x7d6a3d, amount: 0.4, cell: 70, bias: 0.6, rough: -0.1, seed: 85 },
      rough: { base: 0.98, seam: 0, centre: 0, blotch: 0.02, grain: 0.02 }, ao: 0.5, aoBlur: 2, normalStrength: 0.8, seed: 86,
    }, 2.6),
  ceiling: () =>
    bake(tilesField(), {
      base: 0xe4dcb8, seamDark: 0.84, toneNoise: 0.02, grain: 0.02,
      stain: { color: 0xb7965a, amount: 0.5, cell: 110, bias: 0.72, rough: 0.05, seed: 94 },
      rough: { base: 0.94, seam: -0.3, centre: 0, blotch: 0.02, grain: 0.02 }, ao: 0.4, aoBlur: 3, seed: 95,
    }, 2.4),
  floor: pool(61, 0xeaf3f0),
  tower: pool(62, 0xf1f4f0),
  cover: () =>
    bake(flatField({ size: 128, wobble: 0.5, seed: 65 }), {
      base: 0xf0ece2, seamDark: 1, toneNoise: 0.03, grain: 0.015,
      rough: { base: 0.7, seam: 0, centre: 0.05, blotch: 0.05, grain: 0.02 }, ao: 0.2, aoBlur: 3, seed: 66,
    }, 3),
};

// ── which face wears what ───────────────────────────────────────────────────
const DARK = 0x7d6c50; // over the ceiling: dust and old timber, never as black as a door
const END = 1.7;
const EDGE = 0x8c7449; // cut floor: ply and glue under the carpet
const WOOD = 0x9b7a4c;
const SLOT: Record<string, 'wall' | 'platform' | 'ceiling' | 'floor' | 'tower' | 'cover'> = {
  floor: 'floor', poolfloor: 'floor', pooldeck: 'floor', cap: 'cover', roof: 'cover', poolwall: 'tower', poolscreen: 'tower', poolcolumn: 'tower', poolstep: 'floor',
  carpet: 'platform', island: 'tower', stair: 'floor', tiles: 'ceiling', wall: 'wall', wrong: 'wall', pillar: 'wall', half: 'wall', counter: 'cover', desk: 'cover',
};

function faceLook(b: MapBox, f: FaceInfo): FaceLook | null {
  const top = f.axis === 1 && f.sign > 0;
  const under = f.axis === 1 && f.sign < 0;
  switch (b.tag) {
    case 'carpet':
      return top ? { slot: 'platform' } : under ? { slot: 'tower' } : { slot: 'cover', tint: EDGE };
    case 'island':
      return top ? { slot: 'platform' } : null;
    case 'stair':
      return b.max.y < 4.6 ? null : top ? { slot: 'platform' } : { slot: 'cover', tint: EDGE };
    case 'tiles':
      return under ? null : { slot: 'cover', tint: DARK };
    case 'cap':
    case 'roof':
      return { slot: 'cover', tint: DARK };
    case 'wrong': // hung sideways, from another roll
      return under ? { slot: 'ceiling' } : { slot: 'wall', turn: true, tint: 0xf2dfe0 };
    case 'wall':
    case 'pillar':
    case 'half':
      return under ? { slot: 'ceiling' } : top ? { slot: 'cover', tint: b.tag === 'half' ? WOOD : DARK } : null;
    default:
      return null;
  }
}
const TINT: Record<string, number> = { counter: WOOD, desk: 0x7f8f86 };

// ── light ───────────────────────────────────────────────────────────────────
const TUBE = 0xfff3c8;
type R4 = readonly [number, number, number, number];
const hits = (r: R4, x: number, z: number, hx: number, hz: number) => x + hx > r[0] && x - hx < r[2] && z + hz > r[1] && z - hz < r[3];
const solidsAt = (y: number) => BACKROOMS.boxes.filter((b) => b.tag !== 'tiles' && b.min.y < y - 0.05 && b.max.y > y - 0.05).map((b): R4 => [b.min.x, b.min.z, b.max.x, b.max.z]);

export type Troffer = { x: number; y: number; z: number; w: number; d: number; on: boolean };
// One lamp every 7.2 x 4.8 m where the ceiling allows it; a few are dead.
export const TROFFERS: readonly Troffer[] = (() => {
  const high = [...solidsAt(CEIL), ...TILES];
  const out: Troffer[] = [];
  for (let i = -3; i <= 3; i++) {
    for (let k = -4; k <= 3; k++) {
      const z = k * 4.8 + 2.4;
      const x = [0, 1.8, -1.8, 3, -3].map((d) => i * 7.2 + d).find((q) => Math.abs(q) < 23.6 && !high.some((r) => hits(r, q, z, 1.35, 0.75)));
      if (x === undefined) continue;
      out.push({ x, y: CEIL, z, w: 2.4, d: 1.2, on: hash(i + 9, k + 9, 5) > 0.14 });
    }
  }
  for (const [x, z] of [[-4.5, -15], [0, -18.6], [0, -11.7], [4.8, -15]]) out.push({ x, y: SOFFIT, z, w: 1.2, d: 1.2, on: true });
  return out;
})();

const LIGHTS: LightDef[] = TROFFERS.map((t): LightDef => ({
  at: [t.x, t.y, t.z], face: '-y', size: [t.w - 0.12, t.d - 0.12], kind: 'strip', out: 0.25, radius: 0.5,
  color: t.on ? TUBE : 0x9d937a, level: t.on ? 0.74 : 0.1,
  intensity: !t.on ? 0 : t.y > 12 ? 46 : 12, range: t.y > 12 ? 17 : 9,
  spot: { dir: [0, -1, 0], angle: 1.5, penumbra: 0.9 },
}));

// Downstairs nobody ever finds the lamps. Middles are a little brighter than
// ends, that is all.
for (const [x, z, k] of [[-6, 0, 1], [6, 0, 1], [-18, -3, 0.9], [-18, 5, 0.7], [-15, -14, 0.5], [14, 0, 0.8], [20, 0, 1], [19, -15, 1.2], [0, -14.3, 0.35], [-10, 14, 0.4], [10, 14, 0.4], [-22.6, 14, 0.4], [-19, 18, 0.6]] as const)
  LIGHTS.push({ at: [x, UNDER, z], face: '-y', size: [0.1, 0.1], color: 0xdff8ff, intensity: 13 * k, range: 13, out: 1.2, radius: 0.8, fixture: false, spot: { dir: [0, -1, 0], angle: 1.5, penumbra: 1 } });

// A little of it gets up through the missing tiles.
for (const t of TILES) LIGHTS.push({ at: [(t[0] + t[2]) / 2, 18, (t[1] + t[3]) / 2], face: '-y', size: [0.1, 0.1], color: 0xffe0a0, intensity: 5, range: 7, out: 1.6, radius: 0.6, fixture: false });

// Four blocks that go out now and then, each a place with other light around it.
const BLOCKS: RoomsLook['blocks'] = [[-19, 0, 6, 8], [20, 0, 5, 8], [-13, -15, 7, 4], [15, 15, 8, 4.5]];

// ── on the walls ────────────────────────────────────────────────────────────
const DECOR: Decor[] = [];
const INLAYS: Inlay[] = [];
const hang = (face: Face, plane: number, u: number, y: number, w: number, h: number, color: number, d = 0.04, fine = false) =>
  DECOR.push({ face, at: face[1] === 'x' ? [plane, y, u] : [u, y, plane], size: [w, h], color, d, fine });
for (const t of TROFFERS) DECOR.push({ face: '-y', at: [t.x, t.y, t.z], size: [t.w, t.d], color: 0xe9e4d2, d: 0.035 });

// Something flat, as bars on a face: [across, up, width, height, colour, proud].
type Bar = readonly [u: number, y: number, w: number, h: number, color: number, d: number];
const bars = (face: Face, plane: number, u: number, y: number, list: readonly Bar[], fine = false) => {
  for (const [du, dy, w, h, c, d] of list) hang(face, plane, u + du, y + dy, w, h, c, d, fine);
};

// EXIT, over a door that is anything but: a lit box, the one red thing up here.
const LETTERS: Record<string, [x: number, y: number, w: number, h: number][]> = {
  E: [[0.07, 0.5, 0.14, 1], [0.3, 0.93, 0.6, 0.14], [0.27, 0.5, 0.5, 0.14], [0.3, 0.07, 0.6, 0.14]],
  I: [[0.12, 0.5, 0.16, 1]],
  T: [[0.32, 0.5, 0.16, 1], [0.32, 0.93, 0.64, 0.14]],
};
{
  const [cx, cy, z, H] = [16, 12.4, -18.6, 0.72];
  const RED = 0xff0d06;
  const lit = (x: number, y: number, w: number, h: number, color: number, glow: number, d: number) => DECOR.push({ face: '+z', at: [x, y, z], size: [w, h], color, d, glow });
  lit(cx, cy, 3.14, 1.34, 0xff2a18, 0.12, 0.06);
  lit(cx, cy, 3, 1.2, RED, 0.8, 0.09);
  const INK = 0xfff0dc;
  let x = cx - 1.17;
  for (const ch of 'EXIT') {
    if (ch === 'X') for (let k = 0; k < 9; k++) for (const s of [1, -1]) lit(x + 0.3 + s * (k - 4) * 0.062, cy + (k - 4) * 0.0775, 0.15, 0.1, INK, 1.1, 0.11 + (s > 0 ? 0.004 : 0));
    else for (const [bx, by, w, h] of LETTERS[ch]) lit(x + bx, cy + (by - 0.5) * H, w, h * H, INK, 1.1, 0.11);
    x += ch === 'I' ? 0.42 : ch === 'E' ? 0.72 : 0.78;
  }
  LIGHTS.push({ at: [cx, cy, z], face: '+z', size: [0.1, 0.1], color: 0xff2414, intensity: 7, range: 8, out: 1.1, radius: 0.3, fixture: false });
}

// Over the ceiling: joists, a duct and a pair of cables, so that a missing tile
// is a hole into somewhere and only the doors are black. The tiles around each
// hole show their metal frame.
for (const [x0, z0, x1, z1] of CRAWL) {
  const long = x1 - x0 > z1 - z0;
  const [a0, a1, c0, c1] = long ? [x0, x1, z0, z1] : [z0, z1, x0, x1];
  const [mid, width] = [(c0 + c1) / 2, c1 - c0];
  const over = (along: number, across: number, w: number, d: number, color: number, proud: number) =>
    DECOR.push({ face: '-y', at: long ? [along, 18, across] : [across, 18, along], size: long ? [w, d] : [d, w], color, d: proud });
  for (let a = a0 + 0.7; a < a1 - 0.2; a += 1.4) over(a, mid, 0.18, width, 0xb08a58, 0.15);
  over((a0 + a1) / 2, mid + width * 0.27, a1 - a0, 0.55, 0xa9b0ae, 0.12);
  over((a0 + a1) / 2, mid - width * 0.2, a1 - a0, 0.07, 0xb5502e, 0.13);
  over((a0 + a1) / 2, mid - width * 0.24, a1 - a0, 0.07, 0x49687e, 0.13);
}
for (const [x0, z0, x1, z1] of TILES) {
  const e = 0.09;
  for (const z of [z0 - e / 2, z1 + e / 2]) DECOR.push({ face: '-y', at: [(x0 + x1) / 2, CEIL, z], size: [x1 - x0 + 2 * e, e], color: 0xf4efdf, d: 0.03 });
  for (const x of [x0 - e / 2, x1 + e / 2]) DECOR.push({ face: '-y', at: [x, CEIL, (z0 + z1) / 2], size: [e, z1 - z0], color: 0xf4efdf, d: 0.03 });
}

// The high door: four metres up, shut, with the light on behind it.
{
  const [u, y, z] = [-2, 12.1, 18.6];
  bars('-z', z, u, y, [
    [0, 1.3, 1.36, 2.6, 0x9c7b52, 0.03],
    [-0.75, 1.36, 0.14, 2.72, 0xe6dec6, 0.07], [0.75, 1.36, 0.14, 2.72, 0xe6dec6, 0.07], [0, 2.66, 1.36, 0.14, 0xe6dec6, 0.07],
    [0, 1.84, 0.94, 1, 0x86663f, 0.045], [0, 0.68, 0.94, 0.88, 0x86663f, 0.045],
    [-0.54, 1.24, 0.11, 0.11, 0xf4dc88, 0.14],
  ]);
  DECOR.push({ face: '-z', at: [u, y + 0.03, z], size: [1.36, 0.06], color: 0xfff0c0, d: 0.05, glow: 1.1 });
}

// Outlets, all of them the right way up but one.
const outlet = (face: Face, plane: number, u: number, y: number, turned = false) => {
  const s = turned ? -1 : 1;
  bars(face, plane, u, y, [
    [0, 0, 0.26, 0.4, 0xf3ecd6, 0.02],
    [-0.05, 0.05 * s, 0.028, 0.1, 0x3b3426, 0.03], [0.05, 0.05 * s, 0.028, 0.1, 0x3b3426, 0.03], [0, -0.08 * s, 0.06, 0.06, 0x3b3426, 0.03],
  ], true);
};
outlet('+x', -25, 7.6, 8.75);
outlet('+x', -25, -2.4, 8.75);
outlet('-x', 25, -4, 8.75);
outlet('-x', 25, 6.6, 8.75);
outlet('+z', -18.6, 10.4, 8.75);
outlet('+z', -18.6, 20.2, 8.75);
outlet('-z', 18.6, 3.4, 8.75, true);

// The chair: far too big for anybody, and nobody is in it.
{
  const [SEAM, PIPE, FOOT] = [0x4f5a54, 0x9aaaa0, 0x3f3528];
  for (const [face, plane] of [['+z', 5.8], ['-z', 4.2]] as const) bars(face, plane, -19.6, Y, [
    [0, 0.07, 3.2, 0.14, FOOT, 0.02], [0, 0.76, 3.2, 0.05, PIPE, 0.03], [0, 0.2, 3.2, 0.04, PIPE, 0.03], [1.15, 0.48, 0.04, 0.5, SEAM, 0.02], [-0.2, 0.48, 0.04, 0.5, SEAM, 0.02],
  ]);
  bars('+x', -18, 5, Y, [[0, 0.07, 1.6, 0.14, FOOT, 0.02], [0, 0.5, 1.6, 0.04, SEAM, 0.02], [0, 0.76, 1.6, 0.05, PIPE, 0.03], [0, 0.2, 1.6, 0.04, PIPE, 0.03]]);
  bars('-x', -21.2, 5, Y, [[0, 0.07, 1.6, 0.14, FOOT, 0.02], [0, 0.76, 1.6, 0.05, PIPE, 0.03]]);
  bars('+x', -19.4, 5, Y + 0.8, [
    [0, 0.76, 1.6, 0.05, PIPE, 0.03], [-0.77, 0.38, 0.05, 0.72, PIPE, 0.03], [0.77, 0.38, 0.05, 0.72, PIPE, 0.03],
    ...[-0.45, 0, 0.45].flatMap((u): Bar[] => [[u, 0.52, 0.08, 0.08, SEAM, 0.04], [u, 0.24, 0.08, 0.08, SEAM, 0.04]]),
  ]);
  DECOR.push({ face: '+y', at: [-18.7, Y + 0.8, 4.28], size: [1.4, 0.05], color: PIPE, d: 0.02 }, { face: '+y', at: [-18.7, Y + 0.8, 5.72], size: [1.4, 0.05], color: PIPE, d: 0.02 }, { face: '+y', at: [-18.7, Y + 0.8, 5], size: [1.4, 0.04], color: SEAM, d: 0.015 });
}
// The front desk of nobody: three panels and a worktop.
for (const [face, z] of [['+z', -14.2], ['-z', -15.4]] as const) bars(face, z, 10.8, Y, [[0, 1.15, 4, 0.1, 0xd9c79a, 0.06], ...[-1.32, 0, 1.32].map((u): Bar => [u, 0.56, 1.16, 0.8, 0xb48f5c, 0.03])]);

export const LEVEL_ZERO: WorldTheme = {
  id: 'backrooms',
  textures: TEXTURES,
  openSky: false,
  slots: {
    floor: { metalness: 0, normalScale: 0.3, ao: 0.6 },
    ceiling: { metalness: 0, normalScale: 0.4, ao: 0.4 },
    wall: { metalness: 0, normalScale: 0.35, ao: 0.4 },
    cover: { metalness: 0, normalScale: 0.4, ao: 0.4 },
    platform: { metalness: 0, normalScale: 0.6, ao: 0.6 },
    tower: { metalness: 0, normalScale: 0.3, ao: 0.6 },
  },
  slotFor: (_i, b: MapBox, k) => (b.tag && SLOT[b.tag]) || k,
  tintFor: (_i, b: MapBox) => (b.tag ? TINT[b.tag] ?? null : null),
  faceLook: (b, f) => ({ ...faceLook(b, f), cast: false }),
  rooms: { y: [UNDER, CARPET, CEIL], pit: PIT as [number, number, number, number], damp: [-17, 13.5, 7.5], blocks: BLOCKS, buzz: [0, -15, 7.5] },
  doorGlow: (_x, y) => (y < UNDER ? 0x8fe0d8 : 0xe9cd74),
  trim: null,
  dress: { slot: 'cover', tint: 0xb79a63, bright: 1, baseboard: { h: 0.22, d: 0.05, y: CARPET } },
  inlays: INLAYS,
  decor: DECOR,
  clock: { at: [25, 12.7, 2.6], face: '-x', r: 0.8 },
  lights: LIGHTS,
  bake: {
    ambientUp: 0xffeebc, ambientDown: 0xffe9ae, ambient: 0.55, sky: null,
    ambientOf: (_b, f) => {
      const y = f.axis === 1 ? f.plane : (f.v0 + f.v1) / 2;
      if (y < UNDER + 0.05) return { up: 0xf2ffff, down: 0xe2fbff, ambient: 1.02, under: 0.86 };
      if (y > CEIL + 0.05) return { up: 0xffdca0, down: 0xffdca0, ambient: 0.62 };
      // The end walls of the long halls are what a robot is seen against from
      // across the pit: lighter than the rest. (Darker was tried, and measured:
      // every colour got harder to see.)
      return { up: 0xffeab0, down: 0xffecb8, ambient: f.axis === 0 && Math.abs(f.plane) === 25 ? END : 0.75, under: 0.95 };
    },
    ao: { radius: 2.4, strength: 0.75 }, sunShadow: false, sunIgnorePerimeter: false, sunIgnoreCeiling: true, texel: 0.4, maxTexels: 170_000, clip: true,
  },
  // No sun in here: this one only lights players and guns.
  sun: { dir: norm([0.25, 1, 0.18]), color: 0xfff2d6, intensity: 2.1, mapScale: 0 },
  hemi: { sky: 0xfff4da, ground: 0xe6d9b4, intensity: 0.8, mapScale: 0.12 },
  fill: { dir: norm([-0.55, 0.4, -0.6]), color: 0xe8f1ff, intensity: 0.6, mapScale: 0.2 },
  env: { intensity: 0.4, mapScale: 0.45 },
  worldSaturation: 1,
  satCap: 0.72,
  exposure: 1.0,
  fog: { color: 0xcdbb84, near: 60, far: 400 },
  background: 0x3a3222,
  sky: { mode: 'interior', top: 0x3a3222, horizon: 0x3a3222 },
};
