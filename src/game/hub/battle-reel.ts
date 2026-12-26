// The two reels of a round of a case battle: how they turn and what is on their cards. Worked
// out from the number of the battle, so that everybody who watches sees the same, and from
// nothing else: it knows nothing of what is in the cases, and it says nothing of it. No
// Three.js here (battle-show.ts draws them).
import { drawDeck, type Card } from '../../screens/case/deck';
import { makePair, type Spin } from '../../screens/case/spin';
import { CASES, type CaseId } from '../items/types';
import { Dice } from '../training/seed';
import { BEAT } from './battle-beats';

export const RESTS = 120; // ms on its card before the thing comes out
export const DECK = 14; // cards, for both and for all rounds. Each round goes on from another one

export type Side = 'a' | 'b';
export type Reels = Record<Side, { spin: Spin; from: number; out: number }>; // from: the deck's place of the first card; out: ms, when its thing is out (BEAT's 0, or a moment before)

const known = new Map<string, Reels>();
export function reelsOf(battle: number, round: number): Reels {
  const key = `${battle}:${round}`;
  let r = known.get(key);
  if (!r) {
    const dice = new Dice(Math.imul(battle, 0x9e3779b1) + round * 0x85ebca6b);
    const [a, b] = makePair((BEAT.spins - RESTS) / 1000, () => dice.next());
    const from = Math.floor(dice.next() * DECK);
    const one = (spin: Spin, at: number) => ({ spin, from: at, out: Math.min(0, Math.round(spin.stop * 1000) - BEAT.spins + RESTS) });
    r = { a: one(a, from), b: one(b, from + DECK / 2) };
    if (known.size > 40) known.clear();
    known.set(key, r);
  }
  return r;
}

// A fair draw from the odds that are published, as beside a case opened alone (deck.ts).
export function deckOf(battle: number, caseId: CaseId): Card[] {
  const dice = new Dice(Math.imul(battle, 0x9e3779b1) ^ 0x2545f491);
  return drawDeck(CASES.find((c) => c.id === caseId) ?? CASES[0], DECK, () => dice.next());
}
