import * as THREE from 'three';
import { BED, N, SIGN, TILE } from '../../casino/lawn/layout';
import { desk } from './drop';
import { bolt } from './late-show';
import { reseed, rnd } from './oven';
import { mat, Model, off } from './parts';

const CREAM = '#fbf0dc', WOOD = '#b9764a';

export function lawn(): Model {
  reseed(71);
  const m = new Model();
  // The neighbors' roofs.
  const house = (x: number, w: number, y: number, c: string, roof: string) => {
    m.box(x, y, w, 130, -200, 30, mat(c), 2);
    m.cut([[x - 14, y + 4], [x + w * 0.5, y - 48], [x + w + 14, y + 4]], -204, 40, mat(roof), 2);
    for (const k of [0.24, 0.72]) m.box(x + w * k - 10, y + 22, 20, 24, -170, 3, mat('#ffd88a', { glow: 0.6 }), 1);
  };
  house(232, 150, 128, '#7a5fae', '#c04a3a'); house(752, 128, 96, '#3f8f98', '#a8402f'); house(1098, 122, 104, '#c9774f', '#5a3a86');
  for (const [x, s] of [[916, 0.72], [1078, 0.8], [1226, 0.6]] as const) { m.box(x - 5, 180, 10, 60, -190, 10, mat('#5a3238'), 1); for (let i = 0; i < 3; i++) m.box(x - (34 - i * 9) * s, 176 - i * 26 * s, (68 - i * 18) * s, 28 * s, -196, 26, mat(off('#3f7360', 0.1), { rough: 0.95 }), 6); }
  // The ground around the bed, and the wooden frame.
  m.box(204, 206, 1032, 490, -120, 30, mat('#4f7f45', { rough: 1 }), 10);
  for (let i = 0; i < 900; i++) { const [x, y] = [212 + rnd() * 1016, 214 + rnd() * 470]; const b = m.rod(x, y, -86, 2.4, 12 + rnd() * 8, mat(off('#5f9450', 0.24), { rough: 1 }), 'y', 0.2, 5); b.rotation.set(0.7 + rnd() * 0.5, 0, (rnd() - 0.5) * 0.9); }
  // The picket fence, freshly painted.
  for (let i = 0; i < 31; i++) { const x = 212 + i * 33.4; const c = mat(off('#f6ead6', 0.05), { rough: 0.6 }); const t = 140 + Math.sin(i * 0.9) * 2; m.cut([[x, 232], [x, t + 12], [x + 12, t], [x + 24, t + 12], [x + 24, 232]], -84, 9, c, 1.6); }
  for (const y of [166, 206]) m.box(206, y, 1028, 11, -94, 10, mat('#e2d2b8'), 2);
  const [bw, bh] = [N * TILE.w, N * TILE.h];
  m.box(BED.x - 6, BED.y - 6, bw + 12, bh + 26, -78, 20, mat('#3a2230', { rough: 1 }), 2);
  const plank = (x: number, y: number, w: number, h: number, d = 74) => m.box(x, y, w, h, -80, d, mat(off(WOOD, 0.08), { rough: 0.8 }), 4);
  plank(BED.x - 28, BED.y - 26, bw + 56, 22, 60); plank(BED.x - 28, BED.y + bh + 14, bw + 56, 26, 92);
  plank(BED.x - 28, BED.y - 6, 23, bh + 24); plank(BED.x + bw + 5, BED.y - 6, 23, bh + 24);
  for (const x of [BED.x - 16, BED.x + bw + 16]) for (const y of [BED.y - 15, BED.y + bh + 27]) bolt(m, x, y, y > 400 ? 13 : -19, 6);
  // Two signs on one post.
  const s = SIGN;
  m.box(s.x - 11, s.y - 74, 22, 360, -80, 26, mat('#8a5436'), 3);
  const board = (y: number, w: number, h: number, c: string, tilt: number) => { const g = new Model(true); g.box(-w / 2, -h / 2, w, h, 0, 12, mat(c, { rough: 0.75 }), 5); g.box(-w / 2 + 7, -h / 2 + 7, w - 14, h - 14, 11, 3, mat(CREAM, { rough: 0.6 }), 4); for (const k of [-1, 1]) bolt(g, k * (w / 2 - 17), -h / 2 + 17, 14, 5); g.position.set(s.x - 720, 405 - y, -52); g.rotation.z = tilt; m.add(g); };
  board(s.y + 14, 330, 164, '#c0432e', 0.012);
  board(s.y + 168, 262, 92, '#2f8f88', -0.02);
  // Things left on the grass.
  const can = new Model(true);
  can.rod(0, 0, 0, 30, 46, mat('#ffc71f', { rough: 0.4 }), 'y', 30, 32); can.ring(-36, -4, 0, 17, 4, mat('#ffc71f', { rough: 0.4 }));
  const sp = can.rod(44, -8, 0, 6, 52, mat('#ffc71f', { rough: 0.4 }), 'y', 5, 20); sp.rotation.z = -0.8; const ro = can.rod(66, -27, 0, 13, 9, mat('#d99a10'), 'y', 8, 24); ro.rotation.z = -0.8;
  can.position.set(1156 - 720, 405 - 634, -50); can.rotation.x = 0.35; m.add(can);
  // The name on the fence.
  m.box(238, 50, 500, 78, -84, 14, mat('#7a3742'), 8); m.box(246, 57, 484, 64, -72, 6, mat('#5f8f4c'), 6);
  for (const x of [280, 690]) m.box(x, 120, 12, 60, -88, 10, mat('#8a5436'), 2);
  m.letters('THE MINEFIELD', 488, 90, 54, -66, 16, '#ffe9bd', '#7c2f28', { track: 0.02 });
  desk(m, '#8a5436', '#6d3f2c', CREAM, '#6fae4a');
  return m;
}

const grass = (m: Model, w: number, d: number, y: number, n: number, seedling = 1) => {
  for (let i = 0; i < n; i++) {
    const [x, z] = [(rnd() - 0.5) * w, (rnd() - 0.5) * d];
    const b = m.rod(x, y - 7 * seedling, z, 2.3, 15 * seedling + rnd() * 7, mat(off(rnd() > 0.5 ? '#7cc04e' : '#69ad46', 0.2), { rough: 1 }), 'y', 0.2, 5);
    b.rotation.set((rnd() - 0.5) * 0.7, 0, (rnd() - 0.5) * 0.9);
  }
};
// One piece of turf, seen from above; it stands on y = 0.
export const turf = (k: number) => (): Model => {
  reseed(80 + k * 13);
  const m = new Model(true);
  m.box(-46, -20, 92, 20, -46, 92, mat('#6b4030', { rough: 1 }), 6);
  m.box(-47, -31, 94, 15, -47, 94, mat(k % 2 ? '#64a843' : '#72b64b', { rough: 1 }), 7);
  grass(m, 84, 84, -31, 260);
  if (k === 1) for (const [x, z] of [[-24, 18], [-14, 26]] as const) { for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.28; m.ball(x + Math.cos(a) * 5, -46, z + Math.sin(a) * 5, 3.4, mat('#fff6ea')); } m.ball(x, -48, z, 3.2, mat('#ffc71f')); }
  if (k === 3) { m.rod(20, -38, -14, 5, 14, mat('#fbe9cf')); m.ball(20, -46, -14, 12, mat('#e5402c', { rough: 0.4 }), 0.7); for (const [x, z] of [[16, -6], [25, -8], [20, -20]] as const) m.ball(x, -52, z, 2.4, mat('#fff')); }
  return m;
};
export function pit(): Model {
  reseed(95);
  const m = new Model(true);
  const soil = (l = 0.12) => mat(off('#5a3528', l), { rough: 1 });
  m.box(-46, 2, 92, 8, -46, 92, mat('#4a2a24', { rough: 1 }), 4);
  for (let i = 0; i < 70; i++) { const a = rnd() * 6.283; const e = 0.86 + rnd() * 0.14; const q = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); m.ball((Math.cos(a) / q) * 41 * e, 0 - rnd() * 5, (Math.sin(a) / q) * 41 * e, 4 + rnd() * 5, soil(0.2), 0.8); }
  return m;
}
// What lies under it.
export function battery(): Model {
  const m = new Model(true);
  m.rod(0, -22, 0, 17, 36, mat('#2c7d78', { rough: 0.3, env: 1.6 }), 'y', 17, 36);
  m.rod(0, -26, 0, 17.4, 13, mat('#ffc71f', { rough: 0.35, glow: 0.3 }), 'y', 17.4, 36);
  m.rod(0, -42, 0, 17.6, 5, mat('#e6dcea', { metal: 0.7, rough: 0.25 }), 'y', 16.5, 36);
  m.rod(0, -48, 0, 7, 7, mat('#e6dcea', { metal: 0.7, rough: 0.25 }), 'y', 6.5, 24);
  m.cut(([[0.12, -0.66], [-0.42, 0.12], [-0.06, 0.12], [-0.14, 0.66], [0.42, -0.14], [0.05, -0.14]] as const).map(([a, b]) => [a * 26, -24 + b * 26] as const), 15, 4, mat(CREAM, { glow: 0.3 }), 0.5);
  return m;
}
export function gear(): Model {
  const m = new Model(true);
  const s = new THREE.Shape();
  const n = 9;
  for (let i = 0; i < n * 4; i++) { const a = (i / (n * 4)) * Math.PI * 2; const r = i % 4 < 2 ? 27 : 20.5; const p = [Math.cos(a) * r, Math.sin(a) * r + 26] as const; if (i) s.lineTo(...p); else s.moveTo(...p); }
  s.closePath();
  const h = new THREE.Path(); h.absarc(0, 26, 8, 0, 7, true); s.holes.push(h);
  m.cut(s, -6, 13, mat('#ffb83a', { metal: 0.45, rough: 0.32, env: 1.6 }), 2);
  return m;
}
export const mine = (awake: boolean) => (): Model => {
  const m = new Model(true);
  const body = mat(awake ? '#c3301f' : '#4a3a63', { rough: 0.32, env: 1.5 });
  m.ball(0, -26, 0, 27, body);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28 + 0.2; m.rod(Math.cos(a) * 25, -28 - Math.sin(a) * 25, -4, 5, 11, mat('#2a1b3c', { rough: 0.4 }), 'y', 3.6, 16).rotation.z = a - Math.PI / 2; }
  m.ring(0, -26, 20, 15, 3, mat('#2a1b3c'));
  m.rod(0, -26, 22, 13, 6, mat('#1a1026', { rough: 0.2 }), 'z');
  if (awake) { m.ball(0, -26, 23, 8.5, mat('#fff1c4', { glow: 1.1 })); m.ball(1, -26, 30, 3.6, mat('#e5301c')); } else m.box(-10, -27.6, 20, 3.4, 24, 3, mat('#ffb45c', { glow: 0.5 }), 1);
  return m;
};
export const clod = (k: number) => (): Model => {
  reseed(130 + k * 7);
  const m = new Model(true);
  for (let i = 0; i < 4; i++) m.ball((rnd() - 0.5) * 12, (rnd() - 0.5) * 9, (rnd() - 0.5) * 10, 5 + rnd() * 4, mat(off('#6b4030', 0.16), { rough: 1 }));
  if (k) grass(m, 14, 14, -5, 16, 0.8);
  return m;
};
