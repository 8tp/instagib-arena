// Video poker, jacks or better: five cards of one pack, keep any of them, the others are
// replaced once from the same pack. Pays in hundredths of the bet.
import { ACE, rankOf, suitOf, type Card } from './cards';

export const HANDS = ['royal', 'straight-flush', 'four', 'full-house', 'flush', 'straight', 'three', 'two-pair', 'jacks', 'nothing'] as const;
export type HandId = (typeof HANDS)[number];
export const HAND_PAYS: Record<HandId, number> = {
  royal: 20000, 'straight-flush': 5000, four: 2500, 'full-house': 900, flush: 600, straight: 400, three: 300, 'two-pair': 200, jacks: 100, nothing: 0,
};

const JACK = 9;
const WHEEL = (1 << ACE) | 0b1111; // ace, two, three, four, five
export function readHand(cards: readonly Card[]): HandId {
  const of = new Array<number>(13).fill(0);
  let ranks = 0;
  for (const c of cards) {
    of[rankOf(c)] += 1;
    ranks |= 1 << rankOf(c);
  }
  const most = Math.max(...of);
  const pairs = of.filter((n) => n === 2).length;
  if (most === 4) return 'four';
  if (most === 3) return pairs ? 'full-house' : 'three';
  if (most === 2) return pairs === 2 ? 'two-pair' : of.indexOf(2) >= JACK ? 'jacks' : 'nothing';
  const flush = cards.every((c) => suitOf(c) === suitOf(cards[0]));
  const low = ranks & -ranks;
  const straight = ranks === low * 0b11111 || ranks === WHEEL;
  if (flush && straight) return ranks === 0b11111 << 8 ? 'royal' : 'straight-flush';
  return flush ? 'flush' : straight ? 'straight' : 'nothing';
}
// Which cards make the hand, for lighting them up; none for 'nothing'.
export function handCards(cards: readonly Card[], hand: HandId): number[] {
  if (hand === 'nothing') return [];
  const same = (c: Card) => cards.filter((d) => rankOf(d) === rankOf(c)).length;
  return cards.flatMap((c, i) => (['four', 'three', 'two-pair', 'jacks'].includes(hand) && same(c) < 2 ? [] : [i]));
}
