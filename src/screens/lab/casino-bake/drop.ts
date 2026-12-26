import * as THREE from 'three';
import { DESK, FLOOR, MID, PLANK } from '../../casino/drop/layout';
import { bolt } from './late-show';
import { reseed, rnd } from './oven';
import { mat, Model, off, paint } from './parts';

const CREAM = '#fbf0dc', TOMATO = '#ff4d2e';

// The desk every machine has, in its own colors.
export function desk(m: Model, body: string, panel: string, top: string, line: string) {
  const d = DESK;
  m.box(d.x, d.y + 6, d.w, d.h, -40, 176, mat(body), 12);
  m.box(d.x + 14, d.y + 24, d.w - 28, d.h - 34, 130, 9, mat(panel), 6);
  m.box(d.x - 5, d.y, d.w + 10, 17, -44, 190, mat(top, { rough: 0.45 }), 6);
  m.box(d.x + 2, d.y + d.h - 5, d.w - 4, 9, 118, 22, mat(line, { rough: 0.5 }), 4);
  for (const bx of [d.x + 28, d.x + d.w - 28]) for (const by of [d.y + 38, d.y + d.h - 22]) bolt(m, bx, by, 138, 7);
}

// A gabled box with an evening in it.
export function dropBox(): Model {
  reseed(23);
  const m = new Model();
  const roof: [number, number][] = [[MID, 52], [1236, 300], [1236, 690], [204, 690], [204, 300]];
  // The painted sky.
  m.sheet(200, 10, 1040, 690, -70, paint(1040, 690, (g) => {
    const sky = g.createLinearGradient(0, 0, 0, 690);
    for (const [k, c] of [[0, '#1d1440'], [0.35, '#35246a'], [0.62, '#7a4590'], [0.8, '#d8697a'], [0.92, '#ff9e63'], [1, '#ffc27a']] as const) sky.addColorStop(k, c);
    g.fillStyle = sky;
    g.beginPath();
    roof.forEach(([x, y], i) => (i ? g.lineTo(x - 200, y - 10) : g.moveTo(x - 200, y - 10)));
    g.fill();
    g.clip();
    for (let i = 0; i < 90; i++) { const y = rnd() * 380; g.fillStyle = `rgba(255,240,214,${(0.2 + rnd() * 0.6) * (1 - y / 420)})`; g.beginPath(); g.arc(rnd() * 1040, y, 0.7 + rnd() * 1.3, 0, 7); g.fill(); }
  }, 2), { rough: 1, env: 0, glow: 0 });
  // The moon hangs on a thread.
  m.rod(1064, 236, -30, 0.8, 90, mat('#cbb6d8'));
  m.rod(1064, 300, -36, 33, 12, mat('#ffedc4', { glow: 0.55 }), 'z');
  for (const [dx, dy, r] of [[-10, -8, 7], [9, 6, 5], [-3, 14, 4]] as const) m.rod(1064 + dx, 300 + dy, -29, r, 3, mat('#eccf98', { glow: 0.3 }), 'z');
  // Cardboard hills, one behind the other, and what stands on them.
  const hill = (z: number, c: string, base: number, f: (x: number) => number) => {
    const p: [number, number][] = [[206, 690]];
    for (let x = 206; x <= 1234; x += 12) p.push([x, base + f(x)]);
    p.push([1234, 690]);
    m.cut(p, z, 9, mat(c, { rough: 0.95 }), 1.4);
  };
  hill(-62, '#8a4f86', 540, (x) => Math.sin(x / 130) * 26 + Math.sin(x / 47) * 6);
  hill(-46, '#5f3a75', 580, (x) => Math.sin(x / 95 + 2) * 20 + Math.sin(x / 33) * 4);
  // A water tower on the left, trees made of boxes.
  const wood = mat('#5a2c35');
  for (const [dx, lean] of [[-22, 0.06], [0, 0], [22, -0.06]] as const) m.rod(282 + dx, 545, -34, 3.4, 110, wood).rotation.z = lean;
  m.rod(282, 480, -34, 32, 42, mat('#c9583f'), 'y', 32, 24);
  m.rod(282, 451, -34, 36, 18, mat('#8c3a34'), 'y', 4, 24);
  for (const [x, s] of [[1172, 1], [1130, 0.7], [356, 0.6], [1206, 0.62]] as const) {
    m.box(x - 4 * s, 590, 8 * s, 44, -36, 8, wood, 1);
    for (let i = 0; i < 4; i++) m.box(x - (34 - i * 8) * s, 596 - (i + 1) * 24 * s, (68 - i * 16) * s, 25 * s, -46 + i * 2, 26 - i * 4, mat(off('#3f6b5c', 0.12), { rough: 0.95 }), 4);
  }
  // The frame: planks along the gable and the sides.
  const plank = (ax: number, ay: number, bx: number, by: number, w: number, z: number, d: number, c: string) => {
    const len = Math.hypot(bx - ax, by - ay);
    const b = m.box((ax + bx) / 2 - len / 2, (ay + by) / 2 - w / 2, len, w, z, d, mat(c, { rough: 0.7 }), 3);
    b.rotation.z = -Math.atan2(by - ay, bx - ax);
  };
  const [apex, eave] = [46, 302];
  for (const s of [-1, 1]) {
    const x = MID + s * 524;
    plank(x, 292, x, 690, 26, -74, 92, off('#2f8f88', 0.05));
    plank(MID, apex, MID + s * 548, eave + 12, 30, -74, 104, '#e5483a');
    plank(MID, apex + 14, MID + s * 536, eave + 19, 8, 26, 10, CREAM);
  }
  // The ridge, and the plank on which the robot stands.
  m.box(MID - 20, 34, 40, 26, -80, 112, mat('#8c2f33'), 5);
  m.box(MID - 58, PLANK, 116, 11, 24, 70, mat('#c98a52'), 3);
  for (const s of [-1, 1]) { m.box(MID + s * 44 - 4, 74, 8, PLANK - 70, 26, 8, mat('#8a5436'), 2); m.box(MID + s * 44 - 4, PLANK + 9, 8, 7, 80, 8, mat('#8a5436'), 2); }
  // The name slides down the roof.
  const lean = Math.atan2(eave + 12 - apex, 548);
  [...'DROP'].forEach((c, i) => {
    const along = 168 + i * 78;
    const [x, y] = [MID - 548 + (along + 0) * Math.cos(lean), eave + 12 - along * Math.sin(lean)];
    const up = 53;
    const g = new Model(true);
    g.letters(c, 0, 0, 104, -14, 30, '#ffe9bd', '#b5341f', { track: 0 });
    g.position.set(x - up * Math.sin(lean) - MID, 405 - (y - up * Math.cos(lean)), 0);
    g.rotation.z = lean;
    m.add(g);
  });
  // Ground.
  m.box(200, FLOOR - 4, 1040, 36, -72, 200, mat('#574570', { rough: 0.95 }), 3);
  for (let i = 0; i < 14; i++) m.box(MID - 403 + i * 62 - 2, FLOOR - 4.6, 4, 2, 0, 116, mat('#d9c9c0'), 0);
  desk(m, '#2c7d78', '#1f5f63', CREAM, TOMATO);
  return m;
}

// The back of a pickup: 58 wide, on y = 0. The number is written on its tailgate later.
export function truck(color: string, hot = false): Model {
  reseed(9);
  const m = new Model(true);
  const c = new THREE.Color(color);
  const body = mat(color, { rough: 0.45 });
  const low = mat(`#${c.clone().multiplyScalar(0.6).getHexString()}`);
  const tyre = mat('#2b2036', { rough: 0.95 });
  const chrome = mat('#e2d8e6', { metal: 0.6, rough: 0.3 });
  const w = 56;
  for (const s of [-1, 1]) m.box(s * 20 - 5.5, -12, 11, 13, -36, 37, tyre, 3);
  // The bed is open: something can fall in.
  m.box(-w / 2, -18, w, 7, -92, 94, low, 2);
  for (const s of [-1, 1]) m.box(s * (w / 2 - 2.5) - 2.5, -41, 5, 26, -92, 92, body, 1.6);
  m.box(-w / 2, -40, w, 27, -3, 6, body, 2.4);
  m.box(-w / 2 + 6, -36, w - 12, 18, 2, 2.2, mat(`#${c.clone().lerp(new THREE.Color('#ffffff'), 0.16).getHexString()}`, { rough: 0.45 }), 1.5);
  m.box(-w / 2 + 3, -63, w - 6, 40, -120, 32, body, 5);
  m.box(-w / 2 + 8, -58, w - 16, 15, -89, 3, mat('#33244a', { rough: 0.2, env: 2.4 }), 2);
  m.box(-w / 2 - 1, -14, w + 2, 6, -4, 10, chrome, 2);
  for (const s of [-1, 1]) m.box(s * (w / 2 - 3.2) - 2.6, -34, 5.2, 13, 1, 4, mat('#c22a1e', { rough: 0.3, glow: 0.3 }), 1.4);
  if (hot) for (const s of [-1, 1]) { m.rod(s * 21, -3.5, 4, 3.6, 26, chrome, 'z'); m.box(s * 24 - 3, -70, 6, 44, -84, 8, chrome, 2.6); }
  return m;
}

export function bulb(lit: boolean): Model {
  const m = new Model(true);
  m.rod(0, -9.5, 0, 4, 7, mat('#3b2946', { rough: 0.6 }), 'y', 3.4, 16);
  m.ball(0, 0, 0, 7.6, mat(lit ? '#fff0c4' : '#e6b061', { rough: 0.2, glow: lit ? 1.2 : 0.16, env: 2 }), 1.12);
  return m;
}
