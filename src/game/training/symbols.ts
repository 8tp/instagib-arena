// One symbol per drill, the same on the walls of the range and in its list.
// SVG paths on a 24 × 24 field, filled with the even-odd rule.

import type { DrillId } from './drills';

const ring = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;
const n = (v: number) => Math.round(v * 100) / 100;
// A robot's head as in the HUD: helmet, ears, visor. x, y = top middle; s = scale.
const head = (x: number, y: number, s: number) => {
  const c = (...v: number[]) => v.map((k) => n(k * s)).join(' ');
  return (
    `M${n(x - 7.5 * s)} ${n(y + 8.5 * s)}c${c(0, -5.5, 3, -8.5, 7.5, -8.5)}s${c(7.5, 3, 7.5, 8.5)}v${n(5.5 * s)}c${c(0, 1.7, -1, 2.7, -2.7, 2.7)}h${n(-9.6 * s)}c${c(-1.7, 0, -2.7, -1, -2.7, -2.7)}z` +
    rect(n(x - 5 * s), n(y + 6.4 * s), n(10 * s), n(4.6 * s)) + rect(n(x - 10.5 * s), n(y + 7 * s), n(2.2 * s), n(6.5 * s)) + rect(n(x + 8.3 * s), n(y + 7 * s), n(2.2 * s), n(6.5 * s))
  );
};
// The same without its ears: two of them fit side by side.
const mask = (x: number, y: number, s: number) => head(x, y, s).split('M').slice(0, 3).join('M');
const bust = (x: number, y: number, s: number) =>
  head(x, y, s) + `M${n(x - 11 * s)} ${n(y + 24 * s)}c${[0.3, -3.6, 2.7, -5.5, 6, -5.5].map((k) => n(k * s)).join(' ')}h${n(10 * s)}c${[3.3, 0, 5.7, 1.9, 6, 5.5].map((k) => n(k * s)).join(' ')}z`;

export const SYMBOLS: Record<DrillId | 'range', string> = {
  range: ring(12, 12, 10) + ring(12, 12, 7.4) + ring(12, 12, 4.8) + ring(12, 12, 2.2),
  warmup: 'M12.6 1.5c1 3.6 6.4 6 6.4 12.3a7 7 0 0 1-14 .4c0-3 1.5-4.7 2.5-6.3.5 1.5 1.2 2.2 2.2 2.7C9.3 7.3 10.3 3.8 12.6 1.5zM12.4 12.3c-1.7 1.7-3.2 2.9-3.2 5a2.9 2.9 0 0 0 5.8 0c0-2.1-1.7-3-2.6-5z',
  flick: ring(5, 17.5, 3) + ring(18, 7, 4.6) + ring(18, 7, 2.2) + 'M5.5 13.5C6 9.6 7.6 7.2 9.9 6.2l-.9-2.2 4.2 1.5-2.2 3.9-.8-1.7c-1.5.8-2.5 2.6-2.9 5.9z',
  strafe: bust(12, 3, 0.72) + 'M4 7.5v9L-.2 12zM20 7.5v9l4.2-4.5z',
  air: bust(12, .5, 0.62) + 'M12 16.5l6.5 4v3L12 19.5l-6.5 4v-3z',
  doors: 'M3 1.5h18v21h-3v-18H6v18H3z' + bust(12, 9.2, 0.53),
  behind: bust(12, 9.6, 0.58) + 'M3 9a9 7.5 0 0 1 15.6-4.8L20.8 2.5v6.2h-6.3l2-2A6 5 0 0 0 6 9z',
  heads: head(12, 2.8, 1.1),
  duel: mask(5.9, 5.4, 0.76),
  course: 'M9 5h5v8.2l6.2 2.6c1.2.5 1.8 1.4 1.8 2.7V20H9zM7.5 5v3.5H1.5L.5 5zM7.5 9.8v3.4H4.3l-1-3.4zM7.5 14.5V18H6.7l-1.3-3.5z',
};
// What is drawn over it in a second color: the other one in a duel.
export const SECOND: Partial<Record<DrillId | 'range', string>> = { duel: mask(18.1, 5.4, 0.76) };
