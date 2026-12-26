// The cars of the drive-in, each drawn into the boxes one bumps into (maps/plaza.ts RIDES).
// In here every car stands in the middle with its nose to -z.
import { SPOTS, type Ride } from '../maps/plaza';
import type { Glows, P3, Shapes } from './shapes';

const TIRE = 0x1d1d21, HUB = 0xb9b4aa, CHROME = 0xa9a59c, DARK = 0x26242a, CREAM = 0xd8ccb4;
const GLASS_TOP = 0x6d7f9c, GLASS_LOW = 0x222c40;
const HEAD = 0xffe2b0, TAIL = 0xff3420;
const LEAF = [0x4c6a34, 0x5d7d3c, 0x3f5a30, 0x6f8a44];

const mix = (hex: number, k: number): number => [16, 8, 0].reduce((o, s) => o | (Math.min(255, Math.round(((hex >> s) & 255) * k)) << s), 0);

// A slice of a body, `w` half its width, from `b` up to `t`, its edges broken.
const slice = (z: number, w: number, b: number, t: number, soft = 0.14): P3[] =>
  [[-0.92 * w, b, z], [-w, b + 0.14, z], [-w, t - soft, z], [-0.86 * w, t, z], [0.86 * w, t, z], [w, t - soft, z], [w, b + 0.14, z], [0.92 * w, b, z]];

// Part of a four-cornered piece (low left, low right, top right, top left), a hair before it.
function pane(s: Shapes, q: readonly P3[], u0: number, u1: number, v0: number, v1: number, from: P3, top = GLASS_TOP, low = GLASS_LOW): void {
  const at = (u: number, v: number): P3 => [0, 1, 2].map((i) => (q[0][i] * (1 - u) + q[1][i] * u) * (1 - v) + (q[3][i] * (1 - u) + q[2][i] * u) * v) as unknown as P3;
  const [a, b, c, d] = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
  const n = [(b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  const away = n[0] * (a[0] - from[0]) + n[1] * (a[1] - from[1]) + n[2] * (a[2] - from[2]) < 0 ? -0.014 / l : 0.014 / l;
  s.casts('no').flat([a, b, c, d].map((p): P3 => [p[0] + n[0] * away, p[1] + n[1] * away, p[2] + n[2] * away]), [low, low, top, top], from).casts('yes');
}

// The part with the windows: [z at its foot, z at the roof] in front and behind.
function cabin(s: Shapes, front: [number, number], rear: [number, number], y0: number, y1: number, wide: number, slim: number, paint: number, roof: number, split = true): void {
  const mid: P3 = [0, (y0 + y1) / 2, (front[1] + rear[1]) / 2];
  const foot = (x: number, z: number): P3 => [x, y0, z];
  const top = (x: number, z: number): P3 => [x, y1, z];
  const f = [foot(-wide, front[0]), foot(wide, front[0]), top(slim, front[1]), top(-slim, front[1])];
  const r = [foot(wide, rear[0]), foot(-wide, rear[0]), top(-slim, rear[1]), top(slim, rear[1])];
  s.flat(f, paint, mid).flat(r, paint, mid).flat([top(-slim, front[1]), top(slim, front[1]), top(slim, rear[1]), top(-slim, rear[1])], roof, mid);
  pane(s, f, 0.07, 0.93, 0.1, 0.9, mid);
  pane(s, r, 0.1, 0.9, 0.14, 0.88, mid);
  for (const k of [-1, 1]) {
    const q = [foot(k * wide, front[0]), foot(k * wide, rear[0]), top(k * slim, rear[1]), top(k * slim, front[1])];
    s.flat(q, paint, mid);
    if (split) { pane(s, q, 0.09, 0.5, 0.12, 0.88, mid); pane(s, q, 0.55, 0.9, 0.12, 0.88, mid); } else pane(s, q, 0.1, 0.9, 0.12, 0.88, mid);
  }
}

function wheel(s: Shapes, x: number, z: number, r = 0.33, arch = 1, dark = DARK): void {
  const k = Math.sign(x);
  s.casts('no');
  if (arch) s.flat(Array.from({ length: 7 }, (_, i): P3 => { const a = (i / 6) * Math.PI; return [k * (arch + 0.006), 0.36 + Math.sin(a) * (r + 0.07), z + Math.cos(a) * (r + 0.09)]; }), dark, [0, 0.4, z]);
  s.round('x', [x - k * 0.1, r, z], r, 0.12, 10, TIRE);
  s.flat(Array.from({ length: 8 }, (_, i): P3 => { const a = (i / 8) * Math.PI * 2; return [x + k * 0.026, r + Math.sin(a) * r * 0.56, z + Math.cos(a) * r * 0.56]; }), HUB, [0, r, z]).casts('yes');
}
const wheels = (s: Shapes, front: number, rear: number, w = 1): void => {
  for (const k of [-1, 1]) for (const z of [front, rear]) wheel(s, k * w, z, 0.33, w);
};

function lamps(s: Shapes, g: Glows, on: boolean, z0: number, z1: number, o: { x?: number; y?: number; r?: number; tx?: number; ty?: number; rear?: boolean } = {}): void {
  const { x = 0.7, y = 0.7, r = 0.13, tx = 0.72, ty = 0.72, rear = true } = o;
  s.casts('no');
  const ring = (cx: number, cy: number, z: number, q: number): P3[] => Array.from({ length: 8 }, (_, i) => { const a = ((i + 0.5) / 8) * Math.PI * 2; return [cx + Math.cos(a) * q, cy + Math.sin(a) * q, z]; });
  for (const k of [-1, 1]) {
    s.flat(ring(k * x, y, z0 - 0.01, r + 0.035), CHROME, [0, y, 0]);
    if (on) g.disc('z', [k * x, y, z0 - 0.02], r, HEAD, 3.4);
    else s.flat(ring(k * x, y, z0 - 0.02, r), 0x9aa0a8, [0, y, 0]);
    if (!rear) continue;
    s.flat(ring(k * tx, ty, z1 + 0.008, 0.115), CHROME, [0, ty, 0]);
    if (on) g.disc('z', [k * tx, ty, z1 + 0.016], 0.085, TAIL, 2.6);
    else s.flat(ring(k * tx, ty, z1 + 0.014, 0.085), 0x7a2018, [0, ty, 0]);
  }
  s.casts('yes');
}

// What lies in an open trunk.
const WARES = [0xd9a52e, 0xb8402f, 0x3a9a90, 0x5874b8, 0xd8ccb4, 0x8a56a4, 0x4a8a56];
function trunk(s: Shapes, g: Glows, paint: number, seed: number): void {
  for (const k of [-1, 1]) s.block(k * 0.86, 0.36, 1.12, k * 0.98, 0.93, 2.2, paint);
  s.block(-0.86, 0.6, 1.12, 0.86, 0.7, 2.2, 0x4a4048).block(-0.98, 0.36, 2.18, 0.98, 0.74, 2.3, paint);
  // the lid, and small lamps round its inside
  s.loft([[[-0.93, 1, 1.1], [0.93, 1, 1.1], [0.93, 1.04, 1.18], [-0.93, 1.04, 1.18]], [[-0.86, 2.02, 0.93], [0.86, 2.02, 0.93], [0.86, 2.05, 1], [-0.86, 2.05, 1]]], paint);
  const lid = (u: number, v: number): P3 => [u * (0.84 - 0.05 * v), 1.1 + v * 0.86, 1.2 - v * 0.17];
  for (let i = 0; i < 4; i++) for (const k of [-1, 1]) g.bulb(lid(k, i / 3), 0.034, 0xffc46a, 2.6);
  for (let i = 1; i < 6; i++) g.bulb(lid(i / 3 - 1, 1), 0.034, 0xffc46a, 2.6);
  s.casts('no');
  const c = (i: number) => mix(WARES[(seed * 3 + i) % WARES.length], 0.95);
  s.block(-0.78, 0.7, 1.25, -0.2, 1.06, 1.65, 0x9a7044).block(-0.74, 1.06, 1.3, -0.44, 1.2, 1.55, c(0));
  s.round('y', [0.12, 0.83, 1.5], 0.17, 0.13, 8, c(1)).round('y', [0.12, 0.965, 1.5], 0.12, 0.02, 8, c(2));
  if (seed % 2) s.round('y', [0.56, 0.72, 1.55], 0.24, 0.02, 10, c(3)).round('y', [0.56, 0.86, 1.55], 0.15, 0.13, 10, c(3));
  else s.block(0.34, 0.7, 1.3, 0.8, 0.92, 1.8, c(3)).block(0.4, 0.92, 1.36, 0.74, 1.04, 1.7, c(4));
  s.block(-0.6, 0.7, 1.78, -0.1, 0.8, 2.1, c(5)).round('x', [0.4, 0.78, 1.98], 0.08, 0.3, 6, c(6)).casts('yes');
}

function sedan(s: Shapes, g: Glows, paint: number, r: Ride): void {
  const roof = r.color === 'cream' ? 0x8a3a30 : CREAM;
  const line = mix(paint, 0.82);
  const rings = [slice(-2.3, 0.88, 0.46, 0.76), slice(-2.16, 0.97, 0.37, 0.89), slice(-0.95, 1, 0.34, 0.99)];
  s.loft([...rings, ...(r.open ? [slice(1.12, 1, 0.34, 1)] : [slice(1.4, 1, 0.34, 1), slice(2.16, 0.97, 0.36, 0.95), slice(2.3, 0.9, 0.45, 0.86)])], (i) => (i === 0 || i === 6 || i === 7 ? line : paint));
  cabin(s, [-0.92, -0.36], r.open ? [0.98, 0.9] : [1.34, 0.86], 0.98, 1.62, 0.89, 0.73, paint, roof);
  for (const k of [-1, 1]) s.block(k * 1, 0.66, -2, k * 1.016, 0.7, r.open ? 1.1 : 2.05, CHROME);
  s.block(-0.42, 0.52, -2.33, 0.42, 0.74, -2.28, DARK);
  for (const y of [0.57, 0.65]) s.block(-0.44, y, -2.35, 0.44, y + 0.025, -2.3, CHROME);
}
function fins(s: Shapes, _g: Glows, paint: number, r: Ride): void {
  const flash = r.color === 'cream' ? 0x8a3a30 : CREAM;
  s.loft([slice(-2.3, 0.9, 0.5, 0.82), slice(-2.1, 0.98, 0.36, 0.9), slice(-0.95, 1, 0.33, 0.96), ...(r.open ? [slice(1.12, 1, 0.33, 0.98)] : [slice(1.5, 1, 0.33, 0.96), slice(2.3, 0.96, 0.4, 0.84)])], paint);
  cabin(s, [-0.9, -0.5], r.open ? [0.98, 0.9] : [1.32, 1], 0.95, 1.58, 0.88, 0.76, paint, flash, false);
  // a flash down each side, and a fin at the end of it
  for (const k of [-1, 1]) {
    const X = k * 1.012;
    s.flat([[X, 0.52, 2.12], [X, 0.8, 2.12], [X, 0.7, -0.2], [X, 0.62, -0.2]], flash, [0, 0.6, 0]);
    s.loft([[[k * 0.8, 0.9, 0.7], [k * 0.99, 0.9, 0.7], [k * 0.96, 0.93, 0.7]], [[k * 0.78, 0.8, 2.34], [k * 0.99, 0.8, 2.34], [k * 0.99, 1.24, 2.42]]], paint);
  }
  s.block(-0.6, 0.5, -2.34, 0.6, 0.62, -2.28, CHROME);
}
function bug(s: Shapes, _g: Glows, paint: number, r: Ride): void {
  const arch = (z: number, y: number, w: number): P3[] => [[-0.84, 0.82, z], [-0.87, 1.02, z], [-w, y, z], [w, y, z], [0.87, 1.02, z], [0.84, 0.82, z]];
  s.loft([slice(-2.25, 0.5, 0.44, 0.64), slice(-1.95, 0.66, 0.38, 0.86, 0.22), slice(-1.1, 0.8, 0.34, 1.02, 0.2), slice(-0.6, 0.97, 0.33, 1.04, 0.2), ...(r.open ? [slice(1.12, 0.97, 0.33, 1.02)] : [slice(1, 0.97, 0.33, 1.02, 0.2), slice(1.4, 0.84, 0.34, 0.98, 0.24), slice(2.05, 0.66, 0.38, 0.78, 0.24), slice(2.28, 0.5, 0.44, 0.6)])], paint);
  const over: [number, number, number][] = r.open ? [[-0.85, 1.06, 0.8], [-0.36, 1.52, 0.64], [0.2, 1.62, 0.6], [0.9, 1.6, 0.58]] : [[-0.85, 1.06, 0.8], [-0.36, 1.52, 0.64], [0.2, 1.62, 0.6], [0.85, 1.52, 0.56], [1.45, 1.2, 0.5], [1.85, 0.9, 0.44]];
  s.loft(over.map(([z, y, w]) => arch(z, y, w)), paint, { from: [0, 1, 0.3] });
  const mid: P3 = [0, 1.2, 0.2];
  pane(s, [[-0.82, 1.06, -0.85], [0.82, 1.06, -0.85], [0.64, 1.52, -0.36], [-0.64, 1.52, -0.36]], 0.1, 0.9, 0.12, 0.92, mid);
  if (!r.open) pane(s, [[0.5, 1.2, 1.45], [-0.5, 1.2, 1.45], [-0.56, 1.52, 0.85], [0.56, 1.52, 0.85]], 0.14, 0.86, 0.1, 0.9, mid);
  for (const k of [-1, 1]) {
    pane(s, [[k * 0.87, 1.02, -0.36], [k * 0.87, 1.02, 0.85], [k * 0.57, 1.56, 0.85], [k * 0.64, 1.52, -0.36]], 0.04, 0.46, 0.14, 0.88, mid);
    pane(s, [[k * 0.87, 1.02, -0.36], [k * 0.87, 1.02, 0.85], [k * 0.57, 1.56, 0.85], [k * 0.64, 1.52, -0.36]], 0.53, 0.94, 0.14, 0.88, mid);
    // fenders, and the board between them
    for (const z of r.open ? [-1.45] : [-1.45, 1.45]) {
      s.loft([[-0.72, 0.4], [-0.5, 0.68], [-0.14, 0.82], [0.26, 0.76], [0.6, 0.5], [0.7, 0.38]].map(([d, y]): P3[] => [[k * 0.55, 0.34, z + d], [k * 1, 0.34, z + d], [k * 1, y - 0.07, z + d], [k * 0.9, y, z + d], [k * 0.55, y, z + d]]), mix(paint, 0.94));
    }
    s.block(k * 0.9, 0.34, -0.8, k * 1.02, 0.42, 0.8, DARK);
  }
}
// Nobody knows what is under it.
function tarp(s: Shapes): void {
  const cloth = 0x5f6f86;
  const ring = (z: number, w: number, y: number, hem: number): P3[] => [[-1.12, hem, z], [-1.04, 0.7, z], [-w, y, z], [w, y, z], [1.04, 0.7, z], [1.12, hem + 0.05, z]];
  s.loft([ring(-2.44, 0.8, 0.72, 0.26), ring(-2.1, 0.86, 0.96, 0.16), ring(-1.05, 0.88, 1.03, 0.24), ring(-0.55, 0.74, 1.58, 0.14), ring(0.2, 0.75, 1.65, 0.25), ring(0.9, 0.72, 1.63, 0.15), ring(1.42, 0.84, 1.08, 0.25), ring(2.2, 0.84, 0.96, 0.15), ring(2.44, 0.78, 0.7, 0.28)], (i, r) => mix(cloth, i === 1 || i === 3 ? 0.9 : r % 2 ? 1.06 : 0.98), { from: [0, 0.7, 0] });
  for (const z of [-1.5, 1.72]) {
    s.rod([-1.1, 0.72, z], [-0.88, 1.05, z], 0.05, CREAM).rod([-0.88, 1.05, z], [0.88, 1.05, z], 0.05, CREAM).rod([0.88, 1.05, z], [1.1, 0.72, z], 0.05, CREAM);
  }
  for (const k of [-1, 1]) for (const z of [-1.45, 1.45]) wheel(s, k * 0.98, z, 0.33, 0);
}
function leaves(s: Shapes, x: number, y: number, z: number, r: number, i: number): void {
  const c = LEAF[i % LEAF.length], w = r * 0.8;
  s.loft([[[x - r, y, z - w], [x + w, y, z - r], [x + r, y, z + w], [x - w, y, z + r]], [[x - w * 0.7, y + r * 0.9, z - r * 0.4], [x + r * 0.4, y + r, z - w * 0.6], [x + w * 0.6, y + r * 0.8, z + r * 0.5], [x - r * 0.4, y + r * 1.1, z + w * 0.6]]], c);
}
// Somebody never came back for this one.
function wreck(s: Shapes, g: Glows, _paint: number, r: Ride): void {
  sedan(s, g, 0x71583f, r);
  for (const [i, [x, y, z, q]] of ([[-0.3, 0.98, -1.6, 0.34], [0.25, 0.98, -1.25, 0.28], [0.5, 0.96, -1.85, 0.2], [-0.62, 1, -1.1, 0.2], [0.1, 1.6, 0.1, 0.26], [-0.35, 1.6, 0.55, 0.2], [-1.12, 0, -0.9, 0.34], [-1.2, 0, 0.4, 0.26], [1.15, 0, 0.9, 0.36], [1.1, 0, -1.9, 0.3], [0.3, 0, -2.6, 0.32], [-0.5, 0, 2.6, 0.34], [0.55, 0.95, 1.9, 0.24]] as const).entries()) leaves(s, x, y, z, q, i);
  for (let i = 0; i < 16; i++) { // tall grass round it
    const a = i * 2.4, [x, z] = [Math.cos(a) * 1.35, Math.sin(a) * 2.7];
    s.flat([[x - 0.05, 0, z], [x + 0.05, 0, z], [x + Math.cos(a) * 0.16, 0.42 + (i % 3) * 0.12, z + 0.05]], LEAF[i % 4], [x, 0.2, z - 1]);
  }
}
function van(s: Shapes, g: Glows, paint: number, r: Ride): void {
  const h = r.make === 'ices' ? 2.7 : 2.3;
  const belt = 1.16, up = r.make === 'ices' ? 0xe2a8a0 : CREAM;
  const ring = (z: number, w: number, b: number, t: number): P3[] => { const m = Math.min(belt, t - 0.12); return [[-0.94 * w, b, z], [-w, b + 0.12, z], [-w, m, z], [-w * 0.985, t - 0.1, z], [-w * 0.88, t, z], [w * 0.88, t, z], [w * 0.985, t - 0.1, z], [w, m, z], [w, b + 0.12, z], [0.94 * w, b, z]]; };
  s.loft([ring(-3.36, 0.9, 0.5, 0.98), ring(-3.26, 1, 0.38, 1.16), ring(-3.06, 1.04, 0.35, 1.24), ring(-2.62, 1.05, 0.35, h - 0.14), ring(-2.3, 1.05, 0.35, h), ring(2.36, 1.05, 0.35, h), ring(2.5, 1, 0.44, h - 0.16)], (i, k) => (i < 0 ? paint : i >= 2 && i <= 6 ? (k < 2 && i !== 4 ? paint : up) : paint), { from: [0, 1, 0] });
  const mid: P3 = [0, 1.2, 0];
  const front: P3[] = [[-0.92, 1.24, -3.06], [0.92, 1.24, -3.06], [0.92, h - 0.14, -2.62], [-0.92, h - 0.14, -2.62]];
  pane(s, front, 0.04, 0.485, 0.06, 0.86, mid);
  pane(s, front, 0.515, 0.96, 0.06, 0.86, mid);
  const side = (k: number): P3[] => [[k * 1.05, belt, -2.5], [k * 1.05, belt, 2.4], [k * 1.035, h - 0.1, 2.4], [k * 1.035, h - 0.1, -2.5]];
  for (const k of [-1, 1]) for (const [a, b] of r.make === 'ices' ? [[0.02, 0.2]] : [[0.02, 0.2], [0.26, 0.48], [0.52, 0.74], [0.78, 0.98]]) pane(s, side(k), a, b, 0.16, 0.76, mid);
  pane(s, [[1, belt, 2.5], [-1, belt, 2.5], [-1, h - 0.16, 2.5], [1, h - 0.16, 2.5]], 0.14, 0.86, 0.14, 0.76, mid);
  s.flat([[-0.55, 1.12, -3.29], [0.55, 1.12, -3.29], [0, 0.56, -3.375]], up, [0, 0.8, 0]);
  s.block(-1, 0.38, -3.46, 1, 0.52, -3.3, CHROME).block(-1, 0.38, 2.46, 1, 0.52, 2.6, CHROME);
  if (r.make === 'ices') {
    // sold through its side, under an awning; and what is sold, on the roof
    for (const k of [-1, 1]) {
      g.flat([[k * 1.056, 1.3, -0.9], [k * 1.056, 1.3, 1.5], [k * 1.05, 2.14, 1.5], [k * 1.05, 2.14, -0.9]], 0xffd9a0, 0.95);
      s.block(k * 1.04, 1.2, -1, k * 1.34, 1.27, 1.6, CREAM);
      for (let i = 0; i < 6; i++) s.loft([[[k * 1.05, 2.3, -1 + i * 0.433], [k * 1.62, 1.98, -1 + i * 0.433], [k * 1.6, 1.94, -1 + i * 0.433]], [[k * 1.05, 2.3, -0.567 + i * 0.433], [k * 1.62, 1.98, -0.567 + i * 0.433], [k * 1.6, 1.94, -0.567 + i * 0.433]]], i % 2 ? CREAM : 0xb8483a);
    }
    s.round('y', [0, h + 0.55, 0.2], 0.12, 0.55, 10, 0xc08a48, 0.5);
    for (const [y, a, b] of [[h + 1.16, 0.6, 0.62], [h + 1.32, 0.62, 0.5], [h + 1.52, 0.5, 0.28], [h + 1.68, 0.28, 0.06]]) s.round('y', [0, y, 0.2], a, 0.1, 10, 0xe2a8a0, b);
    g.bulb([0, h + 1.88, 0.2], 0.1, 0xff4a38, 2.4);
  } else {
    for (const x of [-0.8, 0.8]) s.rod([x, h + 0.12, -1.9], [x, h + 0.12, 2], 0.05, CHROME);
    for (const z of [-1.8, -0.6, 0.6, 1.8]) s.rod([-0.85, h + 0.1, z], [0.85, h + 0.1, z], 0.05, CHROME);
  }
  lamps(s, g, r.lit, -3.31, 2.5, { x: 0.68, y: 0.8, r: 0.15, tx: 0.84, ty: 0.8 });
  for (const k of [-1, 1]) for (const z of [-1.7, 1.6]) wheel(s, k * 1.05, z, 0.35, 1.05);
}
// Backed in: whoever sits in it looks at the screen.
function pickup(s: Shapes, g: Glows, paint: number, r: Ride): void {
  s.loft([slice(-2.6, 0.88, 0.5, 0.92), slice(-2.45, 0.97, 0.42, 1), slice(-1.2, 1, 0.4, 1.07), slice(0.3, 1, 0.4, 1.07)], paint);
  cabin(s, [-1.18, -0.84], [0.28, 0.2], 1.05, 1.8, 0.92, 0.8, paint, paint);
  s.block(-0.94, 0.42, 0.3, 0.94, 0.74, 2.7, 0x7a5a3c);
  for (const k of [-1, 1]) s.block(k * 0.88, 0.42, 0.3, k * 1, 1.1, 2.66, paint).block(k * 0.86, 1.08, 0.34, k * 1.02, 1.14, 2.66, CHROME);
  s.block(-0.88, 0.7, 2.68, 0.88, 0.76, 3.1, paint).block(-0.5, 0.56, -2.65, 0.5, 0.8, -2.58, DARK);
  // cushions, a blanket and something to eat
  s.block(-0.8, 0.75, 0.42, -0.06, 1.14, 0.62, 0xb8483a).block(0.06, 0.75, 0.42, 0.8, 1.14, 0.62, 0xd9a52e).block(-0.78, 0.745, 0.7, 0.78, 0.79, 2.3, 0x7f8fb0);
  s.round('y', [0.5, 0.95, 1.9], 0.12, 0.16, 8, 0xb8402f, 0.17).round('y', [0.5, 1.14, 1.9], 0.16, 0.04, 8, 0xe8d8a4, 0.1);
  lamps(s, g, r.lit, -2.6, 2.66, { x: 0.68, y: 0.76, rear: false });
  for (const k of [-1, 1]) for (const z of [-1.8, 1.6]) wheel(s, k, z, 0.35, 1);
}

const MAKES = { sedan, fins, bug, wreck } as const;

export function drawCars(s: Shapes, g: Glows, rides: readonly Ride[], color: Record<string, number>): void {
  for (const [i, r] of rides.entries()) {
    const paint = mix(color[r.color] ?? 0x999999, 0.86);
    s.on(r.boxes).at(r.x, r.y, r.z, r.nose === 1);
    g.at(r.x, r.y, r.z, r.nose === 1);
    if (r.make === 'tarp') tarp(s);
    else if (r.make === 'van' || r.make === 'ices') van(s, g, paint, r);
    else if (r.make === 'pickup') pickup(s, g, paint, r);
    else {
      MAKES[r.make](s, g, paint, r);
      if (r.open) trunk(s, g, paint, i);
      const round = r.make === 'bug';
      lamps(s, g, r.lit, round ? -1.98 : -2.3, r.open ? 2.3 : round ? 2.06 : 2.3, round ? { x: 0.77, y: 0.68, tx: 0.78, ty: 0.62 } : r.make === 'fins' ? { x: 0.72, y: 0.72, r: 0.11, tx: 0.88, ty: r.open ? 0.62 : 0.98 } : { ty: r.open ? 0.56 : 0.72, tx: r.open ? 0.86 : 0.72 });
      s.casts('no').block(-0.96, 0.4, -2.42, 0.96, 0.52, -2.26, CHROME).block(-0.96, 0.38, 2.26, 0.96, 0.5, 2.42, CHROME).block(-0.2, 0.53, 2.31, 0.2, 0.66, 2.335, CREAM).casts('yes');
      if (r.make !== 'wreck') wheels(s, -1.45, 1.45);
      else for (const [x, z] of [[-1, -1.45], [1, 1.45], [-1, 1.45]]) wheel(s, x, z, 0.33, 1);
    }
  }
  // On the market's spots one car or another (booths.ts); their shadow is always the same.
  s.casts('only');
  for (const { x, z, nose } of SPOTS) s.at(x, 0, z, nose === 1 ? Math.PI : 0).block(-0.88, 0.3, -2.15, 0.88, 0.9, 2.15, 0).block(-0.74, 0.9, -0.8, 0.74, 1.5, 1.1, 0);
  s.casts('yes').on(null).at();
  g.at();
}
