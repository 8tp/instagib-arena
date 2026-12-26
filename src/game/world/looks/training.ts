// Look for the training range ('training'): a proving ground on a warm, clear
// morning. One dark, warm floor everywhere, flat paint in one strong color per
// place (the same as on its gate: range brick red, pit blue, course green, the
// first minute ochre), thick cream lines, and numbers instead of words.
//
// The paint is chosen for the robots: they are bright armor over black, so pale
// walls swallow the near-white dyes and grey rooms the grey ones. Mid-dark walls
// with color in them keep every dye at 20 or more (CIE76), outline off, on the
// lowest graphics.
import { METAL, defaultSlot, downLight, norm, prop, type Decor, type Face, type FaceInfo, type FaceLook, type Inlay, type SkyProp, type WorldTheme } from '../theme-kit';
import { R, bake, flatField, gratingField, panelField } from '../../textures';
import { DECK, E1_TOP, E2_TOP, E3_TOP, HIGH, PIT, TOP } from '../../maps/training';
import type { MapBox } from '../../maps/kit';

const RED = 0x963b29;
const BLUE = 0x355a96;
const NAVY = 0x223c6c; // the pit's north wall: the blue-grey dye needs it darker
const SKY_BLUE = 0x4585b4; // what you hide behind in the pit
const GREEN = 0x3b8a5c;
const OCHRE = 0xcf9428;
const CREAM = 0xf0e4cc;
const DARK = 0x3a3634;

// ── surfaces ───────────────────────────────────────────────────────────────
const painted = (seed: number, rows: number) => () => bake(
  panelField({ size: R, cols: 1, rows, seamHalf: 0.8, bevel: 1.5, depth: 1.5, inset: 0, rivets: 'none', wobble: 0.4, seed }),
  {
    base: 0xe6e2da, seamDark: 0.72, toneNoise: 0.02, grain: 0.01,
    rough: { base: 0.72, seam: 0.12, centre: 0.03, blotch: 0.05, grain: 0.02 },
    ao: 0.5, aoBlur: 3, seed: seed + 1,
  },
  4,
);
const TEXTURES: WorldTheme['textures'] = {
  // Poured rubber, like a running track that has seen some feet.
  floor: () => bake(flatField({ size: R, wobble: 0.6, seed: 12 }), {
    base: 0x7d6a59, base2: 0x74614f, seamDark: 1, toneNoise: 0.05, grain: 0.05,
    rough: { base: 0.9, seam: 0, centre: 0, blotch: 0.05, grain: 0.03 },
    ao: 0.2, aoBlur: 2, seed: 13,
  }, 6),
  wall: painted(24, 1),
  // Never drawn (open sky): the grating of the machinery.
  ceiling: () => bake(gratingField({ size: R, pitch: 16, bar: 2.4, cross: 48, rod: 1.6, depth: 4, frame: 5, seed: 31 }), {
    base: 0xc4bcae, seamDark: 0.64, toneNoise: 0.02, grain: 0.015,
    rough: { base: 0.5, seam: 0.3, centre: 0, blotch: 0.05, grain: 0.03 },
    ao: 0.75, aoBlur: 3, seed: 32,
  }, 1.5),
  platform: painted(42, 2),
  cover: () => bake(flatField({ size: 128, wobble: 0.25, seed: 58 }), {
    base: 0xe2ded6, seamDark: 1, toneNoise: 0.015, grain: 0.006,
    rough: { base: 0.6, seam: 0, centre: 0.04, blotch: 0.04, grain: 0.01 },
    ao: 0.1, aoBlur: 2, seed: 59,
  }, 4),
  tower: painted(68, 2),
};

// ── who wears which color ──────────────────────────────────────────────────
const SLOT: Record<string, 'floor' | 'wall' | 'platform' | 'cover' | 'tower'> = {
  perimeter: 'wall', backstop: 'wall', sidewall: 'wall', fin: 'wall', deck: 'floor', run: 'floor', step: 'floor', boost: 'floor', high: 'floor',
  roof: 'floor', balcony: 'floor', house: 'tower', house2: 'tower', pitwall: 'tower', chimney: 'tower', stand: 'tower',
  parapet: 'cover', line: 'cover', cover: 'cover', chest: 'cover', stairs: 'cover', crate: 'cover', boostledge: 'tower', pillar: 'tower', pitcover: 'tower', bot: 'cover', 'bot-dark': 'cover',
};
const TINT: Record<string, number> = {
  perimeter: 0x9a8874, backstop: 0x552c20, sidewall: RED, house: RED, house2: 0x62301f, stand: RED, roof: 0xffffff,
  parapet: 0xd9b48c, line: 0xe8d8bc, cover: 0x4a403a, chest: 0x4a403a,
  pitwall: BLUE, boostledge: SKY_BLUE, pitcover: SKY_BLUE, stairs: 0x7f9cc8, crate: OCHRE,
  fin: GREEN, chimney: GREEN, pillar: DARK, bot: 0xcfc2a8, 'bot-dark': 0x4a433e,
  'leg-range': DARK, 'leg-pit': DARK, 'leg-course': DARK, 'leg-warmup': DARK,
  'gate-range': DARK, 'gate-pit': DARK, 'gate-course': DARK, 'gate-warmup': DARK,
};
// Floors keep the floor's color on top; their sides are painted.
const inPit = (f: FaceInfo) =>
  f.axis === 0 ? (f.plane === PIT.x0 && f.sign > 0) || (f.plane === PIT.x1 && f.sign < 0) : (f.plane === PIT.z0 && f.sign > 0) || (f.plane === PIT.z1 && f.sign < 0);
function faceLook(b: MapBox, f: FaceInfo): FaceLook | null {
  if (f.axis === 1 && f.sign > 0) return b.tag === 'boostledge' || b.tag === 'stand' || b.tag === 'house2' ? { slot: 'floor', tint: 0xffffff } : null;
  switch (b.tag) {
    case 'deck': return { slot: 'wall', tint: !inPit(f) ? DARK : f.axis === 2 && f.sign > 0 ? NAVY : BLUE };
    // Toward the course the range's walls are the course's, and lighter: they lie in the shade.
    case 'backstop': return f.sign < 0 ? { slot: 'wall', tint: 0x62b583 } : null;
    case 'sidewall': return (f.axis === 0 && f.sign < 0) || (f.axis === 2 && f.sign > 0) ? { slot: 'wall', tint: 0x55a878 } : null;
    case 'chimney': return f.axis === 1 ? { slot: 'wall', tint: 0x62b583 } : null;
    case 'run': case 'high': return { slot: 'wall', tint: b.min.x > 0 && b.min.z > 20 ? OCHRE : GREEN };
    case 'step': case 'boost': return { slot: 'wall', tint: OCHRE };
    case 'balcony': return { slot: 'wall', tint: BLUE };
    case 'roof': return { slot: 'wall', tint: CREAM };
    default: return null;
  }
}

// ── paint ──────────────────────────────────────────────────────────────────
// Numbers from thick bars, three wide and five high, each [x, y, w, h] from the top left.
const DIGIT: Record<string, readonly (readonly [number, number, number, number])[]> = {
  0: [[0, 0, 3, 1], [0, 4, 3, 1], [0, 1, 1, 3], [2, 1, 1, 3]],
  1: [[0, 0, 2, 1], [1, 1, 1, 4]],
  2: [[0, 0, 3, 1], [2, 1, 1, 1], [0, 2, 3, 1], [0, 3, 1, 1], [0, 4, 3, 1]],
  3: [[0, 0, 3, 1], [2, 1, 1, 1], [1, 2, 2, 1], [2, 3, 1, 1], [0, 4, 3, 1]],
  4: [[0, 0, 1, 3], [1, 2, 1, 1], [2, 0, 1, 5]],
  5: [[0, 0, 3, 1], [0, 1, 1, 1], [0, 2, 3, 1], [2, 3, 1, 1], [0, 4, 3, 1]],
  6: [[0, 0, 3, 1], [0, 1, 1, 3], [1, 2, 2, 1], [2, 3, 1, 1], [0, 4, 3, 1]],
  8: [[0, 0, 3, 1], [0, 1, 1, 3], [2, 1, 1, 3], [1, 2, 1, 1], [0, 4, 3, 1]],
};
const widthOf = (text: string) => [...text].reduce((w, c) => w + (c === '1' ? 2 : 3) + 0.8, -0.8);
function strokes(text: string): [number, number, number, number][] {
  let x = -widthOf(text) / 2;
  return [...text].flatMap((c) => {
    const out = DIGIT[c].map(([a, b, w, h]) => [x + a, 2.5 - b - h, w, h] as [number, number, number, number]);
    x += (c === '1' ? 2 : 3) + 0.8;
    return out;
  });
}
// On a floor, read by somebody who runs along (fx, fz): stretched, like on a road.
function floorNumber(text: string, x: number, y: number, z: number, fx: number, fz: number, u: number, long = 1.7, color = CREAM): Inlay[] {
  return strokes(text).map(([a, b, w, h]) => {
    const at = (r: number, f: number) => [x - fz * r * u + fx * f * u * long, z + fx * r * u + fz * f * u * long];
    const [p, q] = [at(a, b), at(a + w, b + h)];
    return { min: [Math.min(p[0], q[0]), y, Math.min(p[1], q[1])], max: [Math.max(p[0], q[0]), y, Math.max(p[1], q[1])], color };
  });
}
// On a wall. u: metres a bar is thick.
function wallNumber(text: string, x: number, y: number, z: number, face: Face, u: number, color = CREAM): Decor[] {
  const flip = face === '+x' || face === '-z' ? -1 : 1;
  const alongX = face === '+z' || face === '-z';
  return strokes(text).map(([a, b, w, h]) => {
    const c = (a + w / 2) * u * flip;
    return { at: [alongX ? x + c : x, y + (b + h / 2) * u, alongX ? z : z + c], face, size: [w * u, h * u], color };
  });
}
const strip = (x0: number, z0: number, x1: number, z1: number, y = DECK, color = CREAM): Inlay => ({ min: [x0, y, z0], max: [x1, y, z1], color });
const ring = (x0: number, z0: number, x1: number, z1: number, w: number, y: number, color: number): Inlay[] => [
  strip(x0, z0, x1, z0 + w, y, color), strip(x0, z1 - w, x1, z1, y, color), strip(x0, z0 + w, x0 + w, z1 - w, y, color), strip(x1 - w, z0 + w, x1, z1 - w, y, color),
];
const takeOff = (x0: number, z0: number, x1: number, z1: number, y = DECK): Inlay => ({ ...strip(x0, z0, x1, z1, y), hazard: true });
const PAINT: Inlay[] = [
  // From the spawn one line leads to each gate.
  strip(-15, 21.7, 13, 22.3, DECK, RED),
  strip(9.7, 13.999, 10.3, 21.7, DECK, BLUE), strip(9.7, 22.3, 10.3, 23.4, DECK, BLUE),
  strip(4.4, 24.6, 13, 25.2, DECK, GREEN), strip(3.8, 24.6, 4.4, 28, DECK, GREEN),
  // The rim of the pit.
  strip(PIT.x0 - 0.6, PIT.z0 - 0.6, PIT.x0, 14.6, DECK, BLUE), strip(PIT.x1, PIT.z0 - 0.6, PIT.x1 + 0.6, 14.6, DECK, BLUE),
  strip(PIT.x0, PIT.z0 - 0.6, PIT.x1, PIT.z0, DECK, BLUE), strip(PIT.x0, 14, 9.7, 14.6, DECK, BLUE), strip(10.3, 14, PIT.x1, 14.6, DECK, BLUE),
  // The range: a line every ten metres.
  ...[10, 0, -10, -20].map((z) => strip(-35, z - 0.15, 0, z + 0.15)),
  ...floorNumber('10', -15.6, DECK, 8.2, 0, -1, 0.36),
  // The pit: the ledges' edges, and a square to fight over.
  strip(10.7, -14, 11, 4, 3), strip(25, -7.3, 32, -7, 4.6), strip(25, -14, 25.3, -7.3, 4.6),
  ...ring(12, -2, 24.4, 12.6, 0.5, 0.001, CREAM),
  // The course: take-offs, and the number of each part.
  ...floorNumber('1', -8, DECK, 32.5, -1, 0, 0.62),
  takeOff(-12, 28, -11.3, 37), takeOff(-20, 30, -19.4, 35), takeOff(-28.5, 30, -27.9, 35),
  ...floorNumber('3', -39.2, DECK, 11.5, 0, -1, 0.62), takeOff(-42.5, 6, -36, 7),
  ...floorNumber('4', -39.5, DECK, -17.2, 0, -1, 0.55), takeOff(-43, -22, -36, -21.2),
  ...floorNumber('5', -38.5, HIGH, -30.5, 1, 0, 0.55),
  ...floorNumber('6', -13.5, TOP, -33, 1, 0, 0.62), takeOff(-7.8, -38, -7, -28, TOP),
  ...ring(14, -37, 21, -30, 0.5, E1_TOP, CREAM), ...ring(29, -34, 37, -26, 0.5, E2_TOP, CREAM), ...ring(38, -10, 45, -3, 0.5, E3_TOP, CREAM),
];
// A cream band under the top edge of what you can stand on or hide behind.
const lip = (x0: number, z0: number, x1: number, z1: number, top: number, faces: string): Decor[] => (['+x', '-x', '+z', '-z'] as Face[]).filter((f) => faces.includes(f)).map((face) => ({
  at: [face === '+x' ? x1 : face === '-x' ? x0 : (x0 + x1) / 2, top - 0.09, face === '+z' ? z1 : face === '-z' ? z0 : (z0 + z1) / 2],
  face, size: [face[1] === 'x' ? z1 - z0 : x1 - x0, 0.18], color: CREAM, d: 0.03,
}));
// Where rails hit it: a burnt star around a bare spot.
const SOOT = 0x2b1711;
const scorch = (x: number, y: number, z: number, r: number): Decor[] => [
  { at: [x, y, z], face: '+z', size: [r * 2, r * 0.7], color: SOOT, d: 0.012, fine: true },
  { at: [x, y, z], face: '+z', size: [r * 0.7, r * 2], color: SOOT, d: 0.016, fine: true },
  { at: [x + r * 0.1, y - r * 0.1, z], face: '+z', size: [r * 1.35, r * 1.3], color: SOOT, d: 0.02, fine: true },
  { at: [x, y, z], face: '+z', size: [r * 0.55, r * 0.55], color: 0xc08a6a, d: 0.026, fine: true },
];
// Feet that kicked off here.
const scuff = (x: number, y: number, z: number, face: Face): Decor[] => [
  { at: [x, y, z], face, size: [0.16, 0.5], color: DARK, d: 0.02 }, { at: [x + 0.34, y + 0.2, z], face, size: [0.16, 0.5], color: DARK, d: 0.02 },
];
// Spare parts on the wall behind the line: arms and heads, one hook empty.
const WALL = 27;
const on = (x: number, y: number, w: number, h: number, color: number, d: number): Decor => ({ at: [x, DECK + y, WALL], face: '-z', size: [w, h], color, d });
const arm = (x: number, color: number): Decor[] => [on(x, 1.72, 0.3, 0.3, color, 0.13), on(x, 1.4, 0.2, 0.5, DARK, 0.1), on(x, 0.98, 0.26, 0.46, color, 0.13), on(x, 0.68, 0.18, 0.18, DARK, 0.11)];
const spare = (x: number, color: number): Decor[] => [on(x, 2.42, 0.46, 0.44, color, 0.13), on(x, 2.42, 0.36, 0.14, 0x15171a, 0.145)];
const RACK: Decor[] = [
  on(-29, 1.55, 6.2, 2.4, 0xa8987f, 0.03), on(-29, 1.98, 6, 0.1, DARK, 0.06), on(-29, 2.14, 6, 0.08, DARK, 0.14),
  ...arm(-31.4, OCHRE), ...arm(-30.7, OCHRE), ...arm(-30, 0x4d79b8), ...arm(-28.6, CREAM), ...arm(-27.9, CREAM), ...arm(-26.5, 0x4c9a6c),
  ...spare(-31, OCHRE), ...spare(-29.6, 0x4d79b8), ...spare(-28.2, CREAM), ...spare(-26.8, 0x4c9a6c),
];
// How far it is from the line, in metres; the course's second part.
const SIGNS: Decor[] = [
  ...wallNumber('12', -8, DECK + 1.5, 13, '+z', 0.4),
  ...wallNumber('18', -21.8, DECK + 1.55, 2, '+z', 0.27),
  ...wallNumber('30', -3.4, DECK + 2.6, -10, '+z', 0.62),
  ...wallNumber('46', -5, DECK + 9.4, -26, '+z', 1.45),
  ...wallNumber('2', -39.25, DECK + 5, 27, '+z', 0.85),
];
const NUMBERS: Decor[] = [
  // The pit: cover and ledges.
  ...lip(11, -4.5, 21, -3.5, 4.2, '+z-z'), ...lip(11, -4.5, 21, -3.5, 4.2, '+x'), ...lip(25.5, 4.5, 27, 9, 3.2, '+x-x+z-z'), ...lip(25, -14, 32, -7, 4.6, '-x+z'), ...lip(17, 4, 19.4, 6.4, 1.3, '+x-x+z-z'),
  { at: [11, 2.91, -5], face: '+x', size: [18, 0.18], color: CREAM, d: 0.03 },
  // Signs of use, away from where robots stand.
  ...[[-30.5, 7.6, 0.9], [-27.2, 10.4, 1.3], [-21.5, 12, 0.8], [-14.6, 8.4, 1.1], [-11.9, 11.6, 0.7], [-13.2, 10.6, 0.5]].flatMap(([x, y, r]) => scorch(x, DECK + y, -26, r)),
  ...scuff(-29.5, HIGH + 2.2, -31.5, '+z'), ...scuff(-24.4, HIGH + 4.3, -31.5, '+z'), ...scuff(-27, HIGH + 3.3, -28, '-z'), ...scuff(-21.6, HIGH + 5.2, -28, '-z'),
  { at: [-33.19, DECK + 0.25, 26.2], face: '-z', size: [0.32, 0.12], color: 0x15171a, d: 0.012 }, // the visor of the head in the corner
  { at: [-34.1, DECK + 0.62, 26.55], face: '-z', size: [0.07, 0.4], color: 0x2a2622, d: 0.012 }, { at: [-34.03, DECK + 0.42, 26.55], face: '-z', size: [0.2, 0.06], color: 0x2a2622, d: 0.014 }, // … and the crack
  ...RACK,
  ...SIGNS,
];

// ── around it ──────────────────────────────────────────────────────────────
// The machines the robots come from: cranes on legs, a drop tower, halls.
const HALL = 0xd2c0a2;
function hall(out: SkyProp[], x0: number, z0: number, x1: number, z1: number, h: number, color: number) {
  out.push(prop(x0, 0, z0, x1, h, z1, color), prop(x0 - 0.4, h, z0 - 0.4, x1 + 0.4, h + 0.8, z1 + 0.4, 0xe4d6be));
  const n = Math.floor((x1 - x0) / 12);
  const face = z0 > 0 ? z0 - 0.15 : z1;
  for (let i = 0; i < n; i++) out.push(prop(x0 + 4 + i * 12, 0, face, x0 + 10 + i * 12, h * 0.6, face + 0.15, 0x5a4a40));
}
function crane(out: SkyProp[], x: number, z: number, w: number, h: number, color: number, load: number) {
  for (const s of [-1, 1]) {
    out.push(prop(x + s * w / 2 - 1, 0, z - 5, x + s * w / 2 + 1, h, z - 3, color), prop(x + s * w / 2 - 1, 0, z + 3, x + s * w / 2 + 1, h, z + 5, color));
    out.push(prop(x + s * w / 2 - 1.2, 0, z - 7, x + s * w / 2 + 1.2, 1.6, z + 7, DARK));
  }
  out.push(prop(x - w / 2 - 5, h, z - 1.6, x + w / 2 + 5, h + 3, z + 1.6, color));
  const t = x + load * w * 0.3;
  out.push(prop(t - 2, h - 1.4, z - 2.4, t + 2, h, z + 2.4, DARK), prop(t - 0.2, h - 9, z - 0.2, t + 0.2, h - 1.4, z + 0.2, DARK));
  // A robot on the hook, as big as a house.
  out.push(prop(t - 1.6, h - 12, z - 1.4, t + 1.6, h - 9, z + 1.4, CREAM), prop(t - 2.6, h - 18, z - 1.6, t + 2.6, h - 12.5, z + 1.6, CREAM));
  out.push(prop(t - 4, h - 18, z - 1, t - 2.9, h - 12.6, z + 1, DARK), prop(t + 2.9, h - 18, z - 1, t + 4, h - 12.6, z + 1, DARK));
  out.push(prop(t - 2.2, h - 24.5, z - 1.2, t - 0.4, h - 18, z + 1.2, DARK), prop(t + 0.4, h - 24.5, z - 1.2, t + 2.2, h - 18, z + 1.2, DARK));
}
function bands(out: SkyProp[], x: number, z: number, w: number, h: number, n: number, a: number, b: number) {
  for (let i = 0; i < n; i++) out.push(prop(x - w / 2, (h * i) / n, z - w / 2, x + w / 2, (h * (i + 1)) / n, z + w / 2, i % 2 ? b : a));
}
function around(): SkyProp[] {
  const out: SkyProp[] = [];
  // Lawns, a test road around the fence, trees.
  const FAR = 400;
  const LAWN = 0x5c7a42;
  const ROAD = 0x57504a;
  const frame = (x: number, z: number, X: number, Z: number, top: number, color: number) =>
    out.push(prop(-X, top - 0.2, -Z, X, top, -z, color), prop(-X, top - 0.2, z, X, top, Z, color), prop(-X, top - 0.2, -z, -x, top, z, color), prop(x, top - 0.2, -z, X, top, z, color));
  frame(48, 40, FAR, FAR, -0.03, LAWN);
  frame(52, 44, 62, 54, -0.02, ROAD);
  for (let x = -54; x < 54; x += 6) for (const s of [-1, 1]) out.push(prop(x, -0.21, s * 49 - 0.15, x + 3, -0.01, s * 49 + 0.15, CREAM));
  for (let z = -42; z < 42; z += 6) for (const s of [-1, 1]) out.push(prop(s * 57 - 0.15, -0.21, z, s * 57 + 0.15, -0.01, z + 3, CREAM));
  const tree = (x: number, z: number, h: number, r: number) => {
    out.push(prop(x - 0.4, 0, z - 0.4, x + 0.4, h * 0.5, z + 0.4, 0x5a4436), prop(x - r, h * 0.32, z - r, x + r, h * 0.68, z + r, 0x3f6238));
    out.push(prop(x - r * 0.72, h * 0.62, z - r * 0.8, x + r * 0.8, h * 0.88, z + r * 0.7, 0x4b7040), prop(x - r * 0.44, h * 0.84, z - r * 0.4, x + r * 0.4, h, z + r * 0.46, 0x587e48));
  };
  for (const [x, z, h, r] of [[-68, -34, 12, 4], [-70, 34, 14, 4.5], [-44, 62, 12, 4], [-18, 66, 14, 4.5], [18, 64, 12, 4], [52, 62, 15, 5], [72, 8, 13, 4], [70, -8, 11, 3.5], [-20, -64, 14, 4.5], [-6, -70, 12, 4], [66, 50, 12, 4]]) tree(x, z, h, r);
  crane(out, 26, -74, 44, 34, OCHRE, 0.6);
  crane(out, -84, 4, 40, 30, OCHRE, -0.5);
  bands(out, 74, -30, 7, 44, 7, RED, CREAM);
  bands(out, -62, -58, 6, 32, 5, CREAM, RED);
  hall(out, -140, -120, -60, -96, 17, HALL);
  hall(out, 56, -118, 124, -92, 14, HALL);
  hall(out, -70, 92, 10, 118, 13, HALL);
  hall(out, 26, 88, 96, 112, 18, 0xc8b290);
  bands(out, 84, 34, 5, 26, 5, CREAM, BLUE);
  return out;
}

export const LAB: WorldTheme = {
  id: 'lab',
  textures: TEXTURES,
  openSky: true,
  perimeterTop: 4.5,
  slots: {
    ...METAL,
    floor: { metalness: 0, normalScale: 0.5, ao: 0.5 },
    wall: { metalness: 0, normalScale: 0.5, ao: 0.6 },
    ceiling: { metalness: 0.3, normalScale: 0.8, ao: 0.7 },
    platform: { metalness: 0, normalScale: 0.6, ao: 0.6 },
    cover: { metalness: 0, normalScale: 0.4, ao: 0.4 },
    tower: { metalness: 0, normalScale: 0.6, ao: 0.6 },
  },
  slotFor: (i, b, k) => (b.tag && (SLOT[b.tag] ?? (/^(leg|gate)-/.test(b.tag) ? 'cover' : null))) || defaultSlot(i, b, k),
  tintFor: (_i, b) => (b.tag ? TINT[b.tag] ?? null : null),
  faceLook,
  trim: null,
  dress: { slot: 'cover', tint: CREAM, bright: 1, crown: { h: 0.35, d: 0.08 } },
  inlays: PAINT,
  decor: NUMBERS,
  marks: { inlays: PAINT, decor: SIGNS },
  skyline: around(),
  // Two lamps under the house's roof: a robot in a doorway stands before a lit wall.
  lights: [-28.4, -24, -19.6].map((x) => downLight([x, DECK + 3, -2.2], 0xffd9a8, 26, 9, { size: [1.6, 0.5], angle: 1.35 })),
  bake: {
    ambientUp: 0xd6d0cc, ambientDown: 0xb09c88, ambient: 0.4,
    sky: { color: 0xb4c8e8, intensity: 0.8 },
    ao: { radius: 2.2, strength: 0.7 },
    sunShadow: true, sunIgnorePerimeter: true, sunIgnoreCeiling: false,
    texel: 0.55,
    maxTexels: 200_000,
  },
  sun: { dir: norm([0.5, 0.62, 0.55]), color: 0xffe6c4, intensity: 2.7, mapScale: 1.0 },
  hemi: { sky: 0xc4d4ec, ground: 0x7a6a58, intensity: 0.6, mapScale: 0.2 },
  fill: { dir: norm([-0.6, 0.35, -0.5]), color: 0xa8b8f0, intensity: 0.35, mapScale: 0.35 },
  env: { intensity: 0.4, mapScale: 0.7 },
  worldSaturation: 0.95,
  satCap: 0.74,
  shadowBox: 90,
  exposure: 1.0,
  fog: { color: 0xb4cadc, near: 110, far: 380 },
  background: 0x8fb4dc,
  sky: { mode: 'lab', top: 0x2460ac, horizon: 0xb4d2ea, clouds: 0xd6e6f2 },
};
