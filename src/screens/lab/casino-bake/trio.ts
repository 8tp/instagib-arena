import * as THREE from 'three';
import { BALLS, BOARD, bulbs, CASES, CELL, cellX, DIAL, GLASS, HEAP, SHELF, SIGN, TUBE, WHEELS } from '../../casino/trio/layout';
import { desk } from './drop';
import { bolt } from './late-show';
import { reseed, rnd } from './oven';
import { mat, Model, off, paint } from './parts';
import { kernel } from './props';

const CREAM = '#fbf0dc', INK = '#241630', YELLOW = '#ffc71f', RED = '#d23a2a', BLUE = '#4f5bd0', NAVY = '#2a2f74';
const chrome = () => mat('#e6dcea', { metal: 0.75, rough: 0.22, env: 1.7 });
const brass = () => mat('#e8a93f', { metal: 0.6, rough: 0.3, env: 1.5 });
const ZAP = [[0.12, -0.66], [-0.42, 0.12], [-0.06, 0.12], [-0.14, 0.66], [0.42, -0.14], [0.05, -0.14]] as const;
const zap = (x: number, y: number, r: number) => ZAP.map(([a, b]) => [x + a * r, y + b * r] as const);

// A frame around a hole: x, y, w, h of the hole, t = how wide the frame is.
function frame(m: Model, { x, y, w, h }: { x: number; y: number; w: number; h: number }, t: number, z: number, d: number, mt: THREE.Material, r = 4) {
  m.box(x - t, y - t, w + t * 2, t, z, d, mt, r); m.box(x - t, y + h, w + t * 2, t, z, d, mt, r);
  m.box(x - t, y - t, t, h + t * 2, z, d, mt, r); m.box(x + w, y - t, t, h + t * 2, z, d, mt, r);
}
function sign(m: Model, text: string, board: string, edge: string, side: string) {
  const s = SIGN;
  m.box(s.x, s.y, s.w, s.h, 60, 22, mat(edge), 6);
  m.box(s.x + 18, s.y + 18, s.w - 36, s.h - 26, 78, 8, mat(board), 4);
  m.letters(text, 720, s.y + s.h / 2 + 5, s.size, 84, 16, '#fff0d2', side);
  for (const [x, y] of bulbs) { m.rod(x, y, 84, 7.4, 6, mat('#3a2038'), 'z', 6, 20); m.ball(x, y, 90, 5.4, mat('#e8c084', { rough: 0.25, glow: 0.1 })); }
  const b = BOARD;
  m.box(b.x - 9, b.y - 8, b.w + 18, b.h + 16, -10, 44, mat(edge), 4);
  m.box(b.x, b.y, b.w, b.h, 26, 10, mat('#f6efdf', { rough: 0.45, glow: 0.16 }), 2);
  for (const ry of [b.y + 5, b.y + b.h - 7]) m.box(b.x + 4, ry, b.w - 8, 2, 35, 3, mat('#cfc3ae'), 0.5);
}

// A popcorn cart: striped awning, two glass cases, spoked wheels.
export function cart(): Model {
  reseed(211);
  const m = new Model();
  m.box(222, 120, 996, 570, -84, 14, mat('#3a1420'), 0);
  const red = mat(RED, { rough: 0.42 });
  // Posts and beams, with the holes for the cases and the reels between them.
  m.box(214, 104, 1012, 90, -70, 74, red, 5);
  for (const [x, w] of [[214, 26], [390, 24], [1026, 24], [1200, 26]] as const) m.box(x, 150, w, 540, -70, 74, red, 5);
  m.box(214, 566, 1012, 124, -70, 74, red, 5);
  for (const c of CASES) {
    m.box(c.x, c.y, c.w, c.h, -70, 8, mat('#7a2c2a', { rough: 0.9 }), 0);
    frame(m, c, 7, -6, 16, brass(), 3);
    m.rod(c.x + c.w / 2, c.y + 14, -34, 3, 30, brass());
    // The corn: a heap, higher in the middle.
    for (let i = 0; i < 190; i++) { const k = rnd(); const x = c.x + 9 + k * (c.w - 18); const top = HEAP + 14 - Math.sin(k * Math.PI) * 26; kernel(m, x, top + Math.sqrt(rnd()) * (c.y + c.h - 8 - top), -40 + rnd() * 20, 9 + rnd() * 3); }
  }
  frame(m, GLASS, 13, -20, 44, brass(), 6);
  frame(m, GLASS, 4, -60, 64, mat('#2c0f1c', { rough: 0.9 }), 1);
  // The panel under the reels, and the shelf the tubs stand on.
  m.box(420, 592, 600, 84, 0, 6, mat('#7c2030', { rough: 0.7 }), 3);
  for (let i = 1; i < 3; i++) m.box(420 + i * 200 - 3, 592, 6, 84, 2, 8, brass(), 2);
  m.box(404, SHELF, 632, 14, 0, 66, mat('#a8602f'), 3);
  // The awning: stripes that lean out, a round end on each.
  const n = 15, w = 1068 / n;
  for (let i = 0; i < n; i++) {
    const x = 186 + i * w, mt = mat(off(i % 2 ? CREAM : '#e5402c', 0.02), { rough: 0.7 });
    const b = m.box(x + 0.5, -12, w - 1, 100, 4, 6, mt, 1.5);
    b.rotation.x = -0.72; b.position.z = 8;
    m.rod(x + w / 2, 71, 42, w / 2 - 0.6, 5, mt, 'z', w / 2 - 0.6, 36);
  }
    sign(m, 'POPCORN', '#a3271f', '#7c1c22', '#8c1f18');
  // Wheels, half behind the desk.
  for (const x of WHEELS) {
    const y = 664, R = 92;
    m.ring(x, y, 46, R, 8, mat('#a8602f', { rough: 0.6 })); m.ring(x, y, 46, R + 5, 4.5, mat('#4b2a3a', { rough: 0.8 }));
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + 0.13; m.rod(x + Math.cos(a) * R * 0.5, y + Math.sin(a) * R * 0.5, 46, 4, R, mat('#c98a4a')).rotation.z = -a + Math.PI / 2; }
    m.rod(x, y, 50, 19, 24, brass(), 'z'); m.rod(x, y, 60, 9, 12, mat(RED), 'z');
  }
  desk(m, '#a92f28', '#7f2025', CREAM, YELLOW);
  return m;
}

// A transformer: insulators, a tube, a dial, stripes that warn.
export function charge(): Model {
  reseed(223);
  const m = new Model();
  const body = mat(BLUE, { rough: 0.45 }), deep = mat(NAVY, { rough: 0.6 });
  m.box(224, 128, 992, 562, -84, 14, mat('#171a44'), 0);
  // Cooling ribs, on both sides.
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) m.box(720 + s * (508 + i * 12) - 5, 176 + i * 5, 10, 510 - i * 10, -76, 66 - i * 9, mat(off('#6a78e0', 0.04), { rough: 0.45 }), 4);
  m.box(218, 104, 1004, 90, -70, 74, body, 7);
  for (const [x, w] of [[218, 188], [1034, 188]] as const) m.box(x, 150, w, 540, -70, 74, body, 7);
  m.box(218, 584, 1004, 106, -70, 74, body, 7);
  // The cream frame, as on the one in the hall.
  frame(m, GLASS, 19, -14, 34, mat('#f2e3bd', { rough: 0.5 }), 6);
  frame(m, GLASS, 4, -60, 84, deep, 1);
  // Stripes.
  m.box(236, 590, 968, 22, 0, 9, mat(INK), 3);
  m.sheet(239, 592, 962, 18, 9.6, paint(962, 18, (g) => { g.fillStyle = '#f7bd26'; g.fillRect(0, 0, 962, 18); g.fillStyle = INK; for (let x = -20; x < 990; x += 38) { g.beginPath(); g.moveTo(x, 18); g.lineTo(x + 19, 18); g.lineTo(x + 37, 0); g.lineTo(x + 18, 0); g.fill(); } }, 3), { rough: 0.5 });
  // Three sockets for the lamps.
  m.box(404, SHELF - 6, 632, 22, 0, 60, deep, 4);
  for (let i = 0; i < 3; i++) { const x = cellX(i) + CELL.w / 2; m.rod(x, SHELF - 12, 26, 25, 13, chrome()); m.rod(x, SHELF - 20, 26, 21, 6, mat('#f2e3bd')); }
  // Insulators: plates of china, one on the other.
  const china = mat('#f4ead2', { rough: 0.25, env: 1.4 });
  for (const b of BALLS) {
    m.rod(b.x, 106, -20, 66, 12, chrome());
    for (let i = 0; i < 4; i++) { m.rod(b.x, 95 - i * 12, -20, 60 - i * 6, 8, i % 2 ? mat('#e2583c', { rough: 0.3 }) : china, 'y', 56 - i * 6); m.rod(b.x, 89 - i * 12, -20, 30, 8, china); }
    m.ball(b.x, b.y, -20, 21, chrome());
  }
  // The tube: caps, a dark back, a spring inside.
  const t = TUBE;
  m.box(t.x - t.w / 2 - 14, t.y - t.h / 2 - 28, t.w + 28, t.h + 56, 0, 7, deep, 14);
  m.rod(t.x, t.y, 14, t.w / 2, t.h, mat('#131640', { rough: 0.3, env: 1.6 }));
  for (const s of [-1, 1]) { m.rod(t.x, t.y + s * (t.h / 2 + 8), 14, t.w / 2 + 6, 20, chrome()); m.rod(t.x, t.y + s * (t.h / 2 - 12), 40, 8, 26, chrome(), 'y', 8); }
  // The dial: calm on the left, too much on the right.
  const d = DIAL;
  m.rod(d.x, d.y, 4, d.r + 14, 16, chrome(), 'z'); m.rod(d.x, d.y, 8, d.r + 3, 14, deep, 'z');
  m.sheet(d.x - d.r, d.y - d.r, d.r * 2, d.r * 2, 16, paint(d.r * 2, d.r * 2, (g) => {
    const r = d.r; g.translate(r, r);
    g.fillStyle = '#fbf3e0'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
    const at = (k: number) => Math.PI * (0.83 + k * 1.34);
    for (const [a, b, c] of [[0, 0.5, '#58b6a6'], [0.5, 0.76, '#ffc71f'], [0.76, 1, '#ea3f28']] as const) { g.strokeStyle = c; g.lineWidth = 12; g.beginPath(); g.arc(0, 0, r - 14, at(a), at(b)); g.stroke(); }
    g.strokeStyle = INK; for (let i = 0; i <= 20; i++) { const a = at(i / 20), l = i % 5 ? 7 : 13; g.lineWidth = i % 5 ? 1.6 : 3; g.beginPath(); g.moveTo(Math.cos(a) * (r - 8), Math.sin(a) * (r - 8)); g.lineTo(Math.cos(a) * (r - 8 - l), Math.sin(a) * (r - 8 - l)); g.stroke(); }
  }, 4), { rough: 0.4 });
  // A sign with a bolt.
  const w: [number, number][] = [[d.x, 436], [d.x + 62, 540], [d.x - 62, 540]];
  m.cut(w, 4, 8, mat(INK), 3); m.cut(w.map(([x, y]) => [d.x + (x - d.x) * 0.8, 505 + (y - 505) * 0.8] as const), 10, 6, mat(YELLOW, { rough: 0.4 }), 2);
  m.cut(zap(d.x, 509, 42), 15, 5, mat(INK), 1);
  for (const s of [-1, 1]) for (const y of [184, 562]) for (const x of [418, 484]) bolt(m, 720 + s * x, y, 4, 7);
  for (const x of [500, 930]) m.box(x, 90, 10, 24, 40, 24, mat(INK), 1);
  sign(m, 'OVERCHARGE', '#3b43ad', NAVY, '#262a6b');
  desk(m, '#3f49b4', NAVY, CREAM, YELLOW);
  return m;
}

// ── What is on the reels ────────────────────────────────────────────────────
export function piece(): Model {
  reseed(47);
  const m = new Model(true);
  const light = () => mat(off('#ffedb8', 0.07), { rough: 0.85 });
  for (const [x, y, z, r] of [[0, 4, 0, 24], [-24, -6, 4, 20], [22, -10, 2, 21], [-6, -26, 0, 20], [-20, 20, 6, 17], [20, 18, 8, 18], [4, 0, 22, 17], [30, 6, -4, 13]] as const) m.ball(x, y, z, r, light());
  m.ball(3, 30, 14, 11, mat('#e8a93a', { rough: 0.7 })); m.ball(-4, 12, 32, 7, mat('#f3c766', { rough: 0.8 }));
  return m;
}
export function cob(): Model {
  reseed(53);
  const m = new Model(true);
  m.ball(0, -8, 0, 25, mat('#e59a1e'), 1.9);
  for (let j = 0; j < 13; j++) { const y = -52 + j * 7.4, r = 26.5 * Math.sqrt(Math.max(0.05, 1 - ((y + 8) / 51) ** 2)); const n = Math.max(5, Math.round(r / 1.75)); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + (j % 2) * 0.2; m.ball(Math.cos(a) * r, y, Math.sin(a) * r, 5.1, mat(off('#ffc92e', 0.07), { rough: 0.35 })); } }
  for (const [s, z, c] of [[-1, 16, '#5fa545'], [1, 18, '#74bb52']] as const) m.cut([[0, 56], [s * 20, 50], [s * 40, 14], [s * 44, -18], [s * 25, 6], [s * 8, 24]], z, 9, mat(c, { rough: 0.7 }), 3.5);
  m.rod(0, 54, 4, 8, 16, mat('#8fcf6a'));
  return m;
}
export function salt(): Model {
  const m = new Model(true);
  m.rod(0, 14, 0, 31, 76, mat('#3f9ccf', { rough: 0.3, env: 1.4 }), 'y', 24, 40);
  m.rod(0, 16, 0, 30.6, 36, mat(CREAM, { rough: 0.5 }), 'y', 27.4, 40);
  m.rod(0, -30, 0, 27, 12, chrome(), 'y', 26, 40); m.ball(0, -36, 0, 26, chrome(), 0.72);
  for (const [x, z] of [[0, 0], [-11, 4], [11, 4], [-5, 14], [6, 14], [0, -10]] as const) m.ball(x, -36 - Math.sqrt(26 * 26 - x * x - z * z) * 0.72, z, 2.9, mat(INK));
  m.letters('SALT', 0, 16, 25, 29, 3, '#2f7fae', '#2f7fae', { track: 0.02 });
  return m;
}
export function butter(): Model {
  const m = new Model(true);
  m.rod(0, 34, 0, 50, 8, mat('#6fb7d8', { rough: 0.25, env: 1.4 }), 'y', 58, 48); m.rod(0, 29, 0, 55, 4, mat(CREAM, { rough: 0.3 }), 'y', 58, 48);
  m.box(-26, -22, 62, 48, -26, 50, mat('#ffd23d', { rough: 0.35 }), 5);
  const slice = m.box(-46, -20, 13, 46, -26, 50, mat('#ffe07a', { rough: 0.35 }), 4); slice.rotation.z = 0.3;
  for (const [x, w, h] of [[-18, 15, 22], [2, 18, 32], [24, 13, 17]] as const) m.box(x, -24, w, h, 20, 7, mat('#fff0a8', { rough: 0.2 }), 3.4);
  m.box(-27, -25, 64, 8, -27, 53, mat('#fff0a8', { rough: 0.2 }), 3.8);
  return m;
}
export function kettle(): Model {
  reseed(59);
  const m = new Model(true);
  const red = mat('#e23b28', { rough: 0.25, env: 1.4 });
  m.ball(0, 16, 0, 46, red, 0.86); m.rod(0, -14, 0, 44, 20, red, 'y', 40, 40); m.rod(0, -25, 0, 44, 6, brass(), 'y', 44, 40);
  for (let i = 0; i < 26; i++) { const a = rnd() * 6.3, q = Math.sqrt(rnd()); kernel(m, Math.cos(a) * q * 32, -32 - (1 - q) * 15, Math.sin(a) * q * 28, 7.5); }
  const arc = new THREE.Mesh(new THREE.TorusGeometry(46, 3.6, 12, 40, Math.PI), brass()); arc.position.set(0, 18, -4); arc.castShadow = true; m.add(arc);
  m.cut(zap(0, 16, 44), 42, 6, mat(CREAM), 1);
  return m;
}
export function wild(): Model {
  const m = new Model(true);
  const big = (r: number, dy: number) => ZAP.map(([a, b]) => [a * r * 1.12, b * r + dy] as const);
  m.cut(ZAP.map(([a, b]) => [a * 92 + (a > 0 ? 7 : -7) , b * 82 + (b > 0 ? 7 : -7)] as const), -12, 16, mat('#e2402a', { rough: 0.4 }), 3);
  m.cut(big(82, 0), 2, 16, mat(YELLOW, { rough: 0.3, glow: 0.2 }), 3.5);
  m.cut(big(42, 0), 17, 4, mat('#fff8de', { glow: 0.4 }), 1);
  return m;
}
export function lamp(): Model {
  const m = new Model(true);
  m.ball(0, -16, 0, 37, mat('#ffe28a', { rough: 0.12, env: 2, glow: 0.35 })); m.rod(0, 19, 0, 20, 20, mat('#ffd668', { rough: 0.15, env: 2, glow: 0.25 }), 'y', 29, 36);
  for (let i = 0; i < 4; i++) m.rod(0, 32 + i * 6.5, 0, 19 - i * 1.2, 5.5, i % 2 ? mat('#a99cb8', { metal: 0.6, rough: 0.35 }) : chrome(), 'y', 19 - i * 0.6, 32);
  m.ball(0, 57, 0, 8, mat(INK));
  m.cut([[-14, 6], [-9, -18], [-3, -6], [2, -22], [7, -6], [13, -19], [15, 6], [11, 6], [10, -5], [6, 4], [2, -9], [-3, 4], [-8, -5], [-10, 6]], 34, 4, mat('#ff7a2a', { glow: 0.9 }), 0.8);
  return m;
}
// A small lamp of glass, one under each reel.
export function dome(): Model {
  const m = new Model(true);
  m.ball(0, -4, 0, 18, mat('#8fdcff', { rough: 0.1, env: 2.2, glow: 0.12 }), 1.25);
  return m;
}
export function plug(): Model {
  const m = new Model(true);
  for (const s of [-1, 1]) m.box(s * 15 - 5.5, -60, 11, 36, -4, 9, chrome(), 3);
  m.box(-35, -28, 70, 13, -20, 42, mat('#54c0a4', { rough: 0.35 }), 5);
  m.box(-29, -18, 58, 46, -18, 38, mat('#2f9b86', { rough: 0.35 }), 12); m.rod(0, 34, 0, 12, 16, mat('#23786c'), 'y', 16, 28);
  m.rod(0, 52, 0, 6, 26, mat(INK), 'y', 6, 20);
  m.cut(zap(0, 5, 34), 19, 5, mat('#ffe28a', { glow: 0.2 }), 1);
  return m;
}
export function magnet(): Model {
  const m = new Model(true);
  const s = new THREE.Shape();
  s.absarc(0, 8, 46, 0, Math.PI, false); s.lineTo(-46, -22); s.lineTo(-20, -22); s.lineTo(-20, 8); s.absarc(0, 8, 20, Math.PI, 0, true); s.lineTo(20, -22); s.lineTo(46, -22); s.closePath();
  const e = m.cut(s, -12, 26, mat('#e2402a', { rough: 0.3 }), 4); e.position.y = 4;
  for (const k of [-1, 1]) m.box(k * 33 - 14, 14, 28, 30, -13, 28, chrome(), 4);
  return m;
}
