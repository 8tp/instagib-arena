// Things from the concession stand and the projector room.
import * as THREE from 'three';
import { bolt } from './late-show';
import { reseed, rnd } from './oven';
import { mat, Model, off, paint, shape } from './parts';

const CREAM = '#fbf0dc', INK = '#241630', TOMATO = '#ff4d2e', YELLOW = '#ffc71f';
const font = (px: number, big = false) => `${big ? 400 : 800} ${px}px ${big ? "'Arena Big'" : "'Sofia Sans Condensed'"}`;

// One piece of popcorn: a few soft lumps.
export function kernel(m: Model, x: number, y: number, z: number, r: number) {
  const light = mat(off('#ffedb8', 0.08), { rough: 0.85 });
  for (let i = 0; i < 5; i++) m.ball(x + (rnd() - 0.5) * r * 1.5, y + (rnd() - 0.5) * r * 1.4, z + (rnd() - 0.5) * r * 1.4, r * (0.5 + rnd() * 0.3), light);
  m.ball(x + (rnd() - 0.5) * r, y + r * 0.45, z + r * 0.4, r * 0.4, mat('#e8a93a', { rough: 0.8 }));
}

export function popcorn(): Model {
  reseed(5);
  const m = new Model(true);
  // A box that gets wider upwards, in stripes.
  const n = 5;
  for (let i = 0; i < n; i++) {
    const at = (k: number, top: boolean) => (k / n - 0.5) * (top ? 78 : 58);
    m.cut([[at(i, true), -8], [at(i + 1, true), -8], [at(i + 1, false), 58], [at(i, false), 58]], -24, 48, mat(i % 2 ? CREAM : '#e5402c', { rough: 0.6 }), 1.2);
  }
  m.cut([[-24, 10], [24, 10], [22, 34], [-22, 34]], 22, 5, mat(YELLOW, { rough: 0.5 }), 1.5);
  m.sheet(-24, 10, 48, 24, 27.6, paint(48, 24, (g) => { g.fillStyle = INK; g.font = font(20); g.textAlign = 'center'; g.textBaseline = 'middle'; g.letterSpacing = '0.6px'; g.fillText('POP!', 24.4, 13); }, 8));
  for (let i = 0; i < 46; i++) { const a = rnd() * 6.3, q = Math.sqrt(rnd()); kernel(m, Math.cos(a) * q * 36, -13 - (1 - q) * 24 - rnd() * 7, Math.sin(a) * q * 18 + 4, 7 + rnd() * 3); }
  return m;
}
export function crumb(k: number): Model {
  reseed(31 + k * 17);
  const m = new Model(true);
  kernel(m, 0, 0, 0, 10);
  return m;
}

export function soda(): Model {
  const m = new Model(true);
  const cup = (y0: number, y1: number, r0: number, r1: number, c: string) => m.rod(0, (y0 + y1) / 2, 0, r1, y1 - y0, mat(c, { rough: 0.45 }), 'y', r0, 48);
  cup(-26, 56, 36, 27, '#2f9b93');
  cup(-4, 26, 34.3, 31.3, CREAM);
  m.rod(0, -30, 0, 39, 8, mat(CREAM, { rough: 0.35 }), 'y', 38, 48);
  m.rod(0, -36, 0, 34, 6, mat('#efe2c8', { rough: 0.35 }), 'y', 30, 48);
  const straw = m.rod(9, -54, 4, 4, 52, mat(TOMATO, { rough: 0.4 }), 'y', 4, 20);
  straw.rotation.z = -0.22;
  const bend = m.rod(24, -82, 4, 4, 24, mat(TOMATO, { rough: 0.4 }), 'x', 4, 20);
  bend.rotation.z = Math.PI / 2 + 0.25;
  // The bolt on the cup, bent around it.
  m.cut([[4, -3], [-13, 13], [-2, 13], [-5, 26], [13, 8], [2, 8]], 28, 6, mat(TOMATO), 0.8);
  return m;
}

export function ticket(): Model {
  const m = new Model(true);
  const one = (tilt: number, z: number, c: string, dy: number) => {
    const s = new THREE.Shape();
    const [w, h, r] = [58, 31, 9];
    s.moveTo(-w, h); s.lineTo(w, h); s.lineTo(w, r); s.absarc(w, 0, r, Math.PI / 2, -Math.PI / 2, false); s.lineTo(w, -h); s.lineTo(-w, -h); s.lineTo(-w, -r); s.absarc(-w, 0, r, -Math.PI / 2, Math.PI / 2, false); s.closePath();
    const e = m.cut(s, z, 6, mat(c, { rough: 0.6 }), 1);
    e.rotation.z = tilt; e.position.y = -dy;
    return e;
  };
  one(0.2, -10, '#e5402c', -9);
  one(-0.12, 0, YELLOW, 5);
  const t = m.sheet(-58, -26, 116, 62, 6.4, paint(116, 62, (g) => {
    g.strokeStyle = '#a65a00'; g.lineWidth = 2; g.strokeRect(17, 7, 82, 48);
    g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font(28, true); g.fillText('ADMIT', 58, 24); g.font = font(17); g.letterSpacing = '1px'; g.fillText('ONE ROBOT', 58.5, 45);
  }, 7));
  t.rotation.z = -0.12;
  return m;
}

export function glasses(): Model {
  const m = new Model(true);
  const s = shape([[-60, -22], [60, -22], [58, 14], [44, 24], [16, 24], [7, 6], [-7, 6], [-16, 24], [-44, 24], [-58, 14]], true);
  for (const k of [-1, 1]) { const h = new THREE.Path(); const c = k * 31; h.moveTo(c - 20, 13); h.lineTo(c + 20, 13); h.lineTo(c + 18, -13); h.lineTo(c - 18, -13); h.closePath(); s.holes.push(h); }
  m.cut(s, 0, 7, mat(CREAM, { rough: 0.6 }), 1.2);
  m.box(-52, -14, 42, 30, 1, 3, mat('#ff4a3a', { rough: 0.15, env: 2, glow: 0.35 }), 1);
  m.box(10, -14, 42, 30, 1, 3, mat('#3aa7e8', { rough: 0.15, env: 2, glow: 0.35 }), 1);
  for (const k of [-1, 1]) { const a = m.box(k * 58 - 3, -20, 6, 18, -70, 74, mat('#eadcc2', { rough: 0.6 }), 1); a.rotation.y = k * 0.14; }
  return m;
}

export const CLAP = { w: 116, y: -30 } as const;
const stripes = (w: number, h: number) => paint(w, h, (g) => { g.fillStyle = CREAM; g.fillRect(0, 0, w, h); g.fillStyle = INK; for (let i = -1; i < 7; i++) { g.beginPath(); g.moveTo(i * 24, h); g.lineTo(i * 24 + 12, h); g.lineTo(i * 24 + 12 + h * 0.7, 0); g.lineTo(i * 24 + h * 0.7, 0); g.fill(); } }, 6);
export function clapper(what: 'board' | 'stick'): Model {
  const m = new Model(true);
  if (what === 'board') {
    m.box(-58, -14, 116, 66, -6, 12, mat('#3a2650', { rough: 0.55 }), 4);
    m.box(-58, -31, 116, 16, -6, 12, mat(INK), 2);
    m.sheet(-57, -30, 114, 14, 6.4, stripes(114, 14));
    m.sheet(-58, -14, 116, 66, 6.4, paint(116, 66, (g) => {
      g.strokeStyle = 'rgba(251,240,220,.5)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(9, 47); g.lineTo(107, 47); g.moveTo(42, 47); g.lineTo(42, 61); g.moveTo(75, 47); g.lineTo(75, 61); g.stroke();
      g.fillStyle = YELLOW; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font(39, true); g.fillText('WILD', 58, 26);
      g.fillStyle = CREAM; g.font = font(11); g.fillText('SCENE 8', 25, 54.5); g.fillText('TAKE 1', 58.5, 54.5); g.fillText('NIGHT', 91, 54.5);
    }, 8));
    bolt(m, -50, -23, 6, 4.5);
  } else {
    m.box(-8, -8, 116, 15, -6, 12, mat(INK), 2);
    m.sheet(-7, -7.5, 114, 14, 6.4, stripes(114, 14));
    bolt(m, 0, 0, 6, 4.5);
  }
  return m;
}

// The film reel: free spins.
export function filmReel(): Model {
  const m = new Model(true);
  const metal = mat('#c9bbd6', { metal: 0.55, rough: 0.36 });
  const disc = (z: number) => {
    const s = new THREE.Shape(); s.absarc(0, 0, 52, 0, Math.PI * 2, false);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + Math.PI / 2; const h = new THREE.Path(); h.absarc(Math.cos(a) * 30, Math.sin(a) * 30, 12.5, 0, Math.PI * 2, true); s.holes.push(h); }
    m.cut(s, z, 5, metal, 1.4);
  };
  disc(-16); disc(8);
  m.rod(0, 0, -2, 44, 20, mat('#2c1a3a', { rough: 0.4 }), 'z');
  for (let i = 0; i < 4; i++) m.ring(0, 0, -2, 44.5 - i * 0.3, 1, mat('#4a3160'));
  bolt(m, 0, 0, 13, 9, '#ffc71f');
  return m;
}

// One letter or number with a body, as tall as a hand.
export const glyph = (c: string, size: number, front: string, side: string, deep: number) => (): Model => {
  const m = new Model(true);
  m.letters(c, 0, 0, size, -deep, deep, front, side, { track: 0 });
  return m;
};
