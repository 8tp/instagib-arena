// What the "i" page of each game says: chances and what comes back, from the same tables
// the games play from. Calculated in the browser when the page is opened.
import { CASINO } from '../economy-numbers';
import { pocketChance, pockets, type Risk, type Rows } from './drop';
import type { GameId } from './rules';
import { MACHINES, readWindow, ROWS, type Film, type SlotId } from './slots';

// What comes back of everything bet, in per cent, played as well as one can; the jackpot
// is in it. tests/casino-returns.test.ts calculates them all again.
export const GIVES: Record<GameId, number> = { popcorn: 95.1, double: 95.0, overcharge: 95.0, poker: 98.3, mines: 98.0, blackjack: 99.4, drop: 98.0 };
export const dropGives = (risk: Risk, rows: Rows): number => pockets(risk, rows).reduce((n, pays, i) => n + pays * pocketChance(rows, i), 0);
// One in so many deals, played as well as one can.
export const POKER_ONE_IN = { royal: 55985, 'straight-flush': 9483, four: 423, 'full-house': 87, flush: 83, straight: 91, three: 13, 'two-pair': 8, jacks: 5 } as const;

// Every way a line can pay, the best first: pays in hundredths of the bet, one in so many
// for each line.
export type LineOdds = { is: string; count: number; pays: number; oneIn: number };
export function lineOdds(id: SlotId): LineOdds[] {
  const m = MACHINES[id];
  const found = new Map<string, LineOdds & { chance: number }>();
  const one = { ...m, lines: [m.reels.map(() => 1)], show: undefined };
  const zero = m.reels.map(() => 0);
  const walk = (seen: string[], chance: number): void => {
    if (seen.length < m.reels.length) {
      const strip = m.reels[seen.length];
      for (const s of new Set(strip)) walk([...seen, s], (chance * (strip.split(s).length - 1)) / strip.length);
      return;
    }
    const line = readWindow({ ...one, reels: seen.map((s) => s.repeat(ROWS)) }, zero).lines[0];
    if (!line) return;
    const key = `${line.is}${line.count}:${line.pays}`;
    const was = found.get(key);
    if (was) was.chance += chance;
    else found.set(key, { is: line.is, count: line.count, pays: line.pays, oneIn: 0, chance });
  };
  walk([], 1);
  return [...found.values()].map(({ chance, ...l }) => ({ ...l, oneIn: 1 / chance })).sort((a, b) => b.pays - a.pays || b.oneIn - a.oneIn);
}
export const jackpotOneIn = (id: SlotId, bet: number): number => CASINO.pots[id].oneIn / bet;
// One in so many rolls opens a show: three film reels or more in sight.
export function showOneIn(id: SlotId): number {
  const m = MACHINES[id];
  let by = [1]; // the chance of as many in sight as the place in the list
  for (const strip of m.show ? m.reels : []) {
    const p = (strip.split(m.show!.is).length - 1) * (ROWS / strip.length); // never two in one reel's window
    by = Array.from({ length: by.length + 1 }, (_, i) => (by[i] ?? 0) * (1 - p) + (i ? by[i - 1] * p : 0));
  }
  return 1 / by.slice(3).reduce((n, x) => n + x, 0);
}
// What a show of 8 rolls pays, times the bet: on average, half of them less than, one in a
// hundred more than; nothing at all in so many of a hundred; sold out one in. Both films give
// back the same all in all: the Monster Movie nearly always something, the Western less
// often and then more. Two million played of each (scripts/casino-returns.mts).
export const SHOWS: Record<Film, { average: number; half: number; hundredth: number; nothing: number; soldOut: number }> = {
  western: { average: 24.9, half: 13.5, hundredth: 173, nothing: 3.1, soldOut: 159 },
  monster: { average: 25.5, half: 16.4, hundredth: 159, nothing: 1.0, soldOut: 171 },
};
