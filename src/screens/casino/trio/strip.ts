// What is printed on the reels: one picture for every letter, the same drawn alone, and the
// same rushing past.
import { canvasOf, put, roundRect, type ArtName } from '../art';
import { CELL } from './layout';
import type { TrioId } from './rolls';

type G = CanvasRenderingContext2D;
type Look = { name: string; art: ArtName; s: number; y: number; spot: string };
export const LOOKS: Record<TrioId, Record<string, Look>> = {
  popcorn: {
    T: { name: 'Tub', art: 'popcorn', s: 0.92, y: -2, spot: '#f6a48c' }, R: { name: 'Kettle', art: 'pop-kettle', s: 0.86, y: 6, spot: '#8fd0c0' }, B: { name: 'Butter', art: 'pop-butter', s: 1, y: 0, spot: '#f3b49a' },
    S: { name: 'Salt', art: 'pop-salt', s: 0.88, y: 0, spot: '#ffd98a' }, C: { name: 'Corn', art: 'pop-cob', s: 0.86, y: 0, spot: '#a9d8e6' }, K: { name: 'Popped', art: 'pop-piece', s: 0.9, y: 0, spot: '#b9a6dc' },
  },
  overcharge: {
    Z: { name: 'Wild', art: 'amp-wild', s: 0.9, y: 0, spot: '#3f4bd0' }, W: { name: 'Lamp', art: 'amp-lamp', s: 0.9, y: 0, spot: '#8b7fd6' }, H: { name: 'Plug', art: 'amp-plug', s: 0.84, y: 2, spot: '#ffd98a' },
    M: { name: 'Magnet', art: 'amp-magnet', s: 0.92, y: 0, spot: '#a8d4ee' }, G: { name: 'Gear', art: 'amp-gear', s: 1.75, y: 45, spot: '#b9b4e4' }, A: { name: 'Battery', art: 'amp-battery', s: 2, y: 54, spot: '#f7c3a6' },
  },
};
export const PIC = { w: CELL.w - 26, h: CELL.h - 8 } as const;
const PAPER: Record<TrioId, readonly [string, string, string]> = { popcorn: ['#fff3da', '#e8543c', '#5a1f22'], overcharge: ['#eef0f6', '#2f3a9a', '#14183f'] };

export function picture(g: G, id: TrioId, is: string, x: number, y: number, w: number, h: number): void {
  const { art, s, y: dy, spot } = LOOKS[id][is];
  const k = h / PIC.h;
  g.fillStyle = PAPER[id][0];
  g.fillRect(x, y, w, h);
  g.fillStyle = spot;
  g.beginPath(); g.arc(x + w / 2, y + h / 2, 51 * k, 0, 7); g.fill();
  g.fillStyle = 'rgba(36,22,48,.18)';
  g.beginPath(); g.ellipse(x + w / 2 + 3 * k, y + h / 2 + 47 * k, 34 * k, 6 * k, 0, 0, 7); g.fill();
  put(g, art, x + w / 2, y + h / 2 + dy * k, { s: s * k * 0.94 });
}

export const SMEAR = 60;
export type Strip = { cell: Record<string, HTMLCanvasElement>; rush: Record<string, HTMLCanvasElement>; picture: Record<string, HTMLCanvasElement> };
export function makeStrip(id: TrioId, k: number): Strip {
  const out: Strip = { cell: {}, rush: {}, picture: {} };
  const { w, h } = CELL;
  const [paper, edge, dark] = PAPER[id];
  for (const is of Object.keys(LOOKS[id])) {
    out.picture[is] = canvasOf(PIC.w, PIC.h, k * 1.25, (g) => picture(g, id, is, 0, 0, PIC.w, PIC.h));
    out.cell[is] = canvasOf(w, h, k, (g) => {
      g.fillStyle = paper; g.fillRect(0, 0, w, h);
      g.drawImage(out.picture[is], (w - PIC.w) / 2, (h - PIC.h) / 2, PIC.w, PIC.h);
      g.fillStyle = edge;
      // Popcorn: a printed edge, as on its paper bags. Overcharge: a scale.
      if (id === 'popcorn') { g.fillRect(4, 0, 5, h); g.fillRect(w - 9, 0, 5, h); } else for (let i = 0; i < 10; i++) { const l = i % 5 ? 7 : 12; g.fillRect(0, (i * h) / 10, l, 2); g.fillRect(w - l, (i * h) / 10, l, 2); }
      g.fillStyle = dark; g.globalAlpha = 0.16; g.fillRect(0, h - 1.5, w, 1.5);
    });
  }
  for (const is of Object.keys(LOOKS[id])) out.rush[is] = canvasOf(w, h + SMEAR, k, (g) => {
    for (let i = 0; i < 16; i++) { g.globalAlpha = 1 / (i + 1); g.drawImage(out.cell[is], 0, (i * SMEAR) / 15, w, h); }
  });
  return out;
}
// The picture lifted off its reel: `k` = how far, 0 … 1.
export function lifted(g: G, pic: HTMLCanvasElement, x: number, y: number, k: number, white: number, rim: string): void {
  const s = 1 + k * 0.13;
  const [w, h] = [PIC.w * s, PIC.h * s];
  const b = 5 * Math.min(1, Math.max(0, k));
  g.fillStyle = 'rgba(20,6,34,.42)'; roundRect(g, x - w / 2 - 3, y - h / 2 + 5, w + 6, h + 9, 13); g.fill();
  g.fillStyle = rim; roundRect(g, x - w / 2 - b, y - h / 2 - b, w + b * 2, h + b * 2, 13); g.fill();
  g.save(); roundRect(g, x - w / 2, y - h / 2, w, h, 9); g.clip(); g.drawImage(pic, x - w / 2, y - h / 2, w, h);
  if (white > 0.02) { g.fillStyle = `rgba(255,250,232,${Math.min(0.85, white)})`; g.fillRect(x - w / 2, y - h / 2, w, h); }
  g.restore();
}
