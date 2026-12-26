// What stands round the cars of the drive-in: the strings of lamps, the gate with its name, the
// ticket booth, trees, the tub of popcorn on the games hall, and the windows and lamps of
// whatever is only a box in the map (bus, tractor, box truck, speakers).
import * as THREE from 'three';
import { GATE, HAUL, lampsOn, SPEAKERS, STRINGS, strung, TREES } from '../maps/plaza';
import type { Glows, P3, Shapes } from './shapes';

const WARM = 0xffc46a, CREAM = 0xd8ccb4, INK = 0x2a2630, RED = 0xb8402f, GLASS = 0x2c3850;

// ── Strings of lamps ────────────────────────────────────────────────────────
function strings(g: Glows): THREE.LineSegments {
  const wire: number[] = [];
  for (const line of STRINGS) {
    const n = lampsOn(line);
    for (let i = 0; i < n; i++) {
      wire.push(...strung(line, i / n), ...strung(line, (i + 1) / n));
      if (i) {
        const [x, y, z] = strung(line, i / n);
        g.bulb([x, y - 0.1, z], 0.1, WARM, 2.7);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  const m = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x1c1a22 }));
  m.name = 'plaza:wires';
  return m;
}

// ── Gate, booth, trees ──────────────────────────────────────────────────────
function gate(s: Shapes, g: Glows): void {
  const { x0, x1, y0, y1, z, booth } = GATE;
  // lamps all round the name, on both sides
  for (const k of [-1, 1]) {
    const at = z + k * 0.45;
    const n = 22, m = 3;
    for (let i = 0; i <= n; i++) for (const y of [y0 + 0.17, y1 - 0.17]) g.bulb([x0 + 0.2 + ((x1 - x0 - 0.4) * i) / n, y, at], 0.075, WARM, 2.5);
    for (let i = 1; i < m; i++) for (const x of [x0 + 0.2, x1 - 0.2]) g.bulb([x, y0 + 0.17 + ((y1 - y0 - 0.34) * i) / m, at], 0.075, WARM, 2.5);
  }
  // the booth: light behind glass, all the way round
  const [w, d] = [1.3, 1.2];
  s.at(booth.x, 0, booth.z);
  g.at(booth.x, 0, booth.z);
  for (const k of [-1, 1]) for (const j of [-1, 1]) s.block(k * w - 0.07, 1, j * d - 0.07, k * w + 0.07, 2.2, j * d + 0.07, CREAM);
  s.block(-w - 0.16, 1, -d - 0.16, w + 0.16, 1.06, d + 0.16, CREAM);
  for (const k of [-1, 1]) {
    g.flat([[-w, 1.06, k * d], [w, 1.06, k * d], [w, 2.2, k * d], [-w, 2.2, k * d]], 0xffcf8c, 1.05);
    g.flat([[k * w, 1.06, -d], [k * w, 1.06, d], [k * w, 2.2, d], [k * w, 2.2, -d]], 0xffcf8c, 1.05);
    s.block(-0.05, 1.06, k * d - 0.03, 0.05, 2.2, k * d + 0.03, CREAM); // a bar in the window, a roll of tickets behind it
    s.round('x', [-0.6, 1.24, k * (d + 0.02)], 0.16, 0.1, 10, RED).round('x', [-0.36, 1.18, k * (d + 0.02)], 0.1, 0.1, 10, 0x3a9a90);
  }
  s.at();
  g.at();
}
const GREENS = [0x35502f, 0x3f5e34, 0x4c6e3c, 0x5a7d44];
function crown(s: Shapes, x: number, y: number, z: number, r: number, turn: number): void {
  const ring = (dy: number, q: number): P3[] => Array.from({ length: 7 }, (_, i) => {
    const a = turn + (i / 7) * Math.PI * 2, w = q * r * (1 + 0.16 * Math.sin(i * 2.6 + turn * 3));
    return [x + Math.cos(a) * w, y + dy * r + 0.1 * r * Math.sin(i * 1.9 + turn), z + Math.sin(a) * w];
  });
  s.loft([ring(-0.62, 0.42), ring(-0.2, 0.96), ring(0.32, 0.86), ring(0.74, 0.36)], (i, k) => GREENS[Math.min(3, k + Math.abs(i % 2))]);
}
const COUNTRY = [[-60, -44, 13], [-30, -58, 14], [28, -60, 14], [48, -52, 12], [60, 2, 13], [-46, 58, 12], [50, 56, 13], [-60, 8, 12], [-4, -62, 12], [30, 60, 12], [-14, 58, 11]] as const; // beyond the fence
function trees(s: Shapes): void {
  for (const [i, [x, z, h]] of [...TREES, ...COUNTRY].entries()) {
    const wide = i < TREES.length ? 1 : 1.7;
    if (i === TREES.length) s.as(-14, 15);
    s.round('y', [x, h * 0.25, z], 0.27, h * 0.25, 6, 0x4a3830, 0.19);
    for (const [dx, dy, dz, r] of [[0, 0.58, 0, 2.1], [1.2, 0.68, 0.7, 1.5], [-1.1, 0.74, -0.5, 1.55], [0.3, 0.88, -0.5, 1.35]]) crown(s, x + dx * wide, h * dy, z + dz * wide, r * wide, i * 1.7 + dx);
  }
  s.on(null);
}
// The tub on the hall's roof: as large as a car, and it is what one finds the way by.
function tub(s: Shapes): void {
  s.at(-30.4, 12.1, -25.5);
  const ring = (y: number, w: number, d: number): P3[] => [[-w, y, -d], [w, y, -d], [w, y, d], [-w, y, d]];
  s.stripes(ring(0, 0.72, 0.56), ring(1.55, 0.95, 0.76), 6, [RED, CREAM], [0, 0.8, 0]);
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4, r = Math.sqrt(i / 17);
    corn(s, Math.cos(a) * r * 0.78, 1.62 + (1 - r) * 0.42, Math.sin(a) * r * 0.6, 0.27, i);
  }
  s.at();
}
export function corn(s: Shapes, x: number, y: number, z: number, r: number, i: number): void {
  s.round('y', [x, y, z], r, r * 0.5, 6, i % 3 ? 0xf0dda6 : 0xe4c470, r * 0.55);
}
// The same behind lit glass: each one a little brighter or darker than the next.
export function hotCorn(g: Glows, x: number, y: number, z: number, r: number, i: number): void {
  g.bulb([x, y, z], r, [0xffe6a8, 0xf6cf7c, 0xffdc94][i % 3], [0.95, 0.72, 0.84, 0.62][(i * 7) % 4]);
}

// ── Windows on what is only a box ───────────────────────────────────────────
function windows(s: Shapes, g: Glows): void {
  const { x } = HAUL;
  // the bus: a row down each side, somebody left the light on
  for (const k of [-1, 1]) for (let i = 0; i < 5; i++) {
    const z = -8.1 + i * 1.36;
    if (k > 0) g.flat([[x + 1.312, 1.8, z], [x + 1.312, 1.8, z + 1.1], [x + 1.312, 2.65, z + 1.1], [x + 1.312, 2.65, z]], 0xffcf8c, 0.75);
    else s.flat([[x - 1.312, 1.8, z], [x - 1.312, 1.8, z + 1.1], [x - 1.312, 2.65, z + 1.1], [x - 1.312, 2.65, z]], GLASS, [x, 2, z]);
  }
  s.block(x + 1.3, 1.35, -8.4, x + 1.33, 1.5, -1.2, INK).block(x + 1.3, 1.62, -8.4, x + 1.32, 1.66, -1.2, INK);
  // the tractor of the transporter looks north
  s.flat([[x - 1.2, 1.7, 1.588], [x + 1.2, 1.7, 1.588], [x + 1.2, 2.7, 1.588], [x - 1.2, 2.7, 1.588]], GLASS, [x, 2, 3]);
  s.flat([[x + 1.412, 1.7, 2], [x + 1.412, 1.7, 3], [x + 1.412, 2.7, 3], [x + 1.412, 2.7, 2]], GLASS, [x, 2, 3]);
  for (const k of [-1, 1]) g.disc('z', [x + k * 1.05, 0.95, 1.585], 0.16, 0xffe2b0, 3).box(x + k * 0.9 - 0.06, 3, 2.2, x + k * 0.9 + 0.06, 3.07, 2.3, 0xffa040, 2);
  // the box truck, with a line of amber lamps along its edge
  s.flat([[21.1, 1.6, 2.238], [23.7, 1.6, 2.238], [23.7, 2.4, 2.238], [21.1, 2.4, 2.238]], GLASS, [22.4, 2, 3.4]);
  s.flat([[20.888, 1.6, 2.5], [20.888, 1.6, 3.7], [20.888, 2.4, 3.7], [20.888, 2.4, 2.5]], GLASS, [22.4, 2, 3.4]);
  for (let i = 0; i < 6; i++) g.box(20.87, 3.5, 4.8 + i * 1.3, 20.9, 3.56, 4.95 + i * 1.3, 0xffa040, 2);
}
// A small box on every post, and a green lamp that says it plays.
function speakers(s: Shapes, g: Glows): void {
  for (const p of SPEAKERS) {
    s.at(p.x, p.y, p.z).block(-0.17, 0.92, -0.09, 0.17, 1.2, 0.09, 0x9a948c).block(-0.12, 0.96, 0.09, 0.12, 1.12, 0.1, 0x4a464c).block(-0.05, 1.15, -0.05, 0.05, 1.22, 0.05, INK);
    g.at(p.x, p.y, p.z).bulb([0, 1.255, 0], 0.045, 0x46ff7a, 2.8);
  }
  s.at();
  g.at();
}

// Before the first row: whoever came without a car. One walks through all of it.
const CHAIRS: readonly (readonly [x: number, z: number, turn: number, cloth: number])[] = [
  [-6.4, -21, 0.1, 0xb8402f], [-5.1, -21.3, -0.05, 0xd9a52e], [-3.9, -20.9, -0.2, 0x3a9a90], [5.2, -22, -0.1, 0x5874b8], [6.5, -21.6, -0.25, 0xb8402f], [9.4, -20.4, -0.3, 0xd9a52e], [-10.6, -20.2, 0.3, 0x5874b8],
];
function chairs(s: Shapes): void {
  for (const [x, z, turn, cloth] of CHAIRS) {
    const [c, n] = [Math.cos(turn), Math.sin(turn)];
    const p = (a: number, y: number, b: number): P3 => [x + a * c + b * n, y, z - a * n + b * c];
    for (const k of [-0.27, 0.27]) s.rod(p(k, 0, -0.3), p(k, 0.98, 0.36), 0.045, 0xa87448).rod(p(k, 0, 0.42), p(k, 0.46, -0.32), 0.045, 0xa87448);
    const [a, b, d] = [[-0.25, 0.43, -0.3], [-0.25, 0.32, 0.08], [-0.25, 0.94, 0.36]] as const;
    for (const [e, f, away] of [[a, b, -1], [b, d, 1]] as const) for (const up of [1, -1]) s.flat([p(e[0], e[1] + up * 0.008, e[2]), p(-e[0], e[1] + up * 0.008, e[2]), p(-f[0], f[1] + up * 0.008, f[2]), p(f[0], f[1] + up * 0.008, f[2])], cloth, p(0, up * -5, away * 0.01));
  }
  // two blankets, and what is left of the popcorn
  for (const [x, z, w, d, tint] of [[0.8, -22.6, 2, 1.5, 0x7f8fb0], [-13.6, -21.8, 1.8, 1.4, 0xb8685a]] as const) {
    s.block(x - w / 2, 0.02, z - d / 2, x + w / 2, 0.07, z + d / 2, tint);
    for (let i = 1; i < 4; i++) s.block(x - w / 2 + (i * w) / 4 - 0.05, 0.07, z - d / 2, x - w / 2 + (i * w) / 4 + 0.05, 0.075, z + d / 2, CREAM);
    s.round('y', [x + 0.5, 0.2, z - 0.2], 0.1, 0.13, 8, RED, 0.14).round('y', [x + 0.5, 0.35, z - 0.2], 0.14, 0.03, 8, 0xf0dda6, 0.08);
  }
}

export function drawLot(s: Shapes, g: Glows): THREE.LineSegments {
  s.on(null).at();
  g.at();
  trees(s);
  tub(s);
  chairs(s);
  s.casts('no');
  gate(s, g);
  windows(s, g);
  speakers(s, g);
  s.casts('yes');
  return strings(g);
}
