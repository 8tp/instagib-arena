// Drop: a ball falls through rows of pins, left or right at each with the same chance.
// The pocket is how often it went right. Pays in hundredths of the bet.
import type { Draw } from './fair';

export const RISKS = ['low', 'middle', 'high'] as const;
export type Risk = (typeof RISKS)[number];
export const ROW_COUNTS = [8, 12, 16] as const;
export type Rows = (typeof ROW_COUNTS)[number];

// From the outermost pocket to the one in the middle; the other half is the same.
const HALF: Record<Risk, Record<Rows, readonly number[]>> = {
  low: {
    8: [500, 210, 120, 100, 40],
    12: [800, 250, 180, 130, 100, 100, 60],
    16: [1400, 700, 250, 170, 120, 120, 100, 100, 60],
  },
  middle: {
    8: [1200, 350, 140, 70, 20],
    12: [3000, 1000, 400, 190, 120, 50, 40],
    16: [10000, 3800, 1000, 500, 250, 150, 100, 50, 40],
  },
  high: {
    8: [2800, 500, 140, 20, 20],
    12: [16000, 2300, 800, 180, 80, 20, 20],
    16: [100000, 13000, 2700, 900, 400, 190, 20, 20, 20],
  },
};
export const pockets = (risk: Risk, rows: Rows): number[] => {
  const half = HALF[risk][rows];
  return [...half, ...half.slice(0, -1).reverse()];
};
// The chance of each pocket: rows over it, out of 2 to the rows.
export function pocketChance(rows: number, pocket: number): number {
  let ways = 1;
  for (let i = 0; i < pocket; i++) ways = (ways * (rows - i)) / (i + 1);
  return ways / 2 ** rows;
}
// One letter a row: 'l' or 'r'.
export function playDrop(draw: Draw, risk: Risk, rows: Rows): { path: string; pocket: number; pays: number } {
  let path = '';
  for (let i = 0; i < rows; i++) path += draw(2) ? 'r' : 'l';
  const pocket = path.split('r').length - 1;
  return { path, pocket, pays: pockets(risk, rows)[pocket] };
}
