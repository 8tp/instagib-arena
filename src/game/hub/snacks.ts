// The snack bar: a counter towards the screen, posters towards the market, a cup as tall as a van
// on its roof. And the ramps, which somebody made of planks and crates.
import { CUP, RAMPS, SNACKS, SNACK_BOXES } from '../maps/plaza';
import { corn, hotCorn } from './lot';
import type { Glows, P3, Shapes } from './shapes';

const CREAM = 0xe9dcc0, INK = 0x2a2434, RED = 0xc23a2c, YELLOW = 0xf0b228, TEAL = 0x2f8f86, CHROME = 0xb4b2ba;
const BULB = 0xffcf7c;
const { PI, sin, cos } = Math;
const rect = (x: number, y: number, z: number, w: number, h: number): P3[] => [[x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z]];

// Pictures of cut paper, lit from behind: x along the sign, y up.
type Draw = (part: (pts: readonly (readonly [number, number])[], hex: number, level?: number) => void) => void;
const disc = (x: number, y: number, r: number, n = 10): [number, number][] => Array.from({ length: n }, (_, i) => [x + cos((i / n) * PI * 2) * r, y + sin((i / n) * PI * 2) * r]);
const TUB: Draw = (part) => {
  for (const [x, y, r] of [[-0.2, 0.2, 0.14], [0.02, 0.27, 0.16], [0.22, 0.2, 0.14], [-0.08, 0.36, 0.12], [0.13, 0.38, 0.11]]) part(disc(x, y, r), 0xffe9ae);
  for (let i = 0; i < 5; i++) part([[-0.22 + i * 0.088, -0.42], [-0.132 + i * 0.088, -0.42], [-0.18 + i * 0.12 + 0.0, 0.16], [-0.3 + i * 0.12, 0.16]], i % 2 ? 0xfff2dc : 0xd8382a);
};
const SODA: Draw = (part) => {
  part([[0.02, 0.2], [0.08, 0.2], [0.14, 0.47], [0.08, 0.47]], 0xd8382a);
  part([[-0.17, -0.42], [0.17, -0.42], [0.25, 0.16], [-0.25, 0.16]], 0x2f9a8e);
  part([[-0.28, 0.14], [0.28, 0.14], [0.26, 0.24], [-0.26, 0.24]], 0xfff2dc);
  part([[0.06, 0.06], [-0.1, -0.15], [0, -0.15], [-0.05, -0.33], [0.1, -0.09], [0.01, -0.09]], 0xffc42e);
};
const HOTDOG: Draw = (part) => {
  part([[-0.38, -0.2], [0.38, -0.2], [0.45, -0.06], [0.4, 0.06], [-0.4, 0.06], [-0.45, -0.06]], 0xe8a04c);
  part([[-0.46, 0.02], [0.46, 0.02], [0.52, 0.1], [0.46, 0.18], [-0.46, 0.18], [-0.52, 0.1]], 0xc8402c);
  for (let i = 0; i < 7; i++) part([[-0.42 + i * 0.12, i % 2 ? 0.14 : 0.06], [-0.3 + i * 0.12, i % 2 ? 0.06 : 0.14], [-0.3 + i * 0.12, i % 2 ? 0.1 : 0.18], [-0.42 + i * 0.12, i % 2 ? 0.18 : 0.1]], 0xffd040);
};
// `k`: 1 looks south, -1 north.
function picture(g: Glows, draw: Draw, x: number, y: number, z: number, k: 1 | -1, size: number, back: number): void {
  g.flat(rect(x, y, z + k * 0.01, size, size * 1.06), back, 0.72);
  let coat = 0;
  draw((pts, hex, level = 0.95) => g.flat(pts.map(([u, v]): P3 => [x + k * u * size * 0.86, y + v * size * 0.86, z + k * (0.014 + 0.002 * coat++)]), hex, level));
}

function awning(s: Shapes, x0: number, x1: number, z: number, k: 1 | -1, n: number): void {
  const [high, low, out] = [3.02, 2.62, 1];
  for (let i = 0; i < n; i++) {
    const [a, b] = [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n], u = (a + b) / 2, c = i % 2 ? CREAM : RED, e = z + k * out;
    for (const from of [-9, 9]) s.flat([[a, high, z + k * 0.02], [b, high, z + k * 0.02], [b, low, e], [a, low, e]], c, [u, from, z]);
    for (const j of [-1, 1]) s.flat([[a, low, e], [b, low, e], [b, low - 0.12, e], [u + 0.18, low - 0.2, e], [u - 0.18, low - 0.2, e], [a, low - 0.12, e]], c, [u, low, e - j]);
  }
}

function bar(s: Shapes, g: Glows): void {
  const { x, z0, z1, back, wall, top } = SNACKS;
  s.on(SNACK_BOXES).at();
  g.at();
  awning(s, -x, x, z0, -1, 14);
  awning(s, -x, x, z1, 1, 14);
  for (const [z, k] of [[z0, -1], [z1, 1]] as const) { // its name before the awning
    const [a, b] = [z + k * 0.96, z + k * 1.02];
    s.block(-1.44, 2.5, Math.min(a, b), 1.44, 3.24, Math.max(a, b), RED).block(-1.38, 2.56, Math.min(a, b + k * 0.01), 1.38, 3.18, Math.max(a, b + k * 0.01), CREAM);
  }
  // on the counter: cream top, chrome edge, then everything one can want
  s.casts('no');
  s.block(-x - 0.08, top - 0.02, z0 - 0.1, x + 0.08, top + 0.05, z0 + 0.74, CREAM).block(-x - 0.09, top - 0.06, z0 - 0.12, x + 0.09, top + 0.01, z0 - 0.08, CHROME);
  const y = top + 0.05;
  { // the popcorn machine
    const [cx, cz] = [-4.5, z0 + 0.36];
    s.block(cx - 0.62, y, cz - 0.36, cx + 0.62, y + 0.24, cz + 0.36, RED).block(cx - 0.66, y + 1.02, cz - 0.4, cx + 0.66, y + 1.2, cz + 0.4, RED).block(cx - 0.5, y + 1.2, cz - 0.28, cx + 0.5, y + 1.27, cz + 0.28, YELLOW);
    for (const a of [-1, 1]) for (const b of [-1, 1]) s.block(cx + a * 0.58 - 0.03, y + 0.24, cz + b * 0.32 - 0.03, cx + a * 0.58 + 0.03, y + 1.02, cz + b * 0.32 + 0.03, YELLOW);
    g.flat(rect(cx, y + 0.63, cz + 0.3, 1.1, 0.78), 0xffc478, 1.25);
    for (let i = 0; i < 18; i++) { const a = i * 2.4, r = Math.sqrt(i / 18); hotCorn(g, cx + cos(a) * r * 0.46, y + 0.32 + (1 - r) * 0.26, cz - 0.02 + sin(a) * r * 0.22, 0.12, i); }
    s.round('y', [cx, y + 0.86, cz], 0.16, 0.09, 10, CHROME, 0.2).rod([cx, y + 0.94, cz], [cx, y + 1.02, cz], 0.03, INK);
    for (const [dx, h] of [[-1, 0], [-1.24, 0], [-1.12, 0.3]]) { s.round('y', [cx + dx, y + 0.13 + h, cz], 0.09, 0.13, 8, RED, 0.12); if (h || dx < -1.2) corn(s, cx + dx, y + 0.29 + h, cz, 0.11, 1); }
  }
  // soda from three taps, cups in stacks
  s.block(3.7, y, z0 + 0.14, 5, y + 0.86, z0 + 0.62, TEAL).block(3.62, y + 0.86, z0 + 0.06, 5.08, y + 1.02, z0 + 0.66, CREAM).block(3.8, y, z0 - 0.02, 4.9, y + 0.04, z0 + 0.14, CHROME);
  for (const [i, c] of [0xd8382a, 0xf0b228, 0x8a58c0].entries()) {
    const tx = 3.98 + i * 0.37;
    s.block(tx - 0.12, y + 0.46, z0 + 0.1, tx + 0.12, y + 0.76, z0 + 0.14, c).block(tx - 0.03, y + 0.3, z0 + 0.03, tx + 0.03, y + 0.44, z0 + 0.13, CHROME);
  }
  for (const [tx, n] of [[5.4, 5], [5.7, 3], [3.3, 4]] as const) for (let i = 0; i < n; i++) s.round('y', [tx, y + 0.1 + i * 0.09, z0 + 0.36], 0.09, 0.1, 8, i === n - 1 ? CREAM : TEAL, 0.115);
  // sausages on their rollers, the till, sauces
  s.block(1.5, y, z0 + 0.1, 2.7, y + 0.16, z0 + 0.62, CHROME);
  for (let i = 0; i < 4; i++) s.round('x', [2.1, y + 0.2, z0 + 0.18 + i * 0.12], 0.045, 0.5, 7, 0xb4442c);
  g.flat([[1.52, y + 0.5, z0 + 0.6], [2.68, y + 0.5, z0 + 0.6], [2.68, y + 0.52, z0 + 0.2], [1.52, y + 0.52, z0 + 0.2]], 0xff9040, 1.2);
  for (const a of [1.52, 2.68]) s.block(a - 0.02, y, z0 + 0.1, a + 0.02, y + 0.54, z0 + 0.62, CHROME);
  s.block(-0.1, y, z0 + 0.2, 0.42, y + 0.2, z0 + 0.62, YELLOW).loft([[[-0.1, y + 0.2, z0 + 0.62], [0.42, y + 0.2, z0 + 0.62], [0.42, y + 0.44, z0 + 0.62], [-0.1, y + 0.44, z0 + 0.62]], [[-0.1, y + 0.2, z0 + 0.3], [0.42, y + 0.2, z0 + 0.3], [0.42, y + 0.24, z0 + 0.3], [-0.1, y + 0.24, z0 + 0.3]]], YELLOW);
  for (const [tx, c] of [[-2.9, 0xd8382a], [-2.74, 0xf0b228], [2.95, 0xd8382a]]) s.round('y', [tx, y + 0.11, z0 + 0.24], 0.05, 0.11, 8, c).round('y', [tx, y + 0.26, z0 + 0.24], 0.05, 0.04, 8, CREAM, 0.014);
  // behind it: what there is, and shelves
  s.block(-3.2, 1.22, back - 0.1, 3.2, 2.44, back, INK);
  for (const [i, p] of [TUB, SODA, HOTDOG].entries()) picture(g, p, 2.05 - i * 2.05, 1.83, back - 0.1, -1, 1.08, [0x3a9a8e, 0xf0b228, 0xf2dcc0][i]);
  for (const k of [-1, 1]) for (const h of [1.3, 1.85]) {
    s.block(k * 4.9 - 1.3, h, back - 0.34, k * 4.9 + 1.3, h + 0.05, back, 0x9a5a38);
    for (let i = 0; i < 7; i++) s.round('y', [k * 4.9 - 1.08 + i * 0.36, h + 0.17, back - 0.17], 0.09, 0.12, 7, [RED, CREAM, TEAL, YELLOW][(i * (h > 1.5 ? 3 : 1) + (k > 0 ? 1 : 0)) % 4]);
  }
  for (const u of [-5.4, -2.7, 0, 2.7, 5.4]) { // lamps over the counter
    s.rod([u, 2.5, z0 + 0.5], [u, 2.36, z0 + 0.5], 0.02, INK).round('y', [u, 2.3, z0 + 0.5], 0.17, 0.07, 10, RED, 0.05);
    g.bulb([u, 2.22, z0 + 0.5], 0.06, BULB, 2.4);
  }
  // the market's side: three posters as tall as somebody
  for (const [i, p] of [HOTDOG, TUB, SODA].entries()) {
    const u = -2.8 + i * 2.8;
    s.block(u - 0.86, 0.92, wall, u + 0.86, 2.46, wall + 0.05, CREAM);
    picture(g, p, u, 1.69, wall + 0.05, 1, 1.42, [0x3a9a8e, 0xf0b228, 0xe0705a][i]);
  }
  // under its roof's edge, lamps all the way round
  for (const [z, k] of [[z0, -1], [z1, 1]] as const) for (let i = 0; i <= 24; i++) g.disc('z', [-x + 0.15 + ((2 * x - 0.3) * i) / 24, 3.14, z + k * 0.02], 0.045, BULB, 2.2, 6);
  s.casts('yes');
}

function cup(s: Shapes): void {
  const box = CUP, [x, z] = [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2], y = box.min.y;
  s.on([box]).at(x, y, z, 0.35);
  const R = 0.72;
  s.round('y', [0, 1.15, 0], R, 1.15, 14, TEAL, 1.02).round('y', [0, 2.38, 0], 1.1, 0.08, 14, CREAM).round('y', [0, 2.54, 0], 0.96, 0.08, 14, CREAM, 0.88);
  s.round('y', [0, 0.42, 0], 0.835, 0.07, 14, CREAM, 0.855);
  s.rod([0.1, 2.5, 0.05], [0.24, 3.75, 0.15], 0.16, RED).rod([0.24, 3.75, 0.15], [0.86, 4.1, 0.5], 0.16, RED);
  for (const a of [0, PI / 2, PI, -PI / 2]) { // a bolt on every side
    const [c, d] = [cos(a), sin(a)];
    const p = (u: number, v: number): P3 => { const r = (R + ((1.02 - R) * (1.3 + v)) / 2.3) * 0.985 + 0.045; return [u * c + r * d, 1.3 + v, r * c - u * d]; };
    s.flat([p(0.14, 0.52), p(-0.34, -0.06), p(-0.06, -0.06), p(-0.14, -0.55), p(0.34, 0.1), p(0.04, 0.1)], YELLOW, [0, 1.3, 0]);
  }
}

// Boards over two beams, a crate or two under the high end.
const WOODS = [0xb07a48, 0x9c6a3e, 0xbd8a56, 0xa87040];
function ramps(s: Shapes): void {
  s.on(null).at();
  for (const [q, r] of RAMPS.entries()) {
    const l = r.end - r.foot, n = Math.round(Math.abs(l) / 0.42), up = (t: number) => 0.03 + (r.to - 0.03) * t;
    const strip = (x0: number, x1: number, t0: number, t1: number, over: number, deep: number, c: number) => {
      const end = (t: number): P3[] => [[x0, Math.max(0, up(t) + over - deep), r.foot + l * t], [x1, Math.max(0, up(t) + over - deep), r.foot + l * t], [x1, up(t) + over, r.foot + l * t], [x0, up(t) + over, r.foot + l * t]];
      s.loft([end(t0), end(t1)], c);
    };
    for (let i = 0; i < n; i++) {
      const off = ((i * 7 + q * 3) % 5) * 0.03;
      strip(r.x0 - 0.06 + off, r.x1 + off - 0.06, (i + 0.04) / n, (i + 0.95) / n, 0.02, 0.07, i % 5 === 2 ? YELLOW : WOODS[(i * 3 + q) % 4]);
    }
    for (const k of [r.x0 + 0.12, r.x1 - 0.28]) strip(k, k + 0.16, 0, 1, -0.05, 0.16, 0x7a4e30);
    // what it lies on
    const side = l < 0 ? 1 : -1, z = r.end + side * 0.55, tall = up(1 - 0.75 / Math.abs(l)) - 0.22;
    const crate = (x: number, w: number, h: number, cz: number) => {
      s.block(x - w / 2, 0, cz - 0.42, x + w / 2, h, cz + 0.42, 0xa87a48);
      for (const y of [0.05, h / 2, h - 0.05]) for (const f of [-1, 1]) s.block(x - w / 2 - 0.02, y - 0.05, cz + f * 0.43 - 0.015, x + w / 2 + 0.02, y + 0.05, cz + f * 0.43 + 0.015, 0xc89a62);
      for (const u of [-1, 1]) for (const f of [-1, 1]) s.block(x + u * (w / 2 - 0.05) - 0.05, 0, cz + f * 0.455 - 0.015, x + u * (w / 2 - 0.05) + 0.05, h, cz + f * 0.455 + 0.015, 0x8a5f38);
    };
    const wide = r.x1 - r.x0;
    crate(r.x0 + wide * 0.22, wide * 0.36, tall, z);
    crate(r.x1 - wide * 0.24, wide * 0.32, tall, z);
    if (r.to > 1.2) for (const k of [0.2, 0.8]) crate(r.x0 + wide * k, 0.8, up(0.5) - 0.26, r.foot + l * 0.5);
  }
}

export function drawSnacks(s: Shapes, g: Glows): void {
  bar(s, g);
  cup(s);
  ramps(s);
  s.on(null).at();
  g.at();
}
