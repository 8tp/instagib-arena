// Blackjack against the house. Every card comes from a full pack, so nothing that was
// played before changes the next one. The house stands on every 17, looks at its hidden
// card first when it shows an ace or a ten, and pays 3 to 2 for a blackjack.
import { ACE, rankOf, type Card } from './cards';
import type { Draw } from './fair';

export type Hand = { cards: Card[]; bet: number; doubled?: true; done?: true };
export type Table = {
  house: Card[]; // [0] is the open one; the browser gets the rest only when the round is done
  hands: Hand[]; // two after a split
  at: number; // the hand being played, -1 when the round is done
};
export type BlackjackMove = 'hit' | 'stand' | 'double' | 'split';

export const cardValue = (c: Card): number => (rankOf(c) === ACE ? 11 : Math.min(10, rankOf(c) + 2));
// `soft`: an ace still counts eleven.
export function handTotal(cards: readonly Card[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    total += cardValue(c);
    if (rankOf(c) === ACE) aces += 1;
  }
  for (; total > 21 && aces; aces--) total -= 10;
  return { total, soft: aces > 0 };
}
export const isBlackjack = (cards: readonly Card[]): boolean => cards.length === 2 && handTotal(cards).total === 21;

const next = (draw: Draw): Card => draw(52);
function goOn(draw: Draw, t: Table): void {
  t.at = t.hands.findIndex((h) => !h.done);
  if (t.at >= 0) return;
  // The house draws only against a hand that is still in it.
  if (t.hands.some((h) => handTotal(h.cards).total <= 21)) while (handTotal(t.house).total < 17) t.house.push(next(draw));
}
function closeFull(h: Hand): void {
  if (handTotal(h.cards).total >= 21) h.done = true;
}
export function dealTable(draw: Draw, bet: number): Table {
  const [mine, up, second, hidden] = [next(draw), next(draw), next(draw), next(draw)];
  const t: Table = { house: [up, hidden], hands: [{ cards: [mine, second], bet }], at: 0 };
  // A blackjack on either side ends it at once.
  if (isBlackjack(t.house) || isBlackjack(t.hands[0].cards)) [t.hands[0].done, t.at] = [true, -1];
  return t;
}
export function tableCan(t: Table): BlackjackMove[] {
  const h = t.hands[t.at];
  if (!h) return [];
  const two = h.cards.length === 2;
  return ['hit', 'stand', ...(two ? (['double'] as const) : []), ...(two && t.hands.length === 1 && rankOf(h.cards[0]) === rankOf(h.cards[1]) ? (['split'] as const) : [])];
}
export function moveTable(draw: Draw, t: Table, move: BlackjackMove): void {
  const h = t.hands[t.at];
  if (move === 'split') {
    const [a, b] = h.cards;
    t.hands = [a, b].map((c) => ({ cards: [c, next(draw)], bet: h.bet }));
    // Two aces get one card each, and that is it.
    for (const one of t.hands) if (rankOf(a) === ACE) one.done = true; else closeFull(one);
  } else if (move === 'stand') h.done = true;
  else {
    h.cards.push(next(draw));
    if (move === 'double') [h.bet, h.doubled, h.done] = [h.bet * 2, true, true];
    closeFull(h);
  }
  goOn(draw, t);
}
export type HandEnd = 'blackjack' | 'won' | 'even' | 'lost';
export function handEnd(t: Table, hand: Hand): HandEnd {
  const natural = t.hands.length === 1 && isBlackjack(hand.cards);
  if (isBlackjack(t.house)) return natural ? 'even' : 'lost';
  if (natural) return 'blackjack';
  const [mine, house] = [handTotal(hand.cards).total, handTotal(t.house).total];
  if (mine > 21) return 'lost';
  return house > 21 || mine > house ? 'won' : mine === house ? 'even' : 'lost';
}
// In hundredths of what lies on the hand.
export const END_PAYS: Record<HandEnd, number> = { blackjack: 250, won: 200, even: 100, lost: 0 };
