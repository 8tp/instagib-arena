// The pictures on the film: one small poster for every symbol, and the same rushing past.
import { canvasOf, put, roundRect, type ArtName } from '../art';
import { CELL, EDGE } from './layout';

export type Sym = 'sheriff' | 'viking' | 'wizard' | 'sleuth' | 'popcorn' | 'soda' | 'glasses' | 'ticket' | 'wild' | 'double';
export const SYMS: readonly Sym[] = ['sheriff', 'viking', 'wizard', 'sleuth', 'popcorn', 'soda', 'glasses', 'ticket', 'wild', 'double'];
type G = CanvasRenderingContext2D;

export const PIC = { x: EDGE, y: 3.5, w: CELL.w - EDGE * 2, h: CELL.h - 7 } as const;
const poly = (g: G, c: string, p: readonly number[]) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.fill(); };
const disc = (g: G, c: string, x: number, y: number, r: number) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const rays = (g: G, x: number, y: number, n: number, c: string, r = 200, turn = 0) => { g.fillStyle = c; for (let i = 0; i < n; i++) { const a = turn + (i / n) * Math.PI * 2; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a, a + Math.PI / n); g.fill(); } };

// Painted in a 148 x 115 frame.
const BACK: Record<Sym, (g: G, w: number, h: number) => void> = {
  sheriff: (g, w, h) => {
    g.fillStyle = '#ffb35c'; g.fillRect(0, 0, w, h);
    disc(g, '#ffdf9a', w * 0.52, h * 0.5, 47);
    poly(g, '#d9683f', [0, h, 0, 66, 18, 66, 22, 50, 44, 50, 50, 70, w - 48, 74, w - 42, 58, w - 16, 58, w - 12, 72, w, 72, w, h]);
    poly(g, '#a8402f', [0, h, 0, 92, w, 86, w, h]);
  },
  viking: (g, w, h) => {
    g.fillStyle = '#3f86b5'; g.fillRect(0, 0, w, h);
    poly(g, '#cfe8ee', [-6, h, 30, 26, 62, h]); poly(g, '#9cc7da', [30, 26, 62, h, 34, h]);
    poly(g, '#cfe8ee', [84, h, 122, 16, 166, h]); poly(g, '#9cc7da', [122, 16, 166, h, 124, h]);
    poly(g, '#2b5f8e', [0, h, 0, 98, 40, 88, 90, 97, w, 86, w, h]);
  },
  wizard: (g, w, h) => {
    g.fillStyle = '#f08fb0'; g.fillRect(0, 0, w, h);
    rays(g, w / 2, h * 0.62, 11, '#f8b1b9', 200, 0.1);
    disc(g, '#ffd9c4', w / 2, h * 0.6, 44);
    for (const [x, y, r] of [[18, 22, 6], [130, 30, 7], [28, 70, 4], [126, 78, 4]]) poly(g, '#fff3d6', [x, y - r, x + r * 0.28, y - r * 0.28, x + r, y, x + r * 0.28, y + r * 0.28, x, y + r, x - r * 0.28, y + r * 0.28, x - r, y, x - r * 0.28, y - r * 0.28]);
  },
  sleuth: (g, w, h) => {
    g.fillStyle = '#1f5e63'; g.fillRect(0, 0, w, h);
    for (const [x, y, bw] of [[4, 40, 26], [34, 58, 20], [108, 34, 22], [132, 54, 20]]) { g.fillStyle = '#17474f'; g.fillRect(x, y, bw, h); g.fillStyle = '#ffd77a'; g.fillRect(x + 5, y + 8, 5, 7); g.fillRect(x + bw - 10, y + 22, 5, 7); }
    poly(g, '#e9d48a', [w / 2 - 12, 0, w / 2 + 12, 0, w - 14, h, 14, h]);
  },
  popcorn: (g, w, h) => { g.fillStyle = '#58b6a6'; g.fillRect(0, 0, w, h); disc(g, '#7accb9', w / 2, h / 2, 50); poly(g, '#3f9488', [0, h, 0, 94, w, 94, w, h]); },
  soda: (g, w, h) => { g.fillStyle = '#f7a38b'; g.fillRect(0, 0, w, h); disc(g, '#ffc2a8', w / 2, h / 2, 50); poly(g, '#dd7a68', [0, h, 0, 96, w, 96, w, h]); },
  glasses: (g, w, h) => { g.fillStyle = '#7d5bb5'; g.fillRect(0, 0, w, h); g.fillStyle = '#9474c8'; for (let i = -2; i < 9; i += 2) poly(g, '#8c6bc2', [i * 20, h, i * 20 + 20, h, i * 20 + 62, 0, i * 20 + 42, 0]); },
  ticket: (g, w, h) => { g.fillStyle = '#4c78c6'; g.fillRect(0, 0, w, h); disc(g, '#6b94d8', w / 2, h / 2, 50); },
  wild: (g, w, h) => { g.fillStyle = '#ff5a34'; g.fillRect(0, 0, w, h); rays(g, w / 2, h / 2, 12, '#ff8a3c'); },
  double: (g, w, h) => { g.fillStyle = '#2a1b4e'; g.fillRect(0, 0, w, h); poly(g, '#ffe3a0', [w / 2, h / 2, w, 4, w, h - 4]); poly(g, '#ffe3a0', [w / 2, h / 2, 0, 4, 0, h - 4]); },
};
const FRONT: Record<Sym, readonly [ArtName, number, number, number][]> = {
  sheriff: [['hero-sheriff', 0, -24, 0.84]], viking: [['hero-viking', 0, -17, 0.76]], wizard: [['hero-wizard', 0, -24, 0.84]], sleuth: [['hero-sleuth', 0, -26, 0.86]],
  popcorn: [['popcorn', 0, -2, 0.92]], soda: [['soda', -4, 8, 0.7]], glasses: [['glasses', 0, 0, 0.92]], ticket: [['ticket', 0, -1, 0.94]],
  wild: [['clapboard', 0, 2, 1]], double: [['film-reel', 0, 0, 0.94]],
};

// What stands in the frame, alone; `s` = how much larger than the frame.
export function figure(g: G, s: Sym, x: number, y: number, k = 1, dy = 0): void {
  for (const [name, dx, y0, f] of FRONT[s]) put(g, name, x + dx * k, y + (y0 + dy) * k, { s: f * k });
}
export function poster(g: G, s: Sym, x: number, y: number, w: number, h: number): void {
  g.save();
  g.translate(x, y);
  g.scale(w / PIC.w, h / PIC.h);
  BACK[s](g, PIC.w, PIC.h);
  g.restore();
}

export type Film = { cell: Record<Sym, HTMLCanvasElement>; rush: Record<Sym, HTMLCanvasElement>; picture: Record<Sym, HTMLCanvasElement> };
export const SMEAR = 64; // how far a rushing picture is drawn out

// The two films of a Double Feature are printed differently: old and brown, or a wet night.
export type Print = 'color' | 'western' | 'monster';
const PRINTS: Record<Exclude<Print, 'color'>, (g: G, w: number, h: number) => void> = {
  western: (g, w, h) => {
    g.globalCompositeOperation = 'color'; g.globalAlpha = 0.86; g.fillStyle = '#b98546'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'soft-light'; g.globalAlpha = 0.5; g.fillStyle = '#ffe2a0'; g.fillRect(0, 0, w, h);
  },
  monster: (g, w, h) => {
    g.globalCompositeOperation = 'color'; g.globalAlpha = 0.66; g.fillStyle = '#3f7f86'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.62; g.fillStyle = '#8aa0dc'; g.fillRect(0, 0, w, h);
  },
};
export function makeFilm(k: number, print: Print = 'color'): Film {
  const film: Film = { cell: {} as Film['cell'], rush: {} as Film['rush'], picture: {} as Film['picture'] };
  const { w, h } = CELL;
  for (const s of SYMS) {
    film.picture[s] = canvasOf(PIC.w, PIC.h, k * 1.25, (g) => { poster(g, s, 0, 0, PIC.w, PIC.h); figure(g, s, PIC.w / 2, PIC.h / 2); });
    film.cell[s] = canvasOf(w, h, k, (g) => {
      g.fillStyle = '#20122d'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#33213f'; g.fillRect(0, 0, 1.5, h); g.fillRect(w - 1.5, 0, 1.5, h);
      for (let i = 0; i < 4; i++) for (const x of [4.2, w - 13.2]) { g.fillStyle = '#ffe6b5'; roundRect(g, x, (i + 0.5) * (h / 4) - 6.5, 9, 13, 2.6); g.fill(); g.fillStyle = 'rgba(160,90,60,.35)'; g.fillRect(x + 1, (i + 0.5) * (h / 4) - 6.5, 7, 2); }
      g.save(); roundRect(g, PIC.x, PIC.y, PIC.w, PIC.h, 7); g.clip();
      g.drawImage(film.picture[s], PIC.x, PIC.y, PIC.w, PIC.h);
      // Glossy at the top, as film is.
      const v = g.createLinearGradient(0, PIC.y, 0, PIC.y + PIC.h); v.addColorStop(0, 'rgba(255,245,220,.2)'); v.addColorStop(0.2, 'rgba(255,245,220,0)'); v.addColorStop(0.8, 'rgba(60,20,70,0)'); v.addColorStop(1, 'rgba(60,20,70,.28)');
      g.fillStyle = v; g.fillRect(PIC.x, PIC.y, PIC.w, PIC.h);
      g.restore();
      if (print !== 'color') { g.save(); PRINTS[print](g, w, h); g.restore(); }
    });
  }
  // Rushing past: the mean of the picture moved a little many times.
  for (const s of SYMS) film.rush[s] = canvasOf(w, h + SMEAR, k, (g) => {
    const n = 16;
    for (let i = 0; i < n; i++) { g.globalAlpha = 1 / (i + 1); g.globalCompositeOperation = 'source-over'; g.drawImage(film.cell[s], 0, (i * SMEAR) / (n - 1), w, h); }
  });
  return film;
}
