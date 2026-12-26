// The one picture of the games hall: digits for the jackpots, and what is on the cabinets while
// nobody looks closely. Drawn once. The machines' real pictures are in their windows.
import * as THREE from 'three';

const W = 1280, H = 512;
const CELL = 104, TOP = 128; // the digits' row
const PIC = [256, 189] as const;
export const GLYPHS = '0123456789,+';
const GAMES = ['popcorn', 'double', 'overcharge', 'poker', 'mines'];
export type Cut = readonly [u0: number, v0: number, u1: number, v1: number];

const cut = (x: number, y: number, w: number, h: number): Cut => [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H];
export const glyph = (c: string): Cut => cut(GLYPHS.indexOf(c) * CELL, 0, CELL, TOP);
// `i`: 0 or 1, the two it changes between while somebody plays. Null: this game has none.
export const picture = (game: string, i: number): Cut | null => {
  const n = GAMES.indexOf(game);
  return n < 0 ? null : cut(n * PIC[0] + 2, TOP + i * 192 + 2, PIC[0] - 4, PIC[1] - 4);
};

type G = CanvasRenderingContext2D;
const CREAM = '#fff0d8', INK = '#2a1836';
const star = (g: G, x: number, y: number, r: number) => {
  g.beginPath();
  for (let i = 0; i < 10; i++) g.lineTo(x + Math.sin((i * Math.PI) / 5) * (i % 2 ? r * 0.46 : r), y - Math.cos((i * Math.PI) / 5) * (i % 2 ? r * 0.46 : r));
  g.fill();
};
const ball = (g: G, x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
const bolt = (g: G, x: number, y: number, r: number) => {
  g.beginPath();
  for (const [a, b] of [[0.25, -1], [-0.6, 0.15], [-0.08, 0.15], [-0.25, 1], [0.6, -0.2], [0.08, -0.2]]) g.lineTo(x + a * r, y + b * r);
  g.fill();
};
const SIGNS: Record<string, readonly [back: string, a: string, b: string]> = {
  popcorn: ['#a8322c', '#f2b01e', '#a8322c'], double: ['#1f5f6b', '#e4573d', '#1f5f6b'], overcharge: ['#2c2350', '#f2b01e', '#3f8fe0'],
};

function draw(g: G, font: string): void {
  g.clearRect(0, 0, W, H);
  Object.assign(g, { font, textAlign: 'center', fillStyle: '#ffffff', strokeStyle: INK, lineWidth: 16, lineJoin: 'round' });
  for (const [i, c] of [...GLYPHS].entries()) {
    g.strokeText(c, (i + 0.5) * CELL, 102); // (one stands over a head, before anything at all)
    g.fillText(c, (i + 0.5) * CELL, 102);
  }
  for (const [n, game] of GAMES.entries()) for (const i of [0, 1]) {
    g.save();
    g.beginPath();
    g.rect(n * PIC[0], TOP + i * 192, ...PIC);
    g.clip();
    g.translate(n * PIC[0], TOP + i * 192);
    const sign = SIGNS[game];
    g.fillStyle = sign?.[0] ?? (game === 'poker' ? '#23408c' : '#3d7a34');
    g.fillRect(0, 0, ...PIC);
    if (sign) for (const k of [0, 1, 2]) { // three reels
      g.fillStyle = CREAM;
      g.fillRect(20 + k * 74, 26, 68, 137);
      g.save();
      g.beginPath();
      g.rect(20 + k * 74, 26, 68, 137);
      g.clip();
      for (const r of [-1, 0, 1, 2]) {
        g.fillStyle = (k + r + i) % 2 ? sign[1] : sign[2];
        const [x, y] = [54 + k * 74, 94 + (r - i * 0.5) * 72];
        [star, ball, bolt][(k + r + 4) % 3](g, x, y, 25);
      }
      g.restore();
    } else if (game === 'poker') for (const k of [0, 1, 2, 3, 4]) { // five cards
      const shut = i === 1 && (k === 1 || k === 3);
      g.fillStyle = shut ? '#c8402f' : CREAM;
      g.fillRect(14 + k * 46, 46, 42, 97);
      g.fillStyle = shut ? CREAM : k % 2 ? '#c8402f' : INK;
      if (shut) g.fillRect(22 + k * 46, 54, 26, 81);
      else star(g, 35 + k * 46, 94, 15);
    } else for (let k = 0; k < 25; k++) { // five by five
      const up = [6, 12, 13, 18].includes(k) || (i === 1 && k === 7);
      g.fillStyle = up ? CREAM : '#7fc25a';
      g.fillRect(41 + (k % 5) * 35, 8 + Math.floor(k / 5) * 35, 31, 31);
      g.fillStyle = '#e8a51c';
      if (up) ball(g, 56.5 + (k % 5) * 35, 23.5 + Math.floor(k / 5) * 35, 9);
    }
    g.restore();
  }
}

export function cornerSheet(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [W, H];
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const font = "400 104px 'Arena Big', 'Arial Narrow', system-ui, sans-serif";
  const again = () => {
    draw(canvas.getContext('2d')!, font);
    map.needsUpdate = true;
  };
  again();
  if (!document.fonts.check(font, '1')) void document.fonts.load(font, '1').then(again, () => undefined);
  return map;
}
