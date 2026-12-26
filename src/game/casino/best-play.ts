// The best way to play blackjack here, from the rules alone: for the "i" page, for what the
// game gives back, and for the simulations. Every card comes from a full pack, so what is
// best depends only on one's own total and the house's open card.
import { cardValue, type BlackjackMove, type Hand } from './blackjack';
import { ACE, rankOf } from './cards';

const RANKS = Array.from({ length: 13 }, (_, r) => r);
type Sum = { total: number; soft: boolean };
const add = ({ total, soft }: Sum, rank: number): Sum => {
  const t = total + cardValue(rank);
  const aces = (soft ? 1 : 0) + (rank === ACE ? 1 : 0);
  if (t <= 21) return { total: t, soft: aces > 0 };
  // An ace less at eleven; two of them never both stay there.
  return aces ? { total: t - 10, soft: aces > 1 } : { total: t, soft: false };
};
const key = (s: Sum) => s.total * 2 + (s.soft ? 1 : 0);

export type BestPlay = {
  gives: number; // of the first bet, 1 = everything
  move: (hand: Pick<Hand, 'cards'>, up: number, can: readonly string[]) => BlackjackMove;
};
let known: BestPlay | null = null;
export function blackjackBest(): BestPlay {
  if (known) return known;
  const sumOf = (cards: readonly number[]): Sum => cards.reduce((s, c) => add(s, rankOf(c)), { total: 0, soft: false } as Sum);

  // Where the house ends with this open card, once it is known that it has no blackjack.
  const houseEnds = (up: number): Map<number, number> => {
    const ends = new Map<number, number>();
    const go = (s: Sum, p: number): void => {
      if (s.total >= 17) ends.set(s.total, (ends.get(s.total) ?? 0) + p);
      else for (const r of RANKS) go(add(s, r), p / 13);
    };
    const first = add({ total: 0, soft: false }, up);
    const fits = RANKS.filter((r) => add(first, r).total !== 21);
    for (const r of fits) go(add(first, r), 1 / fits.length);
    return ends;
  };
  // What each move is worth, in bets won or lost, by the open card.
  const worth = RANKS.map((up) => {
    const ends = [...houseEnds(up)];
    const stand = (total: number): number => (total > 21 ? -1 : ends.reduce((n, [house, p]) => n + p * (house > 21 || total > house ? 1 : total === house ? 0 : -1), 0));
    const memo = new Map<number, number>();
    const onward = (s: Sum): number => {
      if (s.total >= 21) return stand(s.total);
      const k = key(s);
      if (!memo.has(k)) memo.set(k, Math.max(stand(s.total), hit(s)));
      return memo.get(k)!;
    };
    const hit = (s: Sum): number => RANKS.reduce((n, r) => n + onward(add(s, r)) / 13, 0);
    const double = (s: Sum): number => RANKS.reduce((n, r) => n + (2 * stand(add(s, r).total)) / 13, 0);
    const two = (s: Sum): number => (s.total === 21 ? stand(21) : Math.max(stand(s.total), hit(s), double(s)));
    const split = (rank: number): number => {
      const one = add({ total: 0, soft: false }, rank);
      return 2 * RANKS.reduce((n, r) => n + (rank === ACE ? stand(add(one, r).total) : two(add(one, r))) / 13, 0);
    };
    return { stand, hit, double, two, split };
  });

  let gives = 0;
  for (const a of RANKS) for (const b of RANKS) for (const up of RANKS) {
    const s = add(add({ total: 0, soft: false }, a), b);
    const w = worth[up];
    const ten = cardValue(up) === 10, ace = up === ACE;
    const houseHas = ten ? 1 / 13 : ace ? 4 / 13 : 0;
    const natural = s.total === 21;
    const won = natural ? (1 - houseHas) * 1.5 : -houseHas + (1 - houseHas) * Math.max(w.two(s), a === b ? w.split(a) : -9);
    gives += (1 + won) / 13 ** 3;
  }
  known = {
    gives,
    move: (hand, up, can) => {
      const s = sumOf(hand.cards);
      const w = worth[rankOf(up)];
      const by: Record<BlackjackMove, () => number> = { stand: () => w.stand(s.total), hit: () => w.hit(s), double: () => w.double(s), split: () => w.split(rankOf(hand.cards[0])) };
      return (can as BlackjackMove[]).reduce((best, m) => (by[m]() > by[best]() ? m : best));
    },
  };
  return known;
}
