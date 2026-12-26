import * as THREE from 'three';
import { ARCH, CARD, cardX, HANDS, KEY } from '../../casino/jukebox/layout';
import { desk } from './drop';
import { bolt } from './late-show';
import { reseed } from './oven';
import { mat, Model, off } from './parts';

const CREAM = '#fbf0dc', TOMATO = '#ff4d2e';
const chrome = () => mat('#e6dcea', { metal: 0.75, rough: 0.22, env: 1.7 });

const arch = (inset: number, foot: number = ARCH.foot): [number, number][] => {
  const [rx, ry] = [ARCH.rx - inset, ARCH.ry - inset];
  const p: [number, number][] = [[ARCH.x - rx, foot]];
  for (let i = 0; i <= 60; i++) { const a = Math.PI - (i / 60) * Math.PI; p.push([ARCH.x + Math.cos(a) * rx, ARCH.y - Math.sin(a) * ry]); }
  p.push([ARCH.x + rx, foot]);
  return p;
};
const band = (m: Model, a: number, b: number, z: number, d: number, mt: THREE.Material, bevel = 2) => {
  const s = new THREE.Shape(arch(a).map(([x, y]) => new THREE.Vector2(x - 720, 405 - y)));
  s.holes.push(new THREE.Path(arch(b, ARCH.foot + 40).map(([x, y]) => new THREE.Vector2(x - 720, 405 - y))));
  // An open arch: outer edge there, inner edge back.
  const open = new THREE.Shape([...arch(a), ...arch(b).reverse()].map(([x, y]) => new THREE.Vector2(x - 720, 405 - y)));
  return m.cut(open, z, d, mt, bevel);
};

export function jukebox(): Model {
  reseed(61);
  const m = new Model();
  // The body: walnut, with a chrome lip.
  m.cut(arch(2), -120, 60, mat('#7c3a30', { rough: 0.5 }), 5);
  band(m, 0, 13, -64, 92, chrome(), 4);
  band(m, 36, 42, -64, 78, chrome(), 2.5);
  band(m, 66, 76, -64, 84, chrome(), 4);
  // Behind the tubes it is dark; the glass and its light come later, moving.
  band(m, 12, 37, -64, 26, mat('#4a1c3a', { rough: 0.6 }), 1);
  band(m, 41, 67, -64, 26, mat('#3a1a48', { rough: 0.6 }), 1);
  // Inside: a mulberry panel with rays of thin brass.
  m.cut(arch(75), -60, 14, mat('#8f2f4d', { rough: 0.6 }), 1);
  for (let i = 0; i < 15; i++) { const a = Math.PI * (0.06 + (i / 14) * 0.88); const len = 250; const r = m.box(720 - 1.6, 400 - len, 3.2, len, -46, 5, mat('#d98f3c', { metal: 0.5, rough: 0.4 }), 1); r.position.set(Math.cos(a) * 250, 405 - 400 + Math.sin(a) * 160, -43); r.rotation.z = a - Math.PI / 2; }
  // The board with the title strips.
  const h = HANDS;
  m.box(h.x - 13, h.y - 11, h.w + 26, h.h + 22, -50, 38, chrome(), 11);
  m.box(h.x - 6, h.y - 5, h.w + 12, h.h + 10, -8, 5, mat('#33183c'), 5);
  m.letters('JUKEBOX POKER', 720, 118, 44, -44, 26, '#ffe9bd', '#a52f22', { track: 0.08, glow: 0.42 });
  // Where the cards stand: a deep slot lined with velvet.
  const w = CARD.w * 5 + CARD.gap * 4;
  const [cx, cy] = [720 - w / 2, CARD.y - CARD.h / 2];
  m.box(cx - 30, cy - 20, w + 60, CARD.h + 96, -52, 40, chrome(), 14);
  m.box(cx - 20, cy - 11, w + 40, CARD.h + 78, -14, 6, mat('#4a1b46', { rough: 0.9 }), 8);
  for (let i = 0; i < 5; i++) { m.box(cardX(i) - CARD.w / 2 - 3, cy - 3, CARD.w + 6, CARD.h + 6, -12, 5, mat('#2f1236', { rough: 0.95 }), 8); m.box(cardX(i) - KEY.w / 2 - 5, KEY.y - KEY.h / 2 - 5, KEY.w + 10, KEY.h + 10, -11, 7, mat('#2a1031'), 7); }
  // The loudspeaker: ribs of chrome over orange cloth.
  m.box(330, 592, 780, 92, -52, 18, mat('#e8862f', { rough: 1 }), 3);
  for (let i = 0; i < 27; i++) m.box(342 + i * 28.6, 592, 9, 92, -36, 26, i % 9 === 4 ? mat(off(TOMATO, 0.02)) : chrome(), 4);
  m.box(322, 586, 796, 12, -52, 52, chrome(), 5);
  for (const s of [-1, 1]) for (const y of [350, 600]) bolt(m, 720 + s * 424, y, -44, 8);
  desk(m, '#7c3a30', '#5f2a2c', CREAM, '#ffc71f');
  return m;
}

// One key under a card, up or held.
export function key(held: boolean): Model {
  const m = new Model(true);
  const { w, h } = KEY;
  m.box(-w / 2, -h / 2 + (held ? 4 : 0), w, h, held ? -14 : -6, held ? 12 : 20, mat(held ? '#ffab14' : '#fff4dd', { rough: 0.28, env: held ? 0.9 : 1.4, glow: held ? 0.22 : 0 }), 6);
  return m;
}
