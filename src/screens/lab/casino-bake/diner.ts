import * as THREE from 'three';
import { COUNTER } from '../../casino/diner/layout';
import { desk } from './drop';
import { reseed, rnd } from './oven';
import { mat, Model, off, paint } from './parts';

const CREAM = '#fbf0dc', TOMATO = '#f0452c', TEAL = '#2f9b93', INK = '#241630';
const chrome = () => mat('#e4dbe8', { metal: 0.75, rough: 0.24, env: 1.6 });

export function dinerBack(): Model {
  reseed(41);
  const m = new Model();
  // The wall: salmon tiles, a shelf, the hatch to the kitchen.
  m.box(204, 60, 1032, 640, -330, 20, mat('#c9695c'));
  for (let r = 0; r < 9; r++) for (let c = 0; c < 26; c++) m.box(212 + c * 39.4, 96 + r * 34, 37.6, 32, -312, 8, mat(off(r > 5 ? '#f3e3cb' : '#ef9a83', 0.06), { rough: 0.35 }), 1.6);
  // The hatch, warm light behind it.
  m.box(560, 152, 320, 176, -306, 12, mat('#7a3742'), 4);
  m.box(574, 166, 292, 148, -296, 3, mat('#ffd08a', { glow: 0.55 }), 2);
  m.box(548, 322, 344, 14, -306, 60, mat('#c98a52'), 3);
  for (let i = 0; i < 3; i++) { m.rod(640 + i * 80, 160, -268, 1.4, 30, mat(INK)); m.rod(640 + i * 80, 184, -268, 26, 22, mat(TOMATO, { rough: 0.4 }), 'y', 8, 28); }
  // Shelves with cups, plates and shakes.
  const shelf = (x: number, w: number, y: number) => { m.box(x, y, w, 9, -304, 74, mat('#b0713f'), 2); for (const s of [0.12, 0.88]) m.box(x + w * s - 3, y + 8, 6, 18, -304, 50, mat('#6b3b34'), 1); };
  for (const [x, w] of [[236, 260], [944, 260]] as const) for (const y of [218, 316]) shelf(x, w, y);
  const cup = (x: number, y: number, c: string) => { m.rod(x, y - 13, -262, 13, 26, mat(c, { rough: 0.35 }), 'y', 15, 28); m.ring(x + 17, y - 13, -262, 7, 2.4, mat(c, { rough: 0.35 })); };
  const plates = (x: number, y: number, n: number) => { for (let i = 0; i < n; i++) m.rod(x, y - 3 - i * 5, -262, 27, 3, mat(i % 3 ? '#fbf0dc' : '#8fd0c2', { rough: 0.3 }), 'y', 30, 36); };
  const can = (x: number, y: number, c: string, h = 44) => { m.rod(x, y - h / 2, -264, 15, h, mat(c, { rough: 0.45 }), 'y', 15, 28); m.rod(x, y - h * 0.5, -264, 15.4, h * 0.42, mat(CREAM, { rough: 0.5 }), 'y', 15.4, 28); m.rod(x, y - h, -264, 15.6, 3, chrome(), 'y', 15.6, 28); };
  for (let i = 0; i < 4; i++) cup(262 + i * 46, 218, [CREAM, TEAL, CREAM, '#ffc71f'][i]);
  plates(464, 218, 5);
  can(258, 316, TOMATO); can(294, 316, TEAL); can(330, 316, '#ffc71f', 36); plates(392, 316, 7); can(462, 316, TOMATO, 52);
  plates(982, 218, 6); for (let i = 0; i < 3; i++) cup(1046 + i * 48, 218, ['#ffc71f', CREAM, TOMATO][i]);
  // The coffee machine.
  m.box(966, 236, 130, 80, -300, 66, mat('#e4dbe8', { metal: 0.6, rough: 0.3 }), 8);
  m.box(978, 246, 106, 22, -236, 5, mat(TOMATO, { rough: 0.4 }), 4);
  for (const x of [1000, 1060]) { m.rod(x, 282, -226, 5, 16, chrome()); m.rod(x, 306, -226, 13, 18, mat('#6b3324', { rough: 0.1, env: 2 }), 'y', 10, 24); }
  can(1132, 316, TEAL, 48); can(1170, 316, '#ffc71f', 36);
  // Posts and the awning.
  for (const s of [-1, 1]) m.box(720 + s * 516 - 13, 90, 26, 610, -90, 90, mat(TEAL), 4);
  const n = 21;
  const w = 1088 / n;
  for (let i = 0; i < n; i++) {
    const x = 720 - 544 + i * w;
    const c = i % 2 ? CREAM : TOMATO;
    const a = m.box(x + 0.3, 72, w - 0.6, 74, -10, 9, mat(c, { rough: 0.85 }), 1);
    a.rotation.x = -0.72;
    a.position.z = 26;
    m.cut(Array.from({ length: 21 }, (_, k) => { const q = (k / 20) * Math.PI; return [x + w / 2 - Math.cos(q) * (w / 2 - 0.4), 128 + Math.sin(q) * 17] as const; }).concat([[x + w - 0.4, 122], [x + 0.4, 122]]), 50, 4, mat(c, { rough: 0.85 }), 0.8);
  }
  // The board on top.
  m.box(352, 10, 736, 76, -40, 46, mat('#1f5f63'), 14);
  m.box(362, 18, 716, 60, 2, 8, mat(TEAL), 10);
  m.letters('BLACKJACK', 720, 50, 62, 8, 18, '#ffe9bd', '#b5341f');
  // With the house's two rules on it.
  m.letters('PAYS 3 TO 2', 476, 50, 27, 8, 5, '#fff3d6', '#1f5f63');
  m.letters('STANDS ON 17', 964, 50, 27, 8, 5, '#fff3d6', '#1f5f63');
  return m;
}

// The counter: it leans towards you, so that cards lie where one can read them.
export function dinerFront(): Model {
  reseed(43);
  const m = new Model();
  const { back, front } = COUNTER;
  const long = Math.hypot(front - back, 210);
  const top = new THREE.Group();
  const plane = new Model(true);
  plane.box(-534, -long / 2, 1068, long, -16, 16, mat(TEAL, { rough: 0.32, env: 1.5 }), 3);
  plane.sheet(-530, -long / 2 + 3, 1060, long - 6, 0.6, paint(1060, long - 6, (g) => {
    // Little boomerangs, as such counters have.
    for (let i = 0; i < 150; i++) {
      g.save(); g.translate(rnd() * 1060, rnd() * (long - 6)); g.rotate(rnd() * 6.3); g.scale(0.8 + rnd() * 0.4, 0.8 + rnd() * 0.4);
      g.strokeStyle = ['rgba(251,240,220,.34)', 'rgba(20,80,84,.55)', 'rgba(255,170,120,.4)'][i % 3]; g.lineWidth = 3.4; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(-9, 5); g.quadraticCurveTo(0, -9, 9, 5); g.stroke(); g.restore();
    }
  }, 2), { rough: 0.32, env: 1.5 });
  top.add(plane);
  top.position.set(0, 405 - (back + front) / 2, -52);
  top.rotation.x = -Math.asin(Math.min(1, 205 / long)) * 0.98;
  m.add(top);
  // The chrome edge with its three grooves.
  m.box(180, front - 6, 1080, 32, 40, 34, chrome(), 7);
  for (let i = 0; i < 3; i++) m.box(180, front + 1 + i * 7, 1080, 2.4, 72, 3, mat('#8f7f9c', { metal: 0.6, rough: 0.4 }), 1);
  desk(m, '#8c3140', '#6d2436', CREAM, TOMATO);
  return m;
}

// Stands on the counter: a chrome napkin box, bottles, a shake.
export function napkins(): Model {
  const m = new Model(true);
  m.box(-62, -92, 124, 92, -40, 80, chrome(), 12);
  m.box(-50, -80, 100, 66, 38, 5, mat('#c0331f', { rough: 0.35 }), 6);
  m.cut(([[0.12, -0.66], [-0.42, 0.12], [-0.06, 0.12], [-0.14, 0.66], [0.42, -0.14], [0.05, -0.14]] as const).map(([a, b]) => [a * 40 + 26, -47 + b * 40] as const), 42, 4, mat(CREAM), 0.6);
  m.box(-50, -58, 46, 22, 42, 3, mat(INK), 3);
  return m;
}
export function sauces(): Model {
  const m = new Model(true);
  const bottle = (x: number, z: number, c: string) => { m.rod(x, -34, z, 18, 68, mat(c, { rough: 0.35 }), 'y', 17, 32); m.rod(x, -74, z, 17, 14, mat(c, { rough: 0.35 }), 'y', 9, 32); m.rod(x, -92, z, 8, 26, mat(CREAM, { rough: 0.4 }), 'y', 2.6, 24); m.box(x - 14, -52, 28, 30, z + 12, 6, mat(CREAM), 3); };
  bottle(-24, 0, '#e5402c');
  bottle(24, 8, '#ffc71f');
  return m;
}
export function shake(): Model {
  const m = new Model(true);
  m.rod(0, -4, 0, 22, 8, mat('#f2d9e2', { rough: 0.1, env: 2 }), 'y', 14, 36);
  m.rod(0, -46, 0, 17, 78, mat('#f49ab0', { rough: 0.25, env: 1.6 }), 'y', 28, 36);
  m.rod(0, -86, 0, 29.5, 5, mat('#ffe3ea', { rough: 0.2 }), 'y', 29.5, 36);
  for (const [x, y, z, r] of [[0, -96, 0, 24], [-8, -106, 4, 17], [9, -110, 2, 14], [0, -120, 2, 9]] as const) m.ball(x, y, z, r, mat('#fff6ea', { rough: 0.7 }), 0.8);
  m.ball(1, -133, 4, 8, mat('#e02a2a', { rough: 0.15, env: 2 }));
  const s = m.rod(18, -122, -8, 4, 70, mat('#2f9b93'), 'y', 4, 16);
  s.rotation.z = -0.24;
  return m;
}
