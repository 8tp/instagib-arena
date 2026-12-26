// Mines: 25 tiles, 1 to 24 of them with a mine. Each open tile raises what it pays: 98 %
// of what would be even. Pays in hundredths of the bet.
import { pack, take, type Draw } from './fair';

export const TILES = 25;
const over = (n: number, k: number): number => {
  let ways = 1;
  for (let i = 0; i < k; i++) ways = (ways * (n - i)) / (i + 1);
  return ways;
};
// The chance that the first `open` tiles are all without a mine.
export const safeChance = (mines: number, open: number): number => over(TILES - mines, open) / over(TILES, open);
export const minePays = (mines: number, open: number): number => Math.floor((98 * over(TILES, open)) / over(TILES - mines, open));

// What the 1st, 2nd … open tile pays. The last one is the end of the round: every tile
// without a mine is open, or one more could pay above `most` coins.
export function mineLadder(mines: number, bet: number, most: number): number[] {
  const steps: number[] = [];
  for (let open = 1; open <= TILES - mines; open++) {
    const pays = minePays(mines, open);
    if (pays * bet > most * 100) break;
    steps.push(pays);
  }
  return steps;
}
export const layMines = (draw: Draw, mines: number): number[] => take(draw, pack(TILES), 0, mines).sort((a, b) => a - b);
