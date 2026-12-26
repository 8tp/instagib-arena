// What flies out next to the item you got. Every one of them is
// a fair draw from the case's published odds: no high tier is put beside the
// winner and nothing is held back.
// Drawn before the case is opened, so it can't depend on the result, and so the
// pictures are ready before anything moves.
//
// The same thing never comes twice in a row: then the second one is drawn again among
// the things of its own tier. What tier stands where stays as it was drawn.
import type { CaseInfo } from '../../economy/api';
import { casePoolFor, vaultUnobtainables, type ItemDef } from '../../game/items/catalog';
import { TIERS, type ItemSlot, type Tier } from '../../game/items/types';

export type Odds = Record<Tier, number>;
export type CaseLike = { slots: readonly ItemSlot[]; odds: Odds; qualityOdds?: CaseInfo['qualityOdds'] };
export type Card = { key: string; def: ItemDef; tier: Tier };

export function drawDeck(c: CaseLike, n: number, rnd: () => number = Math.random): Card[] {
  const pool = casePoolFor(c.slots);
  const by = new Map<Tier, ItemDef[]>();
  for (const t of TIERS) {
    by.set(t, t === 'unobtainable' ? vaultUnobtainables().filter((d) => c.slots.includes(d.slot)) : pool.filter((d) => d.tier === t));
  }
  // The server moves the chance of a tier this case has nothing in down to the
  // next one that has; the deck does the same.
  const odds = TIERS.map((t) => c.odds[t] ?? 0);
  for (let i = TIERS.length - 1; i > 0; i--) {
    if (!by.get(TIERS[i])!.length) {
      odds[i - 1] += odds[i];
      odds[i] = 0;
    }
  }
  const sum = odds.reduce((a, b) => a + b, 0) || 1;
  const out: Card[] = [];
  while (out.length < n && pool.length) {
    let r = rnd() * sum;
    let i = 0;
    while (i < TIERS.length - 1 && (r -= odds[i]) >= 0) i++;
    while (i > 0 && !by.get(TIERS[i])!.length) i--;
    const of = by.get(TIERS[i])!.length ? by.get(TIERS[i])! : pool;
    // (It goes round: the last one stands beside the first.)
    const near = [out[out.length - 1]?.def, out.length === n - 1 ? out[0]?.def : undefined];
    const others = of.filter((d) => !near.includes(d));
    const list = others.length ? others : of;
    const def = list[Math.floor(rnd() * list.length)];
    out.push({ key: def.id, def, tier: def.tier });
  }
  return out;
}

// What was won may stand beside its like. Then that one gives way to another of the same
// tier, so that what tiers stand beside yours is still what was drawn. `at`: the place in
// the deck of the one beside it, `next`: of the one after that. Returns the place to show.
export function giveWay(deck: readonly { key: string; tier: Tier }[], won: string, at: number, next: number): number {
  if (deck[at].key !== won) return at;
  const others = deck.map((_, i) => i).filter((i) => deck[i].tier === deck[at].tier && deck[i].key !== won && deck[i].key !== deck[next].key);
  return others.length ? others[at % others.length] : at;
}

// How long each part takes. Longer for what is rarer, so it is felt.
export type Pace = {
  slow: number; // s of slow motion after the shot
  hold: number; // s with the item before it goes on
};
export const PACE: Record<Tier, Pace> = {
  common: { slow: 0.62, hold: 0.24 },
  uncommon: { slow: 0.72, hold: 0.3 },
  rare: { slow: 0.95, hold: 0.5 },
  epic: { slow: 1.25, hold: 0.8 },
  legendary: { slow: 1.7, hold: 1.5 },
  relic: { slow: 2, hold: 1.9 },
  unobtainable: { slow: 2.4, hold: 2.3 },
};
export const FAST: Pace = { slow: 0.22, hold: 0.12 };
// From the third case in a row it goes fast, unless it is something big.
export const paceOf = (tier: Tier, fast: boolean): Pace => (fast && !BIG.has(tier) ? FAST : PACE[tier]);
export const BIG: ReadonlySet<Tier> = new Set<Tier>(['legendary', 'relic', 'unobtainable']);
