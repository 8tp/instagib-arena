// Things as the trade window shows them, from what the server sends. No React.
import { qualityTone } from '../../economy/display';
import type { HubTradeState, HubWarning } from '../../game/hub/protocol';
import { TIER_META, type ItemInstanceWire, type ItemSlot, type Quality } from '../../game/items/types';
import type { SymbolName } from '../../kit';
import { thingOf } from '../live/shelves';
import type { Thing } from '../locker-data';

export type Good = {
  uid: string;
  t: Thing;
  kind: Kind;
  mint: number; // "#37"
  glow?: string; // the color of what is special about it; none: plain
};
export const goodOf = (i: ItemInstanceWire): Good => {
  const best = BEST.find((q) => i.quality.includes(q));
  const t = thingOf(i);
  return { uid: i.uid, t, kind: KIND_OF[t.part as ItemSlot] ?? 'more', mint: i.mint, glow: best && qualityTone(best) };
};
const BEST: readonly Quality[] = ['admin', 'founder', 'unusual', 'professional', 'killstreak', 'strange', 'festive'];

// ── The small symbols over the shelf ──
const KIND_OF: Partial<Record<ItemSlot, Kind>> = { hat: 'hat', face: 'face', back: 'back', dye: 'color', finish: 'gun', beam: 'beam', finisher: 'finisher', spawn: 'spawn', emote: 'taunt', intro: 'intro', parting: 'parting', nameColor: 'name' };
export const KINDS = [
  { id: 'hat', sym: 'hat', label: 'Hats' },
  { id: 'face', sym: 'face', label: 'Faces' },
  { id: 'back', sym: 'wings', label: 'Backs' },
  { id: 'color', sym: 'brush', label: 'Colors' },
  { id: 'gun', sym: 'gun', label: 'Guns' },
  { id: 'beam', sym: 'beam', label: 'Beams' },
  { id: 'finisher', sym: 'finisher', label: 'Finishers' },
  { id: 'spawn', sym: 'spawn', label: 'Spawns' },
  { id: 'taunt', sym: 'taunt', label: 'Taunts' },
  { id: 'intro', sym: 'intro', label: 'Intros' },
  { id: 'parting', sym: 'parting', label: 'Parting Shots' },
  { id: 'name', sym: 'name', label: 'Names' },
  { id: 'more', sym: 'crate', label: 'More' },
] as const satisfies readonly { id: string; sym: SymbolName; label: string }[];
export type Kind = (typeof KINDS)[number]['id'];

// ── The shelf ──
// What somebody has twice stands there once. A copy with something of its own (an effect,
// a count) is never in a pile.
export type Pile = Good & { copies: readonly ItemInstanceWire[] }; // the first one goes first
const isPlain = (i: ItemInstanceWire): boolean => !i.quality.length && !i.tier && Object.entries(i.attrs).every(([k, v]) => k === 'seed' || v === undefined || v === null || v === false);

// `worn`: uids that go last. Of the others the highest number goes first: low ones are rarer.
export function pilesOf(items: readonly ItemInstanceWire[], worn: ReadonlySet<string> = new Set()): Pile[] {
  const piles = new Map<string, ItemInstanceWire[]>();
  for (const i of items) {
    if (!i.tradable || i.state !== 'owned') continue;
    const key = isPlain(i) ? i.def : i.uid;
    piles.set(key, [...(piles.get(key) ?? []), i]);
  }
  const rank = (p: Pile) => TIER_META[p.t.tier].rank;
  return [...piles].map(([key, all]): Pile => {
    const copies = all.sort((a, b) => Number(worn.has(a.uid)) - Number(worn.has(b.uid)) || b.mint - a.mint);
    const good = goodOf(copies[0]);
    return { ...good, t: { ...good.t, key }, copies };
  }).sort((a, b) => Number(!!b.glow) - Number(!!a.glow) || rank(b) - rank(a) || a.t.name.localeCompare(b.t.name) || a.uid.localeCompare(b.uid));
}

// Of what was taken out, so many as there is room for: the best ones, in the order they went.
export function shadowsOf(taken: readonly ItemInstanceWire[], room: number): ItemInstanceWire[] {
  const worth = (i: ItemInstanceWire) => (goodOf(i).glow ? 100 : 0) + TIER_META[goodOf(i).t.tier].rank;
  const best = new Set([...taken].sort((a, b) => worth(b) - worth(a)).slice(0, Math.max(0, room)));
  return taken.filter((i) => best.has(i));
}

// ── Warnings: the worst ones, and what is wrong with a thing itself ──
export const worst = (warn: readonly HubWarning[]): HubWarning[] => {
  const by = (k: HubWarning['kind']) => warn.filter((w) => w.kind === k).slice(0, 1);
  return [...by('swapped'), ...by('coins_down'), ...(by('nothing').length ? by('nothing') : by('much_more'))];
};
// The better one that lay there before, by the uid of what lies there now.
export function lesser({ they, warn }: HubTradeState): ReadonlyMap<string, ItemInstanceWire> {
  const out = new Map<string, ItemInstanceWire>();
  for (const w of warn) {
    if (w.kind !== 'swapped') continue;
    const now = they.items.find((i) => i.uid === w.uid);
    // (Only the best eight that were taken out are sent. Of others we know what they were.)
    const was = they.taken.find((i) => i.uid === w.was) ?? (now && { ...now, uid: w.was, quality: w.wasQuality, attrs: {} });
    if (was) out.set(w.uid, was);
  }
  return out;
}
