// What the Locker shows. The page only knows these shapes; whoever fills them
// in (the lab today, the shop and the player's items in the game) decides what
// is owned, what it costs and how a locked thing is earned.

import type { ItemSlot, Look, Tier } from '../game/items/types';
import type { RobotLook } from './look';

export type LockerTab = 'robot' | 'name' | 'card' | 'hat' | 'face' | 'back' | 'gun' | 'beam' | 'finisher' | 'spawn' | 'taunt' | 'intro' | 'parting' | 'car' | 'voice';

export type Part = ItemSlot | 'body' | 'trail' | 'mark' | 'nameFont' | 'announcer' | 'cardBorder' | 'cardFx' | 'emblem' | 'pin' | 'stat';

export type Thing = {
  key: string; // one owned copy, or the item itself
  part: Part;
  id: string;
  look?: Look; // how this copy looks, when it is more than its id
  name: string;
  tier: Tier;
  own: boolean;
  on: boolean; // equipped
  lock?: string; // how to get it, short: "Level 13"
  price?: number; // in coins, when it can be bought
  note?: string; // what is special about this copy: "Tracked 241"
  fresh?: boolean; // got it since the last visit
  keep?: boolean; // can be swapped, not taken off
  sell?: boolean; // may be sold on the market or traded
  copies?: number; // how many of these the player has
  salvage?: number; // what one copy gives back in coins; missing when it can't be turned in
  color?: string; // name colors
  ranks?: Ranks; // one that grows with what you do
  token?: string; // what the server puts on for it: a copy, or `def:<id>`
  spare?: string; // the copy that goes first when one is turned in
  sells?: string; // the copy that goes to the market or into a trade
  art?: string; // a picture, where the studio can't draw one
};

// `have` of these are reached; `next` is how to get the one after: "20 m/s".
export type Ranks = { list: readonly { name: string; color: string }[]; have: number; next?: string };

// stand: a thing on its slab. tall: a whole robot. bust: a robot's head in a
// color. sheet: a piece of a card. flat: words only. paint: a slab in the
// color itself. dot: a small one, no words. wide: one row for one thing that
// has ranks.
export type Shape = 'stand' | 'tall' | 'bust' | 'sheet' | 'flat' | 'paint' | 'dot' | 'wide';
export type Shelf = {
  id: string;
  label?: string; // shelves with a label are shown one at a time
  shape: Shape;
  things: readonly Thing[];
  asIs?: boolean; // keep this order
  box?: { id: string; name: string; price: number }; // the case these come from
};

export type LockerData = {
  name: string;
  nameFont?: string;
  nameColor: string;
  coins: number;
  you: RobotLook;
  shelves: Record<LockerTab, readonly Shelf[]>;
  market: boolean; // may this player use them yet?
  trades: boolean;
  news?: number; // new on the Top Shelf
  spares: Spares | null; // null: nothing to turn in
};

// Every second copy of something, without what is worn, listed or special.
export type Spares = { count: number; coins: number; tiers: readonly (readonly [Tier, number])[]; uids?: readonly string[] };

export const LIP: Record<Tier, string | null> = {
  common: null, uncommon: '#5f9e57', rare: '#3f7fd0', epic: '#a05ad0', legendary: '#ef9a1a', relic: '#dc4433', unobtainable: '#d64fb4',
};
export const TIER_WORD: Record<Tier, string> = {
  common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', legendary: 'Legendary', relic: 'Relic', unobtainable: 'Unobtainable',
};

const RANK: readonly Tier[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'relic', 'unobtainable'];
export const isPrecious = (t: Tier): boolean => RANK.indexOf(t) >= RANK.indexOf('epic');

// Worn, new, yours from the rarest down, then what can be bought from the
// cheapest up, then what has to be earned.
export function inOrder(things: readonly Thing[]): Thing[] {
  const group = (t: Thing) => (t.on ? 0 : t.own && t.fresh ? 1 : t.own ? 2 : t.price !== undefined ? 3 : 4);
  return things
    .map((t, i) => ({ t, i, g: group(t) }))
    .sort((a, b) => a.g - b.g || (a.g === 3 ? (a.t.price ?? 0) - (b.t.price ?? 0) : a.g === 4 ? 0 : RANK.indexOf(b.t.tier) - RANK.indexOf(a.t.tier)) || a.i - b.i)
    .map((x) => x.t);
}

const BODY_SLOTS: ReadonlySet<string> = new Set(['hat', 'face', 'back', 'dye', 'finish', 'mark']);

// Your robot with this on.
export function tryOn(you: RobotLook, t: Thing | null): RobotLook {
  if (!t) return you;
  if (t.part === 'body') return { ...you, body: t.id };
  if (!BODY_SLOTS.has(t.part)) return you;
  return { ...you, items: { ...you.items, [t.part]: t.look ?? { d: t.id } } };
}
