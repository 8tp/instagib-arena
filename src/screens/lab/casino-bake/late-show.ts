import * as THREE from 'three';
import { BOARD, bulbs, GLASS, ROAD, SIGN } from '../../casino/late-show/layout';
import { desk } from './drop';
import { mat, Model, off, paint } from './parts';
import { reseed, rnd } from './oven';

const BRICK = '#8e3b30', TILE = '#f3ead8', RUST = '#a2452f', CREAM = '#fbf0dc', INK = '#241630', PLUM = '#4a3263', TOMATO = '#ff4d2e';

// The big screen of the Drive-in as a machine: sign, letter board, tiled frame, posts, a
// strip of asphalt for the cars, and the desk with the controls.
export function lateShow(): Model {
  reseed(11);
  const m = new Model();
  const { x, y, w, h } = GLASS;
  // Back wall, so that light doesn't fall through; the glass itself is a hole.
  m.box(x - 40, y - 34, w + 80, h + 96, -70, 14, mat('#2a1838'), 0);
  // The white tiled frame, tile by tile.
  const T = 30;
  const tile = (tx: number, ty: number, tw: number, th: number) => m.box(tx + 0.8, ty + 0.8, tw - 1.6, th - 1.6, -34, 46 + rnd() * 1.6, mat(off(TILE, 0.05), { rough: 0.5 }), 2.2);
  const across = Math.round((w + T * 2) / 50);
  const step = (w + T * 2) / across;
  for (let i = 0; i < across; i++) { tile(x - T + i * step, y - T, step, T); tile(x - T + i * step, y + h, step, T); }
  const down = 8;
  for (let i = 0; i < down; i++) { tile(x - T, y + (i * h) / down, T, h / down); tile(x + w, y + (i * h) / down, T, h / down); }
  // Inside of the frame: dark, so the film shines.
  const lip = mat('#1b1026', { rough: 0.9 });
  m.box(x - 5, y - 5, w + 10, 6, -50, 58, lip, 1); m.box(x - 5, y + h - 1, w + 10, 6, -50, 58, lip, 1);
  m.box(x - 5, y, 6, h, -50, 58, lip, 1); m.box(x + w - 1, y, 6, h, -50, 58, lip, 1);
  // Roof bar and posts.
  m.box(x - T - 14, y - T - 15, w + T * 2 + 28, 16, -60, 88, mat(RUST), 3);
  for (const px of [x - T - 26, x + w + T - 4]) {
    m.box(px, y - 4, 30, 520, -78, 60, mat(BRICK), 3);
    for (let i = 0; i < 5; i++) m.box(px - 3, y + 36 + i * 88, 36, 9, -80, 66, mat(off('#7a3029')), 2);
  }
  // Hedge behind the cars, a kerb, the asphalt.
  for (let i = 0; i < 26; i++) m.box(206 + i * 39.6, 603 + rnd() * 7, 41, 40, -64, 34 + rnd() * 9, mat(off('#4d7a4f', 0.16), { rough: 0.95 }), 5);
  m.box(196, ROAD - 6, 1048, 34, -70, 200, mat('#5c4a72', { rough: 0.95 }), 3);
  for (let i = 0; i < 6; i++) m.box(248 + i * 188.6, ROAD - 6.6, 5, 2, -20, 134, mat('#e9dcc9'), 0);
  desk(m, '#5a3a72', '#432a58', CREAM, TOMATO);
  return m;
}

// The sign with the letter board under it: goes up and away when a show begins.
export function lateSign(): Model {
  reseed(12);
  const m = new Model();
  for (const px of [430, 1000]) m.box(px, 100, 10, 62, -34, 10, mat('#3a2038'), 1);
  // The letter board.
  const b = BOARD;
  m.box(b.x - 9, b.y - 8, b.w + 18, b.h + 16, -40, 66, mat(RUST), 4);
  m.box(b.x, b.y, b.w, b.h, 20, 10, mat('#f6efdf', { rough: 0.45, glow: 0.16 }), 2);
  for (const ry of [b.y + 5, b.y + b.h - 7]) m.box(b.x + 4, ry, b.w - 8, 2, 29, 3, mat('#cfc3ae'), 0.5);
  // The sign: a board that leans out, in tomato, with a bulb rail.
  m.cut([[318, 8], [1122, 8], [1178, 116], [262, 116]], -30, 34, mat('#6d2a4b'), 4);
  m.cut([[345, 29], [1095, 29], [1137, 101], [303, 101]], 0, 12, mat(PLUM), 3);
  m.letters('THE LATE SHOW', 720, SIGN.y - 1, SIGN.size, 10, 20, '#ffe9bd', '#c23a22');
  for (const [bx, by] of bulbs) {
    m.rod(bx, by, 6, 8.4, 7, mat('#3a2038'), 'z', 7, 20);
    m.ball(bx, by, 12, 6.4, mat('#e8c084', { rough: 0.25, glow: 0.1 }));
  }
  // Two bolts at the ends, turned in by somebody.
  for (const s of [-1, 1]) {
    const x = 720 + s * 340;
    m.rod(x, 66, 14, 21, 8, mat('#ffc71f', { rough: 0.4 }), 'z', 20);
    m.rod(x, 66, 18, 16.5, 4, mat('#d98a10', { rough: 0.5 }), 'z');
    m.cut(([[0.12, -0.66], [-0.42, 0.12], [-0.06, 0.12], [-0.14, 0.66], [0.42, -0.14], [0.05, -0.14]] as const).map(([a, b]) => [x + a * 21, 66 + b * 21] as const), 18, 6, mat('#fff3d6'), 0.6);
  }
  return m;
}

export function bolt(m: Model, x: number, y: number, z: number, r: number, color = '#cbbfd3') {
  const metal = mat(color, { metal: 0.7, rough: 0.38 });
  const c = m.rod(x, y, z + r * 0.2, r, r * 0.55, metal, 'z', r * 0.94, 6);
  c.rotation.y = rnd() * 2;
  m.rod(x, y, z, r * 1.22, r * 0.2, mat('#6b5a78', { metal: 0.5, rough: 0.5 }), 'z');
  return c;
}

// A car seen from behind, 128 wide, its wheels on y = 0.
export function car(color: string, kind: 'sedan' | 'pickup' | 'wagon', plate: string): Model {
  reseed(plate.length * 91 + 5);
  const m = new Model(true);
  const body = mat(color, { rough: 0.5 });
  const low = mat(`#${new THREE.Color(color).multiplyScalar(0.62).getHexString()}`, { rough: 0.6 });
  const tyre = mat('#2b2036', { rough: 0.95 });
  const chrome = mat('#d9cfdf', { metal: 0.55, rough: 0.35 });
  for (const s of [-1, 1]) { m.box(s * 44 - 11, -20, 22, 21, -60, 62, tyre, 5); m.box(s * 44 - 11, -19, 22, 20, -190, 60, tyre, 5); }
  m.box(-61, -48, 122, 36, -200, 206, body, 6);
  m.box(-63, -23, 126, 10, -204, 214, chrome, 4);
  m.box(-56, -44, 112, 20, 2, 6, low, 3);
  if (kind === 'pickup') {
    m.box(-58, -53, 9, 14, -110, 112, body, 2); m.box(49, -53, 9, 14, -110, 112, body, 2);
    m.box(-52, -84, 104, 40, -170, 56, body, 7);
    m.box(-43, -79, 86, 25, -116, 4, mat('#3a2a4c', { rough: 0.2, env: 2.5 }), 3);
  } else {
    const back = kind === 'wagon' ? -6 : -62;
    m.box(-52, -84, 104, 40, back - 100, 100, body, 8);
    m.box(-44, -78, 88, 25, back - 2, 4, mat('#3a2a4c', { rough: 0.2, env: 2.5 }), 3);
  }
  for (const s of [-1, 1]) {
    m.box(s * 46 - 9, -42, 18, 12, 6, 5, mat('#a3231c', { rough: 0.3, glow: 0.25 }), 3);
    m.box(s * 46 - 4, -42, 8, 12, 7, 5, mat('#ffcf9a', { rough: 0.3, glow: 0.2 }), 2);
  }
  m.box(-20, -41, 40, 15, 7, 3, mat('#fbf0dc'), 2);
  m.sheet(-20, -41, 40, 15, 10.3, paint(40, 15, (g) => {
    g.fillStyle = INK; g.font = "800 13px 'Sofia Sans Condensed'"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.letterSpacing = '1px'; g.fillText(plate, 20.5, 8.2);
  }, 6));
  return m;
}
