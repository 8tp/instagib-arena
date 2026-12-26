// Look for Overdue: a public library at eleven in the morning. A stone
// arcade, a storey of bookcases over it, plaster and tall windows over that,
// and a clock tower under a glass roof. The two halves are told apart by their
// carpet and paint: green to the north and east, blue to the south and west;
// the green reading room has the long table with its lamps, the blue one a map
// of the world as wide as the room.
// Books are kept dull and the walls in the middle of the scale, so that the
// robots are the only bright things in the house.
import { LIBRARY_LEVEL } from '../../maps/library';
import type { MapBox } from '../../maps/kit';
import { bake, flatField, hash, newField, noiseField, planksField, blocksField, type Field, type SurfaceKind } from '../../textures';
import { FACE_NORMAL, band4, box, defaultSlot, norm, type Decor, type Face, type FaceInfo, type FaceLook, type Inlay, type LightDef, type WorldTheme } from '../theme-kit';

const { upper: M, loft: T } = LIBRARY_LEVEL;
const R = 18.5;
const H = 10;
const W = 11;
const TOP = 13.2;
const SOFFIT = M - 0.4;

// ── surfaces ────────────────────────────────────────────────────────────────
// Eight shelves of books to 3.2 m: every spine its own width, height and shade.
function booksField(): Field {
  const size = 512;
  const f = newField(size);
  const tone = (f.tone = new Float32Array(size * size));
  const mix = (f.mix = new Float32Array(size * size));
  const wear = noiseField(size, 5, 41);
  const row = 64;
  for (let r = 0; r < size / row; r++) {
    for (let x = 0, n = 0; x < size; n++) {
      const post = x % 256 < 9;
      const left = 256 - (x % 256);
      const w = post ? 9 - (x % 256) : Math.min(left, 5 + Math.floor(hash(n, r, 42) * 7));
      const gone = !post && hash(n, r, 43) > 0.95;
      const tall = 42 + Math.floor(hash(n, r, 44) * 11);
      const shade = (hash(n, r, 45) - 0.5) * 0.3;
      const kind = hash(n >> 2, r, 46) * 0.75 + hash(n, r, 47) * 0.25; // a few of a set stand together
      for (let dx = 0; dx < w; dx++) {
        const round = Math.sin(((dx + 0.5) / w) * Math.PI);
        for (let y = 0; y < row; y++) {
          const i = (r * row + y) * size + x + dx;
          const wood = post || y < 6;
          const book = !wood && !gone && y - 6 < tall;
          f.h[i] = wood ? 4 : book ? 1.6 + round * 1.2 : 0;
          f.centre[i] = book ? round : 0;
          f.seam[i] = wood || book ? 0 : 1;
          mix[i] = book ? kind : 0.15;
          const label = book && w > 7 && (y === 38 || y === 39 || y === 18);
          tone[i] = wood ? 0.16 : book ? shade - (1 - round) * 0.16 + (wear[i] - 0.5) * 0.1 + (label ? 0.16 : 0) : 0;
        }
      }
      x += w;
    }
  }
  return f;
}

function pile(): Field {
  const size = 256;
  const f = newField(size);
  const tone = (f.tone = new Float32Array(size * size));
  const a = noiseField(size, 3, 81);
  const b = noiseField(size, 9, 82);
  for (let i = 0; i < size * size; i++) {
    const n = hash(i % size, (i / size) | 0, 84) - 0.5;
    f.h[i] = (a[i] - 0.5) * 1.3 + (b[i] - 0.5) + n * 0.7;
    tone[i] = (a[i] - 0.5) * 0.14 + (b[i] - 0.5) * 0.08 + n * 0.06;
  }
  return f;
}

// Long boards, 0.4 m wide. Each has one butt joint in four metres, and a faint
// one: with dark joints on all sides a desk looked like a brick wall.
function boardsField(): Field {
  const size = 512;
  const rows = 10;
  const f = planksField({ size, rows, segs: 0, gap: 0.8, bevel: 1.4, depth: 1.5, grain: 0.5, tone: 0.07, seed: 51 });
  for (let y = 0; y < size; y++) {
    const row = Math.floor(((y + 0.5) * rows) / size);
    const at = Math.floor(hash(row, 7, 53) * size);
    f.seam[y * size + at] = Math.max(f.seam[y * size + at], 0.45);
  }
  return f;
}
const boards = () =>
  bake(boardsField(), {
    base: 0xb48f63, seamDark: 0.6, toneNoise: 0.035, grain: 0.018,
    rough: { base: 0.5, seam: 0.2, centre: 0.05, blotch: 0.05, grain: 0.02 }, ao: 0.45, aoBlur: 3, seed: 52,
  }, 4);

const TEXTURES: WorldTheme['textures'] = {
  floor: () =>
    bake(blocksField({ size: 256, cols: 2, rows: 2, mortar: 0.8, bevel: 1, depth: 1, tone: 0.045, wobble: 0.4, seed: 11 }), {
      base: 0xb9b3a6, seamDark: 0.78, toneNoise: 0.035, grain: 0.014,
      stain: { color: 0x9a968c, amount: 0.35, cell: 40, bias: 0.4, rough: 0, seed: 13 },
      rough: { base: 0.5, seam: 0.2, centre: 0.04, blotch: 0.06, grain: 0.02 }, ao: 0.4, aoBlur: 3, seed: 12,
    }, 2.4),
  wall: () =>
    bake(booksField(), {
      base: 0x8a7259, base2: 0x6f7f78, seamDark: 0.42, toneNoise: 0.03, grain: 0.02,
      rough: { base: 0.78, seam: 0.1, centre: 0.06, blotch: 0.05, grain: 0.03 }, ao: 0.55, aoBlur: 3, normalStrength: 0.7, seed: 48,
    }, 3.2),
  // Not used: the roof is made of boards like every other ceiling here.
  ceiling: () => bake(flatField({ size: 16, wobble: 0, seed: 21 }), { base: 0x9c8468, seamDark: 1, toneNoise: 0, grain: 0, rough: { base: 0.9, seam: 0, centre: 0, blotch: 0, grain: 0 }, ao: 0, aoBlur: 1, seed: 22 }, 4),
  platform: () =>
    bake(pile(), {
      base: 0xc2c4c0, seamDark: 1, toneNoise: 0.05, grain: 0.03,
      rough: { base: 0.97, seam: 0, centre: 0, blotch: 0.02, grain: 0.02 }, ao: 0.45, aoBlur: 2, normalStrength: 0.7, seed: 86,
    }, 2.6),
  cover: () =>
    bake(flatField({ size: 128, wobble: 0.5, seed: 65 }), {
      base: 0xece8de, seamDark: 1, toneNoise: 0.03, grain: 0.012,
      rough: { base: 0.82, seam: 0, centre: 0.04, blotch: 0.05, grain: 0.02 }, ao: 0.2, aoBlur: 3, seed: 66,
    }, 3),
  tower: boards,
};

// ── which face wears what ───────────────────────────────────────────────────
const STONE = 0xbdb6a6;
const PLASTER = 0xdccda4;
const PAINT = { green: 0x547359, blue: 0x415a7a } as const;
const CARPET = { green: 0x7f9c83, blue: 0x647ba0 } as const;
const SPINES = { hall: 0xb9b5ad, green: 0xe6f2df, blue: 0xe2eaf6 } as const;
const OAK = 0xf2e6d4;
const DARK_OAK = 0xc4ae93;
const BOARDED = 0x9c8468; // ceilings: darker than any robot under them
const RISER = 0x9d7a55;
const STRINGER = 0x7b5b3e;
const SHADE = 0x4f7a5c; // the reading lamps

type Side = 'hall' | 'green' | 'blue';
// Which room a point is in. The building turned half round swaps the colours.
function sideOf(x: number, z: number): Side {
  if (Math.abs(x) < H + 0.5 && Math.abs(z) < H + 0.5) return 'hall';
  return z < -H - 0.5 || (x > 0 && z < H + 0.5) ? 'green' : 'blue';
}
function sideFacing(b: MapBox, f: FaceInfo): Side {
  const out = 0.3 * f.sign;
  if (f.axis === 0) return sideOf(f.plane + out, (f.u0 + f.u1) / 2);
  if (f.axis === 2) return sideOf((f.u0 + f.u1) / 2, f.plane + out);
  return sideOf((b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2);
}

function faceLook(b: MapBox, f: FaceInfo): FaceLook | null {
  const side = sideFacing(b, f);
  const top = f.axis === 1 && f.sign > 0;
  const under = f.axis === 1 && f.sign < 0;
  const painted = side === 'hall' ? PLASTER : PAINT[side];
  const along = b.max.z - b.min.z > b.max.x - b.min.x; // boards run the long way
  const carpet = CARPET[side !== 'hall' ? side : f.v0 + f.v1 < 0 ? 'green' : 'blue']; // the pulpits
  switch (b.tag) {
    case 'floor':
      return null;
    case 'cap': // a wooden roof with the glass set into it
      return { slot: 'tower', tint: BOARDED, cast: false }; // the sun comes through the glass
    case 'perimeter':
      return { slot: 'cover', tint: painted };
    case 'rug':
      return { slot: 'platform', tint: carpet };
    case 'upper':
    case 'loft':
      return top ? { slot: 'platform', tint: carpet } : under ? { slot: 'tower', tint: BOARDED } : { slot: 'tower', tint: OAK };
    case 'balcony':
    case 'gallery':
      return under ? { slot: 'tower', tint: BOARDED } : { slot: 'tower', tint: OAK, turn: top && along };
    case 'arcade':
      return { slot: 'cover', tint: STONE };
    case 'stacks':
      return f.axis === 1 ? { slot: 'cover', tint: STONE } : { slot: 'wall', tint: SPINES[side] };
    case 'clere':
      return { slot: 'cover', tint: painted };
    case 'inner':
      return { slot: 'cover', tint: painted };
    case 'shelf':
      return f.axis === 1 ? { slot: 'tower', tint: DARK_OAK, turn: along } : { slot: 'wall', tint: SPINES[side] };
    case 'tower':
      return { slot: 'tower', tint: DARK_OAK, turn: f.axis !== 1 };
    case 'plinth':
    case 'stair':
      return { slot: 'floor', tint: 0xe9e4d8 };
    case 'flight': // a board to a riser, a plain stringer at the side
      return top ? { slot: 'tower', tint: OAK } : { slot: 'cover', tint: f.axis === 2 ? RISER : STRINGER };
    case 'case': // flat along the outer walls; the tallest on the blue side is the map's board
      return f.axis === 1 || (side === 'blue' && b.max.y === 4) ? { slot: 'tower', tint: DARK_OAK } : { slot: 'wall', tint: SPINES[side] };
    case 'lamp': // green shades on one table, piles of books on the other
      return side === 'blue' ? { slot: f.axis === 1 ? 'cover' : 'wall', tint: SPINES.blue } : { slot: 'cover', tint: SHADE };
    default: // desk, catalog, crate, table
      return { slot: 'tower', tint: top ? OAK : DARK_OAK, turn: top && along };
  }
}
const SLOT: Record<string, SurfaceKind> = { perimeter: 'cover', arcade: 'cover', clere: 'cover', inner: 'cover', lamp: 'cover', flight: 'tower', table: 'tower', tower: 'tower', desk: 'tower', catalog: 'tower', crate: 'tower', rug: 'platform', upper: 'platform', loft: 'platform', balcony: 'tower', gallery: 'tower', stacks: 'wall', shelf: 'wall', case: 'wall', plinth: 'floor', stair: 'floor' };

// ── everything twice ────────────────────────────────────────────────────────
const TURNED: Record<Face, Face> = { '+x': '-x', '-x': '+x', '+y': '+y', '-y': '-y', '+z': '-z', '-z': '+z' };
const lights = (l: LightDef[]): LightDef[] =>
  l.flatMap((d) => [d, { ...d, at: [-d.at[0], d.at[1], -d.at[2]], face: TURNED[d.face], ...(d.spot ? { spot: { ...d.spot, dir: [-d.spot.dir[0], d.spot.dir[1], -d.spot.dir[2]] } } : {}) } as LightDef]);
const DECOR: Decor[] = [];
const hang = (face: Face, plane: number, u: number, y: number, w: number, h: number, color: number, d = 0.04, fine = false) => {
  for (const [f, s] of [[face, 1], [TURNED[face], -1]] as const)
    DECOR.push({ face: f, at: f[1] === 'x' ? [s * plane, y, s * u] : [s * u, y, s * plane], size: [w, h], color, d, fine });
};
const INLAYS: Inlay[] = [];
const paint = (x0: number, z0: number, x1: number, z1: number, y: number, color: number) =>
  INLAYS.push({ min: [x0, y, z0], max: [x1, y, z1], color }, { min: [-x1, y, -z1], max: [-x0, y, -z0], color });

// ── light: glass over the hall, tall windows, brass lamps under the floors ──
const DAY = 0xe4f0f8;
const LAMP = 0xffd9a0;
const GLASS: LightDef[] = [-6.4, 0, 6.4].flatMap((x) => [-6.4, 0, 6.4].filter((z) => x || z).map((z): LightDef => ({ at: [x, TOP, z], face: '-y', size: [5.6, 5.6], color: 0xd6eaf5, intensity: 0, range: 1, kind: 'strip', level: 0.86 })));
const window_ = (face: Face, plane: number, u: number, y: number, w: number, h: number): LightDef => ({ at: face[1] === 'x' ? [plane, y, u] : [u, y, plane], face, size: [w, h], color: 0xdcecf5, intensity: 0, range: 1, kind: 'window', level: 1.5 });
const spill = (face: Face, plane: number, u: number, y: number, intensity: number): LightDef => {
  const n = FACE_NORMAL[face];
  return { at: face[1] === 'x' ? [plane, y, u] : [u, y, plane], face, size: [0.1, 0.1], color: DAY, intensity, range: 30, out: 0.8, radius: 0.4, fixture: false, spot: { dir: norm([n[0], -0.8, n[2]]), angle: 1.45, penumbra: 1 } };
};
const lamp = (x: number, y: number, z: number, intensity = 26, range = 12): LightDef => ({
  at: [x, y, z], face: '-y', size: [0.8, 0.8], color: LAMP, intensity, range, out: 0.4, radius: 0.35, level: 1, spot: { dir: [0, -1, 0], angle: 1.4, penumbra: 0.7 },
});
const LIGHTS: LightDef[] = [
  ...GLASS,
  ...[2.8, 5.4, 8].flatMap((z) => band4(box(15.18, 1, z - 0.4, 15.42, 1.42, z + 0.4), 1.07, 0.09, LAMP, 1)), // under the green shades
  // the glass over the hall
  ...[[-6.4, -6.4], [6.4, -6.4], [-6.4, 6.4], [6.4, 6.4]].map(([x, z]): LightDef => ({ at: [x, TOP, z], face: '-y', size: [0.1, 0.1], color: DAY, intensity: 200, range: 26, out: 1.2, radius: 0.3, fixture: false, spot: { dir: [0, -1, 0], angle: 1.35, penumbra: 1 } })),
  window_('-x', R, 5.6, 5.9, 3.4, 2.8), // the blue side has its map there
  ...lights([
    // tall windows: north room, over the green reading room, over the loft
    window_('+z', -R, -8.4, 8.4, 3.2, 7.2), window_('+z', -R, -4.4, 8.4, 3.2, 7.2), window_('+z', -R, 5.3, 10.4, 3.6, 3.6), window_('+z', -R, 13.2, 10.4, 5.6, 3.6),
    ...[-7.4, -2.2, 3, 8.2].map((z) => window_('-x', R, z, 10.6, 3.4, 3.4)),
    spill('+z', -R, -6.4, 9.4, 230), spill('+z', -R, 9.4, 10.6, 190), spill('-x', R, -5, 10.6, 210), spill('-x', R, 5.6, 10.6, 230),
    // under the upper floor
    lamp(13.2, SOFFIT, -7.6), lamp(13.2, SOFFIT, -3.4), lamp(13.2, SOFFIT, 5.6), lamp(16.6, SOFFIT, -7.4, 20),
    lamp(15.2, SOFFIT, -13, 26), lamp(5, SOFFIT, -12.2, 20), lamp(-4.6, SOFFIT, -12.2, 20), lamp(0, SOFFIT, -12.2, 16), lamp(-13.6, SOFFIT, -12.6, 20),
    lamp(8.8, SOFFIT, 5, 14, 9), lamp(-3, SOFFIT, 8.8, 14, 9), lamp(5, SOFFIT, 8.8, 14, 9),
    // under the loft
    lamp(12, T - 0.4, -16, 26), lamp(16.4, T - 0.4, -16, 26), lamp(5.4, T - 0.4, -12.2, 16), lamp(0, T - 0.4, -14.6, 22),
  ]),
];

// ── on the walls ────────────────────────────────────────────────────────────
const TRIM = 0x9c7c56;
const BRASS = 0xc8a050;
// Shelf ends and cornices of the bookcase storey, on both sides of the wall.
for (const [face, plane, half] of [['+z', -H, H], ['-z', -W, W], ['-x', H, H], ['+x', W, W]] as const) {
  hang(face, plane, 0, T - 0.3, half * 2, 0.22, TRIM, 0.09);
  if (face[1] === 'z' && plane === -H) hang(face, plane, 0, M - 0.2, half * 2, 0.18, TRIM, 0.05);
}
// Desks and tables are framed; the counter in the hall is the card catalogue.
const FRAME = 0x6b4c31;
const sides = (x0: number, z0: number, x1: number, z1: number) =>
  [['+x', x1, z0, z1], ['-x', x0, z0, z1], ['+z', z1, x0, x1], ['-z', z0, x0, x1]] as const;
const framed = (x0: number, z0: number, x1: number, z1: number, h: number, every: number, all = true) => {
  for (const [face, plane, a, b] of sides(x0, z0, x1, z1)) {
    const [mid, w] = [(a + b) / 2, b - a];
    if (!all && face === '-z') continue; // against a wall
    hang(face, plane, mid, 0.09, w, 0.18, FRAME);
    hang(face, plane, mid, h - 0.07, w, 0.14, FRAME);
    const n = Math.max(1, Math.round(w / every));
    for (let k = 0; k <= n; k++) hang(face, plane, a + 0.06 + (k / n) * (w - 0.12), h / 2 + 0.02, 0.12, h - 0.32, FRAME);
  }
};
framed(14.6, 1.6, 16, 9.2, 1, 1.9);
framed(-8.4, -11.4, -5, -9.6, 1, 1.7);
framed(12.8, -17.2, 14.4, -15.6, 1.2, 2);
framed(12, 14.2, 13.8, 15.7, 1.2, 2);
for (const [face, plane, a, b] of sides(4.8, -6.4, 6.4, -2.6)) {
  const [mid, w] = [(a + b) / 2, b - a];
  hang(face, plane, mid, 0.07, w, 0.14, FRAME);
  const n = Math.round(w / 0.47);
  for (let r = 1; r < 3; r++) hang(face, plane, mid, 0.14 + r * 0.387, w, 0.035, FRAME, 0.03);
  for (let k = 1; k < n; k++) hang(face, plane, a + (k / n) * w, 0.72, 0.035, 1.16, FRAME, 0.034);
  for (let k = 0; k < n; k++) for (let r = 0; r < 3; r++) hang(face, plane, a + ((k + 0.5) / n) * w, 0.35 + r * 0.387, 0.13, 0.05, BRASS, 0.06, true);
}
hang('-x', 15.9, -7.2, M + 0.06, 7.6, 0.12, FRAME); // the stringer's foot

// Panelling over the bookcases of the hall: a post under every beam of the
// roof, two rails between them. (Banners were tried: whatever their colour, some
// robot was lost against them. None is against the clock tower's wood.)
const PANEL = 0x96704f;
const panels = (face: Face, plane: number, a: number, b: number) => {
  for (const u of [-9.75, -3.2, 3.2, 9.75]) if (u > a && u < b) hang(face, plane, u, 10.3, 0.5, 5.8, PANEL, 0.09);
  for (const [y, h] of [[8.75, 0.16], [13.05, 0.3]] as const) hang(face, plane, (a + b) / 2, y, b - a, h, PANEL, 0.06);
  hang(face, plane, (a + b) / 2, 8.05, b - a, 1.24, PANEL, 0.03);
};
panels('-x', H, -H, H);
panels('+z', -H, -H, -2.4);
panels('+z', -H, 2.6, 5.2);
// Former librarians climb the wall with the stairs. Nobody remembers their faces.
[[-0.9, 5.75], [-2.7, 5.75], [-4.6, 6.3], [-6.5, 7.2], [-8.4, 8.05]].forEach(([z, y], k) => {
  const [ground, coat, hair] = ([[0x5d5140, 0x33363a, 0x3a2f27], [0x44534b, 0x4a3a33, 0x7a746a], [0x4c4a55, 0x2f3a38, 0x2b2623]] as const)[k % 3];
  hang('-x', R, z, y, 1.1, 1.4, TRIM, 0.05);
  hang('-x', R, z, y, 0.92, 1.22, ground, 0.06);
  hang('-x', R, z, y - 0.44, 0.7, 0.34, coat, 0.07);
  hang('-x', R, z, y - 0.22, 0.42, 0.12, coat, 0.07);
  hang('-x', R, z, y + 0.06, 0.3, 0.44, 0x9a8064, 0.075);
  hang('-x', R, z, y + 0.27, k % 2 ? 0.42 : 0.34, 0.14, hair, 0.085);
});

// Four clocks, all of them right twice a day.
{
  const [y, r] = [9.6, 1.18];
  const n = 13;
  for (const [face, plane] of [['+x', 1.5], ['+z', 1.5]] as const) {
    for (let i = 0; i < n; i++) {
      const v = -r + ((i + 0.5) / n) * 2 * r;
      const w = 2 * Math.sqrt(r * r - v * v);
      hang(face, plane, 0, y + v, w + 0.2, (2 * r) / n + 0.02, 0x6a5236, 0.07);
      if (Math.abs(v) < r - 0.1) hang(face, plane, 0, y + v, w - 0.1, (2 * r) / n + 0.02, 0xe9e2cf, 0.09);
    }
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      hang(face, plane, Math.sin(a) * 0.92, y + Math.cos(a) * 0.92, k % 3 ? 0.07 : 0.13, k % 3 ? 0.07 : 0.13, 0x3d3a36, 0.105);
    }
    // five to eleven
    hang(face, plane, 0, y, 0.16, 0.16, 0x3d3a36, 0.13);
    for (let k = 1; k < 9; k++) hang(face, plane, (face === '+x' ? 1 : -1) * k * 0.045, y + k * 0.09, 0.07, 0.1, 0x3d3a36, 0.115);
    for (let k = 1; k < 6; k++) hang(face, plane, (face === '+x' ? 1 : -1) * k * 0.05, y + k * 0.08, 0.1, 0.1, 0x3d3a36, 0.12);
    hang(face, plane, 0, 7.7, 3, 0.2, BRASS, 0.05);
    hang(face, plane, 0, 11.4, 3, 0.2, BRASS, 0.05);
  }
}

// The world, two hundred kilometres to the centimetre. Hung on one side only.
const WORLD = [
  '.........############...........................',
  '...############.#####............#############..',
  '..############...###.....#######################',
  '..#...######.###.......#.##################.#...',
  '.......#########.......####################.....',
  '.......########......#.##.################......',
  '........######.........###..############.#......',
  '.........###..........#################.#.......',
  '..........##..........#########..#####..........',
  '......................#########...#..#..........',
  '.............####......#######.......#.#........',
  '.............######......#####.........##.......',
  '.............######......#####...........#......',
  '..............#####.......###.#.........####....',
  '..............####........###..........#####....',
  '..............###.........##...........#####....',
  '..............##..........................#...#.',
  '..............#.................................',
  '..............#.................................',
];
{
  const one = (z: number, y: number, w: number, h: number, color: number, d: number, fine = false) => DECOR.push({ face: '+x', at: [-R + 0.4, y, z], size: [w, h], color, d, fine });
  const [mid, sill, cell] = [-5.8, 0.12, 0.2];
  one(mid, 2, 10, 3.96, 0x6a5236, 0.04); // frame
  one(mid, 2, 9.72, 3.8, 0xb3ab93, 0.06); // sea
  for (let k = 1; k < 8; k++) one(mid - 4.8 + k * 1.2, 2, 0.03, 3.8, 0x9b937c, 0.066, true);
  for (let k = 1; k < 4; k++) one(mid, k, 9.6, 0.03, 0x9b937c, 0.066, true);
  WORLD.forEach((row, j) => {
    for (const land of row.matchAll(/#+/g)) {
      const w = land[0].length;
      one(mid + 4.8 - (land.index + w / 2) * cell, sill + 3.8 - (j + 0.5) * cell, w * cell, cell + 0.005, j < 3 ? 0x8b8061 : (j + w) % 3 ? 0x7f6d49 : 0x776645, 0.085);
    }
  });
}

// ── on the floors ───────────────────────────────────────────────────────────
const RUNNER = 0x7d3f3a;
const EDGE = 0xa98a4e;
// The red runner: out of the loft, through the high window, onto the pulpit.
paint(5.9, -13.1, 8.5, -8.6, T, RUNNER);
paint(8.5, -13.1, 17.2, -11.5, T, RUNNER);
paint(5.4, -8.45, 9, -8.2, T, EDGE);
paint(-1.5, -14.4, 1.7, -10.2, T, RUNNER); // where it comes in
paint(-2.4, -10.2, 2.6, -10, T, EDGE);
// Darker stone along the foot of the hall's walls, so that the edge of the
// floor shows at speed, and a line round the clock.
const BORDER = 0x7c776c;
paint(-10, -10, 8.9, -8.9, 0, BORDER);
paint(8.9, -10, 10, 8.9, 0, BORDER);
paint(-3.7, -3.7, 3.45, -3.45, 0, BORDER);
paint(3.45, -3.7, 3.7, 3.45, 0, BORDER);

// A light edge on every tread of the wooden flights (maps/library.ts, steps).
for (let i = 0; i < 7; i++) paint(15.9, -3.4 - 0.95 * i - 0.14, R, -3.4 - 0.95 * i, M + 0.475 * (i + 1), 0xd8c9a8);
// Two atlases lie open on the blue table.
for (const z of [4.1, 6.7]) INLAYS.push({ min: [-15.75, 1, -z - 0.5], max: [-14.85, 1, -z + 0.5], color: 0xcfc6ae });

export const LIBRARY_LOOK: WorldTheme = {
  id: 'library',
  textures: TEXTURES,
  openSky: false,
  slots: {
    floor: { metalness: 0, normalScale: 0.35, ao: 0.5 },
    ceiling: { metalness: 0, normalScale: 0.4, ao: 0.5 },
    wall: { metalness: 0, normalScale: 0.5, ao: 0.6 },
    cover: { metalness: 0, normalScale: 0.3, ao: 0.4 },
    platform: { metalness: 0, normalScale: 0.4, ao: 0.4 },
    tower: { metalness: 0, normalScale: 0.4, ao: 0.5 },
  },
  slotFor: (i, b: MapBox, k) => (i === 0 ? 'floor' : i === 1 ? 'ceiling' : (b.tag && SLOT[b.tag]) || defaultSlot(i, b, k)),
  faceLook,
  trim: null,
  dress: { slot: 'cover', tint: 0xd9cfb8, bright: 1 },
  inlays: INLAYS,
  decor: DECOR,
  lights: LIGHTS,
  bake: {
    ambientUp: 0xf4ecdc, ambientDown: 0xe2dccb, ambient: 0.6, sky: null,
    ao: { radius: 1.8, strength: 0.6 }, sunShadow: true, sunIgnorePerimeter: true, sunIgnoreCeiling: true, ambientOf: (b, f) => ({ up: 0xf4ecdc, down: 0xe8dec8, ambient: 0.6, under: f.axis === 1 ? 0.8 : 1.4 }), texel: 0.4, maxTexels: 150_000, clip: true,
  },
  sun: { dir: norm([0.42, 1, 0.26]), color: 0xffe9c4, intensity: 2.2, mapScale: 1 },
  hemi: { sky: 0xf6f0e4, ground: 0xc8c2b2, intensity: 0.75, mapScale: 0.22 },
  fill: { dir: norm([-0.5, 0.4, -0.6]), color: 0xd4e4f0, intensity: 0.5, mapScale: 0.25 },
  env: { intensity: 0.4, mapScale: 0.5 },
  worldSaturation: 1,
  exposure: 1.0,
  fog: { color: 0xc4bfb2, near: 90, far: 420 },
  background: 0x8f8a7c,
  sky: { mode: 'interior', top: 0x8f8a7c, horizon: 0x8f8a7c },
};
