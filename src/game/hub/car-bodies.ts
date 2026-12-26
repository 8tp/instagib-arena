// The cars one can own (cars.ts), as shapes: chunky, of no make. Nose to -z, the trunk at +z,
// where things are shown. All of them stand in one and the same box, and all show at the same
// places, so no spot on the lot is better than another.
import type { Glows, P3, Solid } from './shapes';

// Colors that are not colors: whatever the owner's robot is painted with, full, darker, darkest.
export const PAINT = -1, DEEP = -2, SHADE = -3;
export const CHROME = 0xd4d8dc, STEEL = 0x59606c, RUBBER = 0x1b1b20, PLASTIC = 0x26272e, GOLD = 0xe2a636, CREAM = 0xefe3cb, CLOTH = 0x3b2b44, DARK = 0x111116;
const GLASS_TOP = 0x5a708f, GLASS_LOW = 0x1a2233, GRAY = 0x8f949d;
const LIT = [0x50305a, 0x50305a, 0xe0935a, 0xe0935a]; // the wall behind the things: evening below, lamps above
const HEAD = 0xffe6bd, TAIL = 0xff2a1a, AMBER = 0xff9a30, WARM = 0xffc46a;

// Where things stand in an open trunk, and what goes round it.
export const SHOW = { x: [-0.58, 0, 0.58], y: 0.7, z: 1.72, back: 1.1, end: 2.3, side: 0.86, tag: { y: 0.51, w: 0.555, h: 0.32, z: 2.35 }, sign: { y: 2.42, w: 1.96, h: 0.6 } } as const;

type Body = {
  draw: (s: Solid, g: Glows, open: boolean) => void;
  sign: number; // z of the sign over it
};
// From some way off nobody counts the spokes: fewer corners on whatever is round.
let fine = true;
const sides = (n: number): number => (fine ? n : Math.ceil(n * 0.55));

// ── Parts ───────────────────────────────────────────────────────────────────
// A slice across: `b` its underside, the flank up to `m`, then a shoulder in to `top` at `t`, and
// a low crown. Strips, from the left sill up: 1 flank, 2 shoulder, 4 and 6 the two stripes.
function across(z: number, b: number, m: number, t: number, w: number, top: number, crown = 0.03): P3[] {
  const half: [number, number][] = [[w * 0.9, b], [w, b + 0.1], [w, m], [top, t], [0.36, t + crown * 0.75], [0.12, t + crown]];
  return [...half.map(([x, y]): P3 => [-x, y, z]), ...half.reverse().map(([x, y]): P3 => [x, y, z])];
}
type Cut = Parameters<typeof across>;
const hull = (s: Solid, cuts: readonly Cut[], stripe = PAINT) => s.loft(cuts.map((c) => across(...c)), (i) => (i === 4 || i === 6 ? stripe : i === 0 || i === 10 || i === 11 ? SHADE : PAINT));

// Part of a four-cornered piece (low left, low right, top right, top left), a hair before it.
function pane(s: Solid, q: readonly P3[], u0: number, u1: number, v0: number, v1: number, from: P3, top = GLASS_TOP, low = GLASS_LOW, out = 0.012): void {
  const at = (u: number, v: number): P3 => [0, 1, 2].map((i) => (q[0][i] * (1 - u) + q[1][i] * u) * (1 - v) + (q[3][i] * (1 - u) + q[2][i] * u) * v) as unknown as P3;
  const [a, b, c, d] = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
  const n = [(b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  const k = (n[0] * (a[0] - from[0]) + n[1] * (a[1] - from[1]) + n[2] * (a[2] - from[2]) < 0 ? -out : out) / l;
  s.flat([a, b, c, d].map((p): P3 => [p[0] + n[0] * k, p[1] + n[1] * k, p[2] + n[2] * k]), [low, low, top, top], from);
}

// The part with the windows, its corners broken: [z at its foot, z at the roof] in front and behind.
type House = { y: [number, number]; front: [number, number]; rear: [number, number]; w: [number, number]; roof?: number; split?: number; stripe?: number; blind?: boolean };
function house(s: Solid, { y: [y0, y1], front, rear, w, roof = PAINT, split = 0, stripe, blind }: House): void {
  const c = 0.09, mid: P3 = [0, (y0 + y1) / 2, (front[1] + rear[1]) / 2];
  const ring = (x: number, y: number, a: number, b: number): P3[] => [[-x + c, y, a], [x - c, y, a], [x, y, a + c], [x, y, b - c], [x - c, y, b], [-x + c, y, b], [-x, y, b - c], [-x, y, a + c]];
  const lo = ring(w[0], y0, front[0], rear[0]), hi = ring(w[1], y1, front[1], rear[1]), top = ring(w[1] - 0.09, y1 + 0.07, front[1] + 0.1, rear[1] - 0.09);
  s.loft([lo, hi], PAINT, { ends: false, from: mid }).loft([hi, top], roof, { from: mid });
  const face = (i: number): P3[] => [lo[i], lo[i + 1], hi[i + 1], hi[i]];
  pane(s, face(0), 0.03, 0.97, 0.08, 0.95, mid);
  if (blind) pane(s, face(4), 0.03, 0.97, 0, 0.95, mid, CLOTH, DARK);
  else pane(s, face(4), 0.05, 0.95, 0.12, 0.93, mid);
  for (const i of [2, 6]) {
    const at = (a: number, b: number) => (i === 2 ? pane(s, face(i), a, b, 0.1, 0.93, mid) : pane(s, face(i), 1 - b, 1 - a, 0.1, 0.93, mid));
    if (split) { at(0.03, split - 0.03); at(split + 0.03, 0.95); } else at(0.03, 0.95);
  }
  if (stripe !== undefined) for (const k of [-1, 1]) s.flat([[k * 0.12, y1 + 0.075, front[1] + 0.1], [k * 0.36, y1 + 0.075, front[1] + 0.1], [k * 0.36, y1 + 0.075, rear[1] - 0.09], [k * 0.12, y1 + 0.075, rear[1] - 0.09]], stripe, [0, 0, 0]);
}

// A wheel with a rim: `look` its spokes. It stands out a little from the flank at `x`.
type Rim = { tint: number; spokes: number; wide: number; dish?: number };
function wheel(s: Solid, k: number, x: number, z: number, r: number, thick: number, rim: Rim, knobs = 0): void {
  const n = sides(18), o = x + 0.035;
  const ring = (at: number, q: number): P3[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [k * at, r + Math.sin(a) * q, z + Math.cos(a) * q]; });
  const on = (a: number, q: number, at: number): P3 => [k * at, r + Math.sin(a) * q, z + Math.cos(a) * q];
  s.loft([ring(o - thick, r * 0.93), ring(o - thick + 0.05, r), ring(o - 0.05, r), ring(o, r * 0.92), ring(o + 0.012, r * 0.7)], RUBBER, { ends: false, from: [k * (o - thick / 2), r, z] });
  s.loft([ring(o + 0.012, r * 0.7), ring(o - 0.03, r * 0.62)], rim.tint, { ends: false, from: [k * (o + 0.5), r, z] });
  const dish = o - 0.03 - (rim.dish ?? 0.03);
  s.flat(ring(dish, r * 0.64), DARK, [0, r, z]);
  const all = fine ? rim.spokes : Math.min(5, rim.spokes);
  for (let i = 0; i < all; i++) {
    const a = ((i + 0.25) / all) * Math.PI * 2, w = (rim.wide * rim.spokes) / all;
    s.loft([[on(a - w, r * 0.66, dish), on(a - w * 0.55, r * 0.66, o - 0.012), on(a + w * 0.55, r * 0.66, o - 0.012), on(a + w, r * 0.66, dish)], [on(a - w * 2.2, r * 0.14, dish), on(a - w * 1.6, r * 0.14, o - 0.004), on(a + w * 1.6, r * 0.14, o - 0.004), on(a + w * 2.2, r * 0.14, dish)]], rim.tint, { ends: false });
  }
  if (!fine) return;
  s.round('x', [k * (o - 0.02), r, z], r * 0.17, 0.03, 8, rim.tint);
  for (let i = 0; i < knobs; i++) { // what a pickup needs in mud
    const a = ((i + 0.5) / knobs) * Math.PI * 2, d = 0.09, [p, q] = [r * 0.97, r + 0.028];
    const end = (at: number): P3[] => [on(a - d, p, at), on(a + d, p, at), on(a + d * 0.8, q, at), on(a - d * 0.8, q, at)];
    s.loft([end(o - thick + 0.03), end(o - 0.02)], RUBBER);
  }
}
// The arch over a wheel: from `inner` out to `outer`, `lift` thick. The dark of the well is behind it.
function arch(s: Solid, k: number, z: number, r: number, inner: number, outer: number, lift: number, tint: number, wall: number): void {
  const n = sides(9), q = r + 0.055, low = -0.28;
  const pt = (a: number, d: number, x: number): P3 => [k * x, r + Math.sin(a) * d, z + Math.cos(a) * d];
  const rings = Array.from({ length: n + 1 }, (_, i) => {
    const a = low + ((Math.PI - 2 * low) * i) / n;
    return [pt(a, q, inner), pt(a, q, outer), pt(a, q + lift * 0.55, outer), pt(a, q + lift, outer - Math.min(0.12, lift)), pt(a, q + lift, inner)];
  });
  s.loft(rings, tint, { from: [k * ((inner + outer) / 2), r, z] });
  s.flat(Array.from({ length: n + 1 }, (_, i) => pt(low + ((Math.PI - 2 * low) * i) / n, q + 0.01, wall + 0.006)), DARK, [0, r, z]);
}
type Corner = { z: number; r: number; wide: number; arch: [inner: number, outer: number, lift: number, tint: number] };
function corners(s: Solid, all: readonly [Corner, Corner], wall: number, rim: Rim, knobs = 0): void {
  for (const c of all) for (const k of [-1, 1]) {
    arch(s, k, c.z, c.r, ...c.arch, wall);
    wheel(s, k, c.arch[1] - 0.04, c.z, c.r, c.wide, rim, knobs);
  }
}
function lamp(s: Solid, g: Glows, x: number, y: number, z: number, r: number, hex: number, level: number, k = -1, rim = CHROME): void {
  const ring = (q: number, at: number): P3[] => Array.from({ length: sides(12) }, (_, i) => { const a = ((i + 0.5) / sides(12)) * Math.PI * 2; return [x + Math.cos(a) * q, y + Math.sin(a) * q, at]; });
  s.loft([ring(r * 1.22, z - k * 0.06), ring(r * 1.22, z), ring(r, z + k * 0.02)], rim, { ends: false, from: [x, y, z - k * 0.3] });
  g.disc('z', [x, y, z + k * 0.012], r, hex, level, sides(12));
}
function mirrors(s: Solid, x: number, y: number, z: number, tint = PAINT): void {
  if (!fine) return;
  for (const k of [-1, 1]) s.rod([k * (x - 0.1), y - 0.05, z], [k * (x + 0.06), y, z], 0.04, PLASTIC).loft([[[k * x, y - 0.04, z - 0.05], [k * (x + 0.16), y - 0.03, z - 0.02], [k * (x + 0.16), y + 0.09, z - 0.02], [k * x, y + 0.1, z - 0.05]], [[k * x, y - 0.05, z + 0.05], [k * (x + 0.17), y - 0.04, z + 0.05], [k * (x + 0.17), y + 0.1, z + 0.05], [k * x, y + 0.11, z + 0.05]]], tint);
}

// A small lamp round an open trunk.
function dot(g: Glows, c: P3): void {
  if (fine) g.bulb(c, 0.034, WARM, 2.6);
  else g.flat([[c[0] - 0.036, c[1], c[2] + 0.02], [c[0], c[1] - 0.04, c[2] + 0.02], [c[0] + 0.036, c[1], c[2] + 0.02], [c[0], c[1] + 0.036, c[2] + 0.02]], WARM, 2.6);
}
// Behind an open bed: a lit wall in its hoop, lamps along it.
function lit(g: Glows): void {
  for (let i = 0; i <= 6; i++) dot(g, [-0.78 + i * 0.26, 1.98, 1.04]);
  for (let i = 0; i < 3; i++) for (const k of [-1, 1]) dot(g, [k * (0.89 - i * 0.022), 1.32 + i * 0.22, 1.05]);
  g.flat([[-0.84, 0.74, 1.0], [0.84, 0.74, 1.0], [0.78, 1.94, 1.0], [-0.78, 1.94, 1.0]], LIT, 0.62);
}
// What is behind when it is open: a floor, two walls with a lamp at the end of each, and a panel for
// the tags. `flank`: how far out the body is there, `top` how high.
function trunk(s: Solid, g: Glows, flank: number, top: number, b: number, lid: 'lid' | 'hatch' | 'none' = 'lid'): void {
  const { side, back, end, y } = SHOW;
  for (const k of [-1, 1]) {
    const wall = (z: number, w: number): P3[] => [[k * side, b, z], [k * (w - 0.03), b, z], [k * w, b + 0.1, z], [k * w, top - 0.1, z], [k * (w - 0.05), top, z], [k * side, top, z]];
    s.loft([wall(back, flank), wall(end - 0.1, flank), wall(end, flank - 0.03)], PAINT);
    g.box(k * (side + 0.02), y - 0.1, end + 0.004, k * (flank - 0.05), top - 0.08, end + 0.03, TAIL, 2.6);
  }
  s.block(-side, y - 0.1, back, side, y, end - 0.09, CLOTH).block(-side, b, end - 0.08, side, y, end, PAINT).block(-side, y, end - 0.08, side, y + 0.03, end + 0.02, CHROME);
  s.block(-side, y, back - 0.04, side, top + 0.02, back + 0.02, CLOTH);
  g.flat([[-side, y, back + 0.026], [side, y, back + 0.026], [side, top + 0.02, back + 0.026], [-side, top + 0.02, back + 0.026]], 0x50305a, 0.62);
  if (lid === 'none') return;
  const [y0, z0, y1, z1] = lid === 'lid' ? [top, back + 0.04, 2.06, back - 0.16] : [1.8, back - 0.02, 2.1, back + 0.42];
  const w0 = lid === 'lid' ? 0.93 : 0.8, w1 = 0.86;
  const d = lid === 'lid' ? [0, -0.07] : [0.07, -0.04];
  const plate = (y: number, z: number, w: number, o: number): P3[] => [[-w, y, z], [w, y, z], [w - 0.03, y + d[0] * o, z + d[1] * o], [-w + 0.03, y + d[0] * o, z + d[1] * o]];
  s.loft([plate(y0, z0, w0, 1), plate(y1, z1, w1, 1)], PAINT);
  const at = (u: number, v: number, off = 0.012): P3 => [u * (w0 + (w1 - w0) * v), y0 + (y1 - y0) * v - (lid === 'lid' ? 0 : off), z0 + (z1 - z0) * v + (lid === 'lid' ? off : 0)];
  g.flat([at(-0.94, 0.05), at(0.94, 0.05), at(0.94, 0.95), at(-0.94, 0.95)], LIT, 0.62);
  const n = 5, m = 4;
  for (let i = 0; i <= n; i++) dot(g, at((i / n) * 1.8 - 0.9, 0.93, 0.03));
  for (let i = 0; i < m; i++) for (const k of [-1, 1]) dot(g, at(k * 0.9, 0.1 + (0.83 * i) / m, 0.03));
}

// ── The cars ────────────────────────────────────────────────────────────────
const hatchback: Body = {
  sign: 1.42,
  draw(s, g, open) {
    hull(s, [[-2.06, 0.46, 0.62, 0.76, 0.84, 0.72], [-1.94, 0.36, 0.72, 0.9, 0.95, 0.8], [-1.6, 0.32, 0.8, 0.98, 0.98, 0.85], [-0.95, 0.32, 0.88, 1.03, 1, 0.88], ...(open ? [[1.1, 0.32, 0.88, 1.03, 1, 0.9] as Cut] : [[1.98, 0.32, 0.88, 1.03, 0.99, 0.9], [2.12, 0.42, 0.84, 1, 0.94, 0.86]] as Cut[])]);
    house(s, { y: [1.01, 1.7], front: [-1.02, -0.52], rear: open ? [1.12, 1.06] : [2.06, 1.72], w: [0.94, 0.81], roof: CREAM, split: open ? 0.52 : 0.4, blind: open });
    for (const k of [-1, 1]) {
      lamp(s, g, k * 0.64, 0.69, -2.0, 0.185, HEAD, 3);
      s.rod([k * 0.62, 1.83, -0.2], [k * 0.62, 1.83, open ? 0.9 : 1.5], 0.045, CHROME);
      for (const z of [-0.15, open ? 0.85 : 1.45]) s.rod([k * 0.62, 1.74, z], [k * 0.62, 1.84, z], 0.05, CHROME);
      s.block(k * 0.995, 0.6, -0.98, k * 1.022, 0.66, 0.98, CHROME).block(k * 0.8, 0.28, -0.98, k * 1.03, 0.4, 1, PLASTIC);
      s.block(k * 1.004, 0.86, -0.08, k * 1.03, 0.9, 0.14, CHROME);
      if (!open) g.box(k * 0.74, 0.7, 2.11, k * 0.9, 0.94, 2.13, TAIL, 2.4);
    }
    s.block(-0.4, 0.6, -2.085, 0.4, 0.78, -2.04, DARK).block(-0.42, 0.67, -2.1, 0.42, 0.71, -2.05, CHROME);
    s.block(-0.97, 0.32, -2.2, 0.97, 0.5, -1.92, CREAM).block(-0.36, 0.36, -2.215, 0.36, 0.44, -2.19, DARK);
    for (const k of [-1, 1]) g.disc('z', [k * 0.6, 0.41, -2.21], 0.055, AMBER, 2, 8);
    if (!open) s.block(-0.97, 0.32, 2.06, 0.97, 0.5, 2.26, CREAM);
    mirrors(s, 0.98, 1.12, -0.7, CREAM);
    corners(s, [{ z: -1.32, r: 0.4, wide: 0.3, arch: [0.93, 1.05, 0.09, PLASTIC] }, { z: 1.4, r: 0.4, wide: 0.3, arch: [0.93, 1.05, 0.09, PLASTIC] }], 1, { tint: CREAM, spokes: 8, wide: 0.13 });
    if (open) trunk(s, g, 1, 1.03, 0.34, 'hatch');
  },
};

const pickup: Body = {
  sign: 0.98,
  draw(s, g, open) {
    hull(s, [[-2.26, 0.62, 0.92, 1.08, 0.9, 0.82], [-2.16, 0.5, 1.02, 1.2, 0.97, 0.89], [-1.05, 0.48, 1.06, 1.26, 0.99, 0.91], [0.5, 0.48, 1.06, 1.26, 0.99, 0.91]]);
    house(s, { y: [1.24, 1.9], front: [-1.08, -0.72], rear: [0.44, 0.38], w: [0.94, 0.85], split: 0.58 });
    // the bed
    for (const k of [-1, 1]) {
      s.block(k * 0.87, 0.48, 0.5, k * 0.99, 1.16, 2.28, PAINT).block(k * 0.85, 1.14, 0.5, k * 1.01, 1.21, 2.28, PLASTIC);
      s.block(k * 0.8, 0.3, -0.85, k * 1.12, 0.38, 0.85, STEEL).rod([k * 0.86, 0.34, -0.7], [k * 0.86, 0.52, -0.7], 0.06, STEEL).rod([k * 0.86, 0.34, 0.7], [k * 0.86, 0.52, 0.7], 0.06, STEEL);
      s.block(k * 0.985, 0.98, -0.05, k * 1.02, 1.03, 0.2, CHROME);
      s.block(k * 0.46, 0.8, -2.29, k * 0.82, 1.03, -2.24, CHROME);
      g.box(k * 0.49, 0.83, -2.31, k * 0.79, 1, -2.28, HEAD, 2.8).box(k * 0.89, 0.72, 2.28, k * 0.98, 1.08, 2.31, TAIL, 2.6);
    }
    s.block(-0.86, 0.6, 0.5, 0.86, 0.7, 2.28, PLASTIC);
    for (let i = 0; i < 7; i++) s.block(-0.78 + i * 0.24, 0.7, 0.55, -0.66 + i * 0.24, 0.72, 2.2, STEEL);
    if (open) s.block(-0.86, 0.36, 2.22, 0.86, 0.7, 2.3, PAINT).block(-0.86, 0.7, 2.2, 0.86, 0.73, 2.32, CHROME);
    else s.block(-0.86, 0.48, 2.2, 0.86, 1.16, 2.3, PAINT).block(-0.7, 0.74, 2.3, 0.7, 0.98, 2.312, DEEP);
    // a face that has seen worse
    s.block(-0.42, 0.66, -2.3, 0.42, 1.03, -2.22, DARK);
    for (let i = 0; i < 5; i++) s.block(-0.36 + i * 0.165, 0.66, -2.32, -0.3 + i * 0.165, 1.03, -2.28, CHROME);
    s.block(-1, 0.42, -2.4, 1, 0.62, -2.2, PLASTIC).block(-0.98, open ? 0.22 : 0.42, 2.26, 0.98, open ? 0.34 : 0.54, 2.4, PLASTIC);
    for (const k of [-1, 1]) s.rod([k * 0.5, 0.5, -2.42], [k * 0.44, 1.12, -2.44], 0.07, STEEL);
    s.rod([-0.47, 1.12, -2.44], [0.47, 1.12, -2.44], 0.07, STEEL).rod([-0.48, 0.84, -2.44], [0.48, 0.84, -2.44], 0.06, STEEL);
    // lamps on its roof
    s.block(-0.72, 1.98, -0.62, 0.72, 2.03, -0.5, PLASTIC);
    for (let i = 0; i < 5; i++) lamp(s, g, -0.58 + i * 0.29, 2.12, -0.62, 0.095, HEAD, 2.4, -1, PLASTIC);
    mirrors(s, 0.98, 1.38, -0.72, PLASTIC);
    corners(s, [{ z: -1.42, r: 0.48, wide: 0.36, arch: [0.9, 1.1, 0.11, PLASTIC] }, { z: 1.42, r: 0.48, wide: 0.36, arch: [0.9, 1.1, 0.11, PLASTIC] }], 0.99, { tint: STEEL, spokes: 6, wide: 0.2 }, 16);
    // a hoop over the bed, lamps along it
    for (const k of [-1, 1]) s.rod([k * 0.93, 1.16, 0.98], [k * 0.84, 2.06, 0.98], 0.09, PLASTIC).rod([k * 0.92, 1.2, 0.56], [k * 0.86, 1.86, 0.94], 0.06, PLASTIC);
    s.rod([-0.86, 2.06, 0.98], [0.86, 2.06, 0.98], 0.09, PLASTIC);
    if (!open) return;
    lit(g);
  },
};

const muscle: Body = {
  sign: 1,
  draw(s, g, open) {
    const stripe = CREAM;
    hull(s, [[-2.32, 0.42, 0.68, 0.8, 0.94, 0.86], [-2.2, 0.3, 0.72, 0.89, 0.98, 0.88], [-1, 0.27, 0.74, 0.94, 0.98, 0.86], [-0.4, 0.27, 0.75, 0.96, 0.99, 0.86], ...(open ? [[1.1, 0.28, 0.8, 1, 1.03, 0.9] as Cut] : [[1.4, 0.28, 0.8, 1, 1.03, 0.9], [2.2, 0.32, 0.8, 1.02, 1, 0.9], [2.34, 0.44, 0.84, 1.1, 0.94, 0.88]] as Cut[])], stripe);
    house(s, { y: [0.95, 1.4], front: [-0.52, 0.04], rear: open ? [1.1, 1] : [1.86, 1], w: [0.88, 0.73], stripe, split: 0.62, blind: open });
    // the scoop, open at the front
    s.loft([[[-0.27, 0.92, -1.62], [0.27, 0.92, -1.62], [0.24, 1.13, -1.56], [-0.24, 1.13, -1.56]], [[-0.3, 0.94, -1.1], [0.3, 0.94, -1.1], [0.26, 1.13, -1.1], [-0.26, 1.13, -1.1]], [[-0.3, 0.95, -0.62], [0.3, 0.95, -0.62], [0.26, 0.98, -0.6], [-0.26, 0.98, -0.6]]], DEEP);
    s.flat([[-0.22, 0.97, -1.63], [0.22, 0.97, -1.63], [0.2, 1.1, -1.595], [-0.2, 1.1, -1.595]], DARK, [0, 1, 0]);
    // a dark mouth from side to side, four lamps in it
    s.block(-0.84, 0.48, -2.37, 0.84, 0.76, -2.28, DARK).block(-0.88, 0.76, -2.39, 0.88, 0.8, -2.26, CHROME).block(-0.88, 0.44, -2.39, 0.88, 0.48, -2.26, CHROME);
    for (const y of [0.55, 0.62, 0.69]) s.block(-0.3, y, -2.385, 0.3, y + 0.02, -2.36, STEEL);
    for (const k of [-1, 1]) {
      for (const x of [0.44, 0.7]) lamp(s, g, k * x, 0.62, -2.39, 0.1, HEAD, 3);
      s.round('z', [k * 1.02, 0.25, 0.1], 0.055, 0.72, 8, CHROME).round('z', [k * 1.02, 0.25, 0.84], 0.045, 0.02, 8, DARK);
      s.block(k * 0.985, 0.66, -0.72, k * 1.008, 0.72, -0.44, DARK).block(k * 0.985, 0.56, -0.72, k * 1.008, 0.62, -0.44, DARK);
      if (!open) for (const x of [0.44, 0.62, 0.8]) g.box(k * x - 0.07, 0.78, 2.34, k * x + 0.07, 0.92, 2.37, TAIL, 2.6);
    }
    s.block(-0.92, 0.26, -2.36, 0.92, 0.36, -2.1, SHADE).block(-0.98, open ? 0.22 : 0.4, 2.3, 0.98, open ? 0.33 : 0.52, 2.42, CHROME);
    mirrors(s, 0.9, 1.04, -0.3, DEEP);
    corners(s, [{ z: -1.52, r: 0.385, wide: 0.28, arch: [0.6, 1.02, 0.1, PAINT] }, { z: 1.4, r: 0.43, wide: 0.42, arch: [0.6, 1.1, 0.12, PAINT] }], 0.99, { tint: CHROME, spokes: 5, wide: 0.22, dish: 0.06 });
    if (open) trunk(s, g, 1.03, 1, 0.3);
  },
};

const sports: Body = {
  sign: 1,
  draw(s, g, open) {
    hull(s, [[-2.32, 0.28, 0.42, 0.5, 0.84, 0.66, 0.05], [-2.12, 0.22, 0.48, 0.62, 0.95, 0.74, 0.05], [-1.3, 0.2, 0.54, 0.74, 0.97, 0.66, 0.04], [-0.7, 0.2, 0.58, 0.82, 0.96, 0.72], [0.5, 0.2, 0.62, 0.87, 0.96, 0.78], ...(open ? [[1.1, 0.22, 0.66, 0.92, 1, 0.84] as Cut] : [[1.7, 0.22, 0.68, 0.93, 1.02, 0.84], [2.2, 0.28, 0.68, 0.9, 0.99, 0.82], [2.3, 0.38, 0.66, 0.84, 0.92, 0.8]] as Cut[])]);
    const [low, out] = open ? [0.27, 2.21] : [0.36, 2.32]; // the exhausts, clear of the tags
    house(s, { y: [0.82, 1.24], front: [-0.82, -0.1], rear: open ? [1.1, 0.8] : [1.7, 0.62], w: [0.82, 0.6], split: 0.6, blind: open });
    for (const k of [-1, 1]) {
      // lamps lie in the slope of the fenders
      const eye: P3[] = [[k * 0.5, 0.6, -2.15], [k * 0.86, 0.54, -2.14], [k * 0.9, 0.73, -1.9], [k * 0.6, 0.74, -1.9]];
      s.loft([eye.map((p): P3 => [p[0], p[1] - 0.12, p[2] + 0.05]), eye.map((p): P3 => [p[0], p[1] + 0.02, p[2]])], DARK);
      g.flat(eye.map((p): P3 => [p[0] * 0.985 + k * 0.01, p[1] + 0.034, p[2] - 0.004]), HEAD, 2.7);
      // air for what is behind the seats
      s.flat([[k * 0.985, 0.36, 0.42], [k * 0.985, 0.36, 0.98], [k * 0.99, 0.74, 0.98], [k * 0.985, 0.62, 0.3]], DARK, [0, 0.5, 0.6]);
      s.loft([[[k * 0.96, 0.32, 0.3], [k * 1.03, 0.32, 0.34], [k * 1.03, 0.38, 0.32], [k * 0.96, 0.4, 0.28]], [[k * 0.96, 0.58, 0.04], [k * 1.02, 0.6, 0.08], [k * 1.02, 0.66, 0.06], [k * 0.96, 0.66, 0.02]]], DEEP);
      s.block(k * 0.94, 0.18, -0.95, k * 1.04, 0.28, 0.95, PLASTIC);
      s.round('z', [k * 0.16, low, out], 0.07, 0.09, 10, CHROME).round('z', [k * 0.16, low, out + 0.1], 0.05, 0.01, 10, DARK);
      if (!open) for (const x of [0.52, 0.76]) lamp(s, g, k * x, 0.7, 2.31, 0.085, TAIL, 2.6, 1, PLASTIC);
    }
    s.block(-0.55, 0.32, -2.36, 0.55, 0.46, -2.24, DARK).loft([across(-2.42, 0.17, 0.2, 0.215, 0.8, 0.7, 0), across(-2.0, 0.17, 0.2, 0.215, 1.02, 0.9, 0)], PLASTIC);
    s.block(-0.86, 0.14, 2.22, 0.86, 0.22, 2.4, PLASTIC);
    // the wing: on the tail, or on the lid when that is up
    const [wy, wz] = open ? [2.1, 0.92] : [1.24, 2.12];
    if (!open) for (const k of [-1, 1]) s.loft([[[k * 0.6, 0.88, 1.95], [k * 0.65, 0.88, 1.95], [k * 0.65, 0.88, 2.2], [k * 0.6, 0.88, 2.2]], [[k * 0.6, wy, wz - 0.1], [k * 0.65, wy, wz - 0.1], [k * 0.65, wy, wz + 0.12], [k * 0.6, wy, wz + 0.12]]], PLASTIC);
    if (!open) {
      const blade = (x: number, up: number): P3[] => [[x, wy + up, wz - 0.2], [x, wy + up + 0.05, wz - 0.08], [x, wy + up + 0.1, wz + 0.2], [x, wy + up + 0.05, wz + 0.19]];
      s.loft([blade(-1, 0.04), blade(-0.7, 0), blade(0.7, 0), blade(1, 0.04)], PAINT);
      for (const k of [-1, 1]) s.block(k * 0.99, wy - 0.06, wz - 0.24, k * 1.03, wy + 0.2, wz + 0.24, DEEP);
    }
    mirrors(s, 0.84, 0.96, -0.5);
    corners(s, [{ z: -1.4, r: 0.385, wide: 0.28, arch: [0.44, 1.02, 0.11, PAINT] }, { z: 1.4, r: 0.41, wide: 0.36, arch: [0.55, 1.09, 0.13, PAINT] }], 0.96, { tint: CHROME, spokes: 5, wide: 0.15 });
    if (open) trunk(s, g, 1, 0.92, 0.24);
  },
};

// A plate with four corners, `d` thick towards the middle of the car.
const plate = (s: Solid, q: readonly P3[], d: P3, tint: number) => s.loft([q, q.map((p): P3 => [p[0] + d[0], p[1] + d[1], p[2] + d[2]])], tint);

const supercar: Body = {
  sign: 1,
  draw(s, g, open) {
    hull(s, [[-2.4, 0.22, 0.3, 0.35, 0.8, 0.66], [-2.2, 0.17, 0.36, 0.45, 0.96, 0.76], [-1.35, 0.15, 0.44, 0.62, 0.97, 0.66], [-1, 0.15, 0.48, 0.7, 0.95, 0.68], [0.3, 0.15, 0.56, 0.82, 0.95, 0.72], ...(open ? [[1.1, 0.18, 0.7, 0.92, 1.04, 0.86] as Cut] : [[1.75, 0.18, 0.72, 0.93, 1.06, 0.86], [2.26, 0.3, 0.76, 0.94, 1.03, 0.86]] as Cut[])]);
    const [low, out, wide] = open ? [0.26, 2.22, 0.07] : [0.46, 2.3, 0.085]; // the exhausts
    house(s, { y: [0.7, 1.15], front: [-1.3, -0.26], rear: open ? [1.1, 0.55] : [1.6, 0.42], w: [0.76, 0.53], roof: DARK, split: 0.56, blind: open });
    for (const k of [-1, 1]) {
      // eyes: two thin cuts
      const cut: P3[] = [[k * 0.44, 0.47, -2.17], [k * 0.9, 0.42, -2.06], [k * 0.93, 0.56, -1.86], [k * 0.86, 0.53, -1.9]];
      s.flat(cut.map((p): P3 => [p[0], p[1] + 0.012, p[2]]), DARK, [0, 0, 0]);
      g.flat([[k * 0.48, 0.505, -2.15], [k * 0.88, 0.462, -2.05], [k * 0.89, 0.505, -1.99], [k * 0.56, 0.53, -2.09]], HEAD, 3);
      // the nose, two openings with a blade between
      s.flat([[k * 0.24, 0.2, -2.41], [k * 0.78, 0.2, -2.37], [k * 0.84, 0.31, -2.36], [k * 0.36, 0.31, -2.415]], DARK, [0, 0.25, 0]);
      // what it breathes through, as large as a door
      const mouth: P3[] = [[k * 1.01, 0.28, 0.5], [k * 1.06, 0.28, 0.98], [k * 1.06, 0.82, 0.98], [k * 0.99, 0.68, 0.16]];
      s.loft([mouth.map((p): P3 => [k * 0.9, p[1], p[2]]), mouth], PAINT, { ends: false });
      s.flat(mouth.map((p): P3 => [p[0] - k * 0.035, p[1], p[2]]), DARK, [0, 0.5, 0.6]);
      plate(s, [[k * 1.02, 0.24, 0.34], [k * 1.07, 0.24, 0.52], [k * 1.03, 0.76, 0.06], [k * 0.98, 0.72, -0.06]], [-k * 0.05, 0, 0], DEEP);
      s.loft([[[k * 0.94, 0.13, -1], [k * 1.05, 0.13, -1], [k * 1.03, 0.22, -1], [k * 0.94, 0.24, -1]], [[k * 0.94, 0.13, 0.98], [k * 1.12, 0.13, 0.98], [k * 1.1, 0.28, 0.98], [k * 0.94, 0.3, 0.98]]], PLASTIC);
      // doors: up when somebody shows something
      if (open) {
        s.flat([[k * 0.965, 0.26, -0.92], [k * 0.965, 0.26, 0.04], [k * 0.955, 0.58, 0.1], [k * 0.955, 0.52, -0.92]], DARK, [0, 0.4, -0.4]);
        const root: P3 = [k * 0.95, 0.62, -0.9];
        const door = (u: number, v: number): P3 => [root[0] + k * (0.3 * u + 0.1 * v), root[1] + 1.02 * u - 0.12 * v, root[2] + 0.3 * u + 0.42 * v];
        plate(s, [door(0, 0), door(0.08, 1), door(0.98, 1), door(1, 0.3), door(0.7, 0)], [-k * 0.06, 0.012, 0.012], PAINT);
        s.flat([door(0.35, 0.14), door(0.34, 0.5), door(0.86, 0.6), door(0.86, 0.3), door(0.68, 0.14)].map((p): P3 => [p[0] + k * 0.008, p[1] - 0.004, p[2] - 0.004]), GLASS_LOW, [0, 1, -0.4]);
      }
      if (!open) {
        g.box(k * 0.12, 0.8, 2.262, k * 0.98, 0.835, 2.285, TAIL, 2.8);
        plate(s, [[k * 0.96, 0.94, 1.86], [k * 1.02, 0.94, 2.3], [k * 1.02, 1.16, 2.42], [k * 0.96, 1.12, 2.2]], [-k * 0.05, 0, 0], DEEP);
      }
      s.round('z', [k * 0.13, low, out], wide, 0.08, 6, GOLD).round('z', [k * 0.13, low, out + 0.085], wide * 0.73, 0.01, 6, DARK);
    }
    if (!open) {
      for (let i = 0; i < 4; i++) s.loft([[[-0.5, 1.06 - i * 0.05, 0.72 + i * 0.26], [0.5, 1.06 - i * 0.05, 0.72 + i * 0.26], [0.5, 1.09 - i * 0.05, 0.76 + i * 0.26], [-0.5, 1.09 - i * 0.05, 0.76 + i * 0.26]], [[-0.52, 1.04 - i * 0.05, 0.92 + i * 0.26], [0.52, 1.04 - i * 0.05, 0.92 + i * 0.26], [0.52, 1.07 - i * 0.05, 0.92 + i * 0.26], [-0.52, 1.07 - i * 0.05, 0.92 + i * 0.26]]], DARK);
      const blade = (x: number, up: number): P3[] => [[x, 1.1 + up, 2.16], [x, 1.14 + up, 2.26], [x, 1.18 + up, 2.46], [x, 1.13 + up, 2.44]];
      s.loft([blade(-1.02, 0.02), blade(-0.5, -0.02), blade(0.5, -0.02), blade(1.02, 0.02)], PAINT);
      s.block(-0.98, 0.52, 2.24, 0.98, 0.76, 2.275, DARK);
    }
    for (let i = 0; i < 5; i++) s.block(-0.62 + i * 0.31 - 0.015, 0.14, 2.1, -0.62 + i * 0.31 + 0.015, 0.32, 2.42, PLASTIC);
    s.block(-0.9, 0.14, 2.08, 0.9, 0.18, 2.4, PLASTIC).loft([across(-2.5, 0.12, 0.15, 0.165, 0.74, 0.7, 0), across(-2.0, 0.12, 0.15, 0.165, 1.03, 0.9, 0)], PLASTIC);
    mirrors(s, 0.8, 0.9, -0.86, DARK);
    corners(s, [{ z: -1.45, r: 0.375, wide: 0.28, arch: [0.5, 1.01, 0.09, PAINT] }, { z: 1.4, r: 0.43, wide: 0.42, arch: [0.55, 1.13, 0.12, PAINT] }], 0.96, { tint: GOLD, spokes: 10, wide: 0.075 });
    if (open) trunk(s, g, 1.04, 0.92, 0.2);
  },
};

// Wheels as high as a hood, and over them the cab of a pickup. Its bed hangs as low as all the others.
const monster: Body = {
  sign: 0.98,
  draw(s, g, open) {
    hull(s, [[-2.2, 1.0, 1.2, 1.32, 0.86, 0.78], [-2.1, 0.88, 1.28, 1.44, 0.95, 0.86], [-1, 0.86, 1.32, 1.5, 0.97, 0.88], [0.5, 0.86, 1.32, 1.5, 0.97, 0.88]]);
    house(s, { y: [1.48, 2.0], front: [-0.96, -0.6], rear: [0.42, 0.36], w: [0.92, 0.82], split: 0.6 });
    for (const k of [-1, 1]) {
      s.block(k * 0.86, 0.5, 0.5, k * 0.98, 1.46, 2.26, PAINT).block(k * 0.84, 1.44, 0.5, k * 1, 1.51, 2.26, PLASTIC);
      // what carries it: rails, springs, axles
      s.block(k * 0.42, 0.62, -2.05, k * 0.56, 0.78, 0.6, STEEL);
      if (fine) for (const z of [-1.62, -1.24]) s.round('y', [k * 0.7, 0.8, z], 0.075, 0.16, 8, GOLD);
      g.box(k * 0.5, 1.06, -2.24, k * 0.8, 1.22, -2.2, HEAD, 2.8).box(k * 0.88, 0.8, 2.26, k * 0.97, 1.36, 2.29, TAIL, 2.6);
      s.rod([k * 0.93, 1.46, 0.56], [k * 0.93, 2.36, 0.62], 0.13, CHROME); // pipes, straight up
      s.rod([k * 0.9, 1.46, 0.98], [k * 0.84, 2.06, 0.98], 0.09, PLASTIC);
    }
    for (const z of [-1.42, 1.42]) s.round('x', [0, 0.66, z], 0.1, 0.92, 8, STEEL);
    s.rod([-0.86, 2.06, 0.98], [0.86, 2.06, 0.98], 0.09, PLASTIC);
    // teeth
    s.block(-0.44, 0.94, -2.24, 0.44, 1.24, -2.12, DARK);
    for (let i = 0; i < 5; i++) for (const [y, d] of [[1.24, -0.13], [0.94, 0.13]] as const) s.flat([[-0.42 + i * 0.168, y, -2.25], [-0.252 + i * 0.168, y, -2.25], [-0.336 + i * 0.168, y + d, -2.25]], CREAM, [0, 1, 0]);
    s.block(-0.9, 0.78, -2.32, 0.9, 0.92, -2.1, STEEL);
    s.block(-0.66, 2.08, -0.5, 0.66, 2.13, -0.4, PLASTIC);
    for (let i = 0; i < 4; i++) lamp(s, g, -0.5 + i * 0.333, 2.22, -0.5, 0.1, HEAD, 2.4, -1, PLASTIC);
    s.block(-0.86, 0.6, 0.5, 0.86, 0.7, 2.26, PLASTIC);
    if (open) s.block(-0.86, 0.34, 2.2, 0.86, 0.7, 2.3, PAINT).block(-0.86, 0.7, 2.18, 0.86, 0.73, 2.32, CHROME);
    else s.block(-0.86, 0.5, 2.18, 0.86, 1.46, 2.28, PAINT).block(-0.7, 0.86, 2.28, 0.7, 1.2, 2.292, DEEP);
    mirrors(s, 0.96, 1.62, -0.58, PLASTIC);
    for (const z of [-1.42, 1.42]) for (const k of [-1, 1]) wheel(s, k, 1.26, z, 0.66, 0.44, { tint: GOLD, spokes: 6, wide: 0.17, dish: 0.08 }, 14);
    if (open) lit(g);
  },
};

const CAR_BODIES: Record<string, Body> = { 'car.hatchback': hatchback, 'car.pickup': pickup, 'car.muscle': muscle, 'car.sports': sports, 'car.super': supercar, 'car.monster': monster };
export const CAR_KINDS: readonly string[] = Object.keys(CAR_BODIES);

// Draws one, with the case of its sign and the three plates things turn on. `near`: with all its
// parts. Returns where the sign is.
export function drawCar(id: string, s: Solid, g: Glows, open: boolean, near: boolean): number {
  const body = CAR_BODIES[id] ?? hatchback, { sign, x, y, z } = SHOW;
  fine = near;
  body.draw(s, g, open);
  fine = true;
  if (!open) return body.sign;
  s.block(-sign.w / 2 - 0.04, sign.y - sign.h / 2 - 0.04, body.sign - 0.037, sign.w / 2 + 0.04, sign.y + sign.h / 2 + 0.04, body.sign + 0.037, DARK);
  if (near) for (const u of x) s.round('y', [u, y + 0.025, z], 0.17, 0.025, 14, STEEL, 0.13);
  return body.sign;
}

// How each of those colors takes light: rough, metal. All others are plain paint.
export const FINISH: ReadonlyMap<number, readonly [rough: number, metal: number]> = new Map([[CHROME, [0.36, 0.55]], [STEEL, [0.5, 0.5]], [GOLD, [0.38, 0.6]], [RUBBER, [0.86, 0]], [PLASTIC, [0.6, 0.1]], [CLOTH, [0.95, 0]], [DARK, [0.7, 0]], [GLASS_TOP, [0.08, 0.35]], [GLASS_LOW, [0.08, 0.35]], [GRAY, [0.4, 0.5]]]);
