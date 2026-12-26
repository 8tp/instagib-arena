// What flies out next to the item you got. Every one of them is
// a fair draw from the case's published odds: no high tier is put beside the
// winner and nothing is held back.
// Drawn before the case is opened, so it can't depend on the result, and so the
// pictures are ready before anything moves.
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
    const list = by.get(TIERS[i])!;
    const def = list.length ? list[Math.floor(rnd() * list.length)] : pool[Math.floor(rnd() * pool.length)];
    out.push({ key: def.id, def, tier: def.tier });
  }
  return out;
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
