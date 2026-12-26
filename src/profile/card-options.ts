// Everything a player can put on their card, and for each thing whether they
// have it and, in a few words, how to get it. No React, no styling: any screen
// can list these.
import { achievementById, needsHall } from '../game/achievements';
import { CARD_PARTS } from '../game/card-parts';
import { CARD_STYLES, NAME_COLORS, TITLES, sourceLabel, type CosmeticSource } from '../game/cosmetics';
import { BUY_PRICE } from '../game/economy-numbers';
import { DEFAULT_LOADOUT, itemDef } from '../game/items/catalog';
import type { ItemInstanceWire } from '../game/items/types';

export type CardSlot = 'card' | 'cardBorder' | 'cardFx' | 'emblem' | 'title' | 'nameFont' | 'nameColor';
export const CARD_SLOTS: readonly { slot: CardSlot; label: string }[] = [
  { slot: 'card', label: 'Picture' },
  { slot: 'cardBorder', label: 'Border' },
  { slot: 'cardFx', label: 'Effect' },
  { slot: 'emblem', label: 'Emblem' },
  { slot: 'title', label: 'Title' },
  { slot: 'nameFont', label: 'Font' },
  { slot: 'nameColor', label: 'Color' },
];

export type CardOption = {
  id: string;
  name: string;
  token: string | null; // what to equip it with; null = not theirs yet
  owned: boolean;
  how: string; // "Level 17", "35% accuracy in a match"; empty when owned
  price?: number; // ⛁, when it can simply be bought
};
export type Owned = { entitlements: readonly string[]; items: readonly ItemInstanceWire[]; hallShut?: true };

type Def = { id: string; name: string; source: CosmeticSource };
const LISTS: Record<CardSlot, readonly Def[]> = {
  card: CARD_STYLES, cardBorder: CARD_PARTS.cardBorder, cardFx: CARD_PARTS.cardFx, emblem: CARD_PARTS.emblem,
  title: TITLES, nameFont: CARD_PARTS.nameFont, nameColor: NAME_COLORS,
};

export function howToGet(source: CosmeticSource): string {
  if (source.type !== 'feat') return sourceLabel(source);
  const a = achievementById(source.feat);
  return !a || a.hidden ? 'Hidden' : a.how;
}

// Yours first, then the rest in the order they come.
export function cardOptions(slot: CardSlot, own: Owned): CardOption[] {
  const has = new Set(own.entitlements);
  const out: CardOption[] = [];
  for (const d of LISTS[slot]) {
    const inst = own.items.find((i) => i.def === d.id && i.state === 'owned');
    const free = has.has(d.id) || d.id === DEFAULT_LOADOUT[slot];
    const owned = free || !!inst;
    if (!owned && ['admin', 'season', 'once'].includes(d.source.type)) continue;
    const by = d.source.type === 'feat' ? achievementById(d.source.feat) : undefined;
    if (!owned && own.hallShut && by && needsHall(by)) continue;
    const def = itemDef(d.id);
    const price = !owned && def?.inCases && def.tradable ? BUY_PRICE[def.tier] : undefined;
    out.push({ id: d.id, name: d.name, token: inst ? inst.uid : free ? `def:${d.id}` : null, owned, how: owned ? '' : price ? `⛁ ${price.toLocaleString('en-US')}` : howToGet(d.source), ...(price ? { price } : {}) });
  }
  return out.sort((a, b) => Number(b.owned) - Number(a.owned));
}
