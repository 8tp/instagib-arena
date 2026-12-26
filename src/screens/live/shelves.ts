// The Locker's shelves, from what the server says a player has: everything
// there is, whose it is, what it costs, and for what has to be earned how. No
// React and no 3D, so tests can read it.
import type { InventoryResp } from '../../economy/api';
import { effectName, instBaseName, instLook, instSlot, instTier, salvageValue } from '../../economy/display';
import { ALL_SLOTS } from '../../economy/slots';
import { ACHIEVEMENTS, achievementById, type AchievementWire } from '../../game/achievements';
import { ANNOUNCER_PACKS } from '../../game/announcer/packs';
import { BODIES, bodyOf } from '../../game/bodies';
import { ALL_COSMETICS, NAME_COLORS } from '../../game/cosmetics';
import { EARNED_RANKS, rankStep } from '../../game/earned-looks';
import { FREE_COLORS } from '../../game/free-colors';
import { DEFAULT_LOADOUT, ITEM_DEFS, itemDef, type ItemDef } from '../../game/items/catalog';
import { BUY_PRICE, CASES, CURRENT_SEASON, type CaseId, type ItemInstanceWire, type ItemSlot, type Loadout, type Quality } from '../../game/items/types';
import { statName } from '../../game/card-stats';
import { ON_SHELF, shelfThing } from '../../game/top-shelf';
import { CARD_SLOTS, cardOptions, howToGet, type CardSlot } from '../../profile/card-options';
import type { LockerData, LockerTab, Part, Shape, Shelf, Spares, Thing } from '../locker-data';

export type CardSide = {
  stats: readonly { key: string; label: string; value: string; on: boolean }[];
  pins: readonly string[];
  feats: readonly AchievementWire[];
};
export type Have = {
  name: string;
  color: string; // worn when there is no dye
  inv: InventoryResp;
  fresh?: ReadonlySet<string>; // copies not looked at yet
  voice?: string; // the announcer picked; missing: no Voice tab
  card?: CardSide | null; // null: not known (yet)
  market?: boolean;
};

const MANY = 100; // copies the server takes in one go
const NEXT_BADGES = 6; // not earned yet, the nearest first

/* ── Items ─────────────────────────────────────────────────────────────── */

// As the server prices them.
export const priceOf = (d: ItemDef | undefined): number | undefined =>
  d && !d.default && d.tradable && d.inCases && (d.season ?? 0) === CURRENT_SEASON && CASES.some((c) => c.slots.includes(d.slot)) ? BUY_PRICE[d.tier] : undefined;

const BY_FEAT = new Map<string, string>();
for (const a of ACHIEVEMENTS) for (const id of a.gives ?? []) if (!BY_FEAT.has(id)) BY_FEAT.set(id, a.id);
const SOURCE = new Map(ALL_COSMETICS.map((c) => [c.id, c.source]));

// How to get what can't be bought, in a few words. undefined: nobody can.
export function wayTo(id: string): string | undefined {
  // The hat for who was here first isn't shown to anybody else.
  if (ON_SHELF.has(id)) return shelfThing(id)?.stat === 'firstWave' ? undefined : 'On the Top Shelf';
  const feat = BY_FEAT.get(id);
  if (feat) return howToGet({ type: 'feat', feat });
  const s = SOURCE.get(id);
  return s && !['admin', 'default', 'case', 'credits', 'once'].includes(s.type) ? howToGet(s) : undefined;
}

const COMES_ONCE: readonly Quality[] = ['founder', 'admin'];
const canTurnIn = (i: ItemInstanceWire): boolean =>
  i.state === 'owned' && i.origin !== 'feat' && !ON_SHELF.has(i.def) && !i.quality.some((q) => COMES_ONCE.includes(q)) && instTier(i) !== 'unobtainable';
// Nothing on it that another copy hasn't got.
const isPlain = (i: ItemInstanceWire): boolean =>
  i.state === 'owned' && !i.quality.length && !i.tier && Object.entries(i.attrs).every(([k, v]) => k === 'seed' || v === undefined || v === null || v === false);

function noteOf(i: ItemInstanceWire): string | undefined {
  const { quality: q, attrs: a } = i;
  const out: string[] = [];
  if (q.includes('unusual')) out.push(effectName(a.effect) ?? 'Anomalous');
  if (q.includes('strange')) out.push(`Tracked ${(a.kills ?? 0).toLocaleString('en-US')}`);
  if (q.includes('professional')) out.push('Blazing Streak');
  else if (q.includes('killstreak')) out.push('Hot Streak');
  if (q.includes('festive')) out.push('Lights');
  if (q.includes('founder')) out.push('Founder');
  if (q.includes('admin')) out.push('Staff');
  return out.length ? out.join(', ') : undefined;
}

// One copy on its own: for sale, in an offer, in a gift.
export const thingOf = (i: ItemInstanceWire): Thing => ({
  key: i.uid, part: instSlot(i), id: i.def, look: instLook(i), name: instBaseName(i), tier: instTier(i), note: noteOf(i), own: true, on: false, token: i.uid,
});

const BARE: ReadonlySet<ItemSlot> = new Set<ItemSlot>(['hat', 'face', 'back', 'dye', 'trail', 'mark']); // their default is nothing at all

function wornToken(inv: InventoryResp, slot: ItemSlot): string {
  return inv.equipped[slot] ?? `def:${inv.looks[slot]?.d ?? DEFAULT_LOADOUT[slot]}`;
}

function itemThings(slot: ItemSlot, h: Have): Thing[] {
  const { inv } = h;
  const worn = wornToken(inv, slot);
  const has = new Set(inv.entitlements);
  const copies = new Map<string, ItemInstanceWire[]>();
  for (const i of inv.items) {
    if (instSlot(i) !== slot || (i.state !== 'owned' && i.state !== 'listed')) continue;
    const key = isPlain(i) ? i.def : i.uid;
    copies.set(key, [...(copies.get(key) ?? []), i]);
  }
  const mine = new Set(inv.items.map((i) => i.def));
  const out: Thing[] = [];
  for (const [key, all] of copies) {
    // The worn one first: it is the one that stays.
    const [first, ...rest] = [...all].sort((a, b) => Number(b.uid === worn) - Number(a.uid === worn) || Number(a.tradable) - Number(b.tradable) || a.createdAt - b.createdAt);
    const on = first.uid === worn;
    const base = { key, part: slot, id: first.def, look: instLook(first), name: instBaseName(first), tier: instTier(first), note: noteOf(first), keep: slot === 'dye' };
    if (first.state === 'listed') {
      out.push({ ...base, own: false, on: false, lock: 'On sale' });
      continue;
    }
    const spare = [...rest].reverse().find(canTurnIn) ?? (!on && canTurnIn(first) ? first : undefined);
    const sells = [...rest].reverse().find((i) => i.tradable) ?? (!on && first.tradable ? first : undefined);
    out.push({
      ...base, own: true, on, token: first.uid, copies: all.length, fresh: all.some((i) => h.fresh?.has(i.uid)), sell: !!sells, sells: sells?.uid,
      spare: spare?.uid, salvage: spare ? salvageValue(spare) : undefined,
    });
  }
  for (const d of ITEM_DEFS) {
    if (d.slot !== slot || mine.has(d.id) || (d.default && d.id === DEFAULT_LOADOUT[slot] && BARE.has(slot))) continue;
    const thing = { key: d.id, part: slot, id: d.id, name: d.name, tier: d.tier, on: worn === `def:${d.id}` } satisfies Partial<Thing>;
    if (d.default || has.has(d.id)) {
      out.push({ ...thing, own: true, token: `def:${d.id}`, keep: !!d.default || slot === 'dye' });
      continue;
    }
    const price = priceOf(d);
    const lock = price === undefined ? wayTo(d.id) : undefined;
    if (price !== undefined || lock) out.push({ ...thing, own: false, price, lock });
  }
  return out;
}

const caseFor = (slot: ItemSlot): Shelf['box'] => {
  const c = CASES.find((x) => !x.premium && x.slots.includes(slot));
  return c && { id: c.id satisfies CaseId, name: c.name, price: c.cost };
};

// Every second copy of something: one stays, and never what is worn or special.
function sparesOf(shelves: readonly Shelf[], inv: InventoryResp): Spares | null {
  const uids: string[] = [];
  const tiers = new Map<Thing['tier'], number>();
  let coins = 0;
  for (const t of shelves.flatMap((s) => s.things)) {
    if (!t.own || (t.copies ?? 1) < 2) continue;
    for (const i of inv.items) {
      if (i.def !== t.id || i.uid === t.token || !isPlain(i) || !canTurnIn(i) || uids.length >= MANY) continue;
      uids.push(i.uid);
      coins += salvageValue(i);
      tiers.set(instTier(i), (tiers.get(instTier(i)) ?? 0) + 1);
    }
  }
  return uids.length ? { count: uids.length, coins, tiers: [...tiers], uids } : null;
}

/* ── What you earn ─────────────────────────────────────────────────────── */

// One look with four ranks: the rank you have is the one you see, and the first
// one while you have none.
function grownThings(slot: 'trail' | 'mark', h: Have): Thing[] {
  return ITEM_DEFS.filter((d) => d.slot === slot && !d.default).map((d): Thing => {
    const list = EARNED_RANKS[d.id] ?? [];
    const have = Math.min(list.length, h.inv.ranks?.[d.id] ?? 0);
    const own = have > 0;
    const next = rankStep(d.id, have + 1)?.how;
    return {
      key: d.id, part: slot, id: d.id, look: { d: d.id, r: Math.max(1, have) }, name: d.name, tier: d.tier,
      own, on: own && wornToken(h.inv, slot) === `def:${d.id}`, token: own ? `def:${d.id}` : undefined, lock: own ? undefined : next, ranks: { list, have, next },
    };
  });
}

function robots(h: Have): Thing[] {
  const worn = bodyOf(h.inv.looks);
  const has = new Set(h.inv.entitlements);
  return BODIES.map((b): Thing => {
    const own = b.source.type === 'default' || has.has(b.id);
    return { key: b.id, part: 'body', id: b.id, name: b.name, tier: itemDef(b.id)?.tier ?? 'common', own, on: b.id === worn, keep: true, token: own ? `def:${b.id}` : undefined, lock: own ? undefined : howToGet(b.source) };
  });
}

/* ── Name and card ─────────────────────────────────────────────────────── */

const KEEPS: ReadonlySet<string> = new Set(['card', 'nameFont', 'nameColor']);
function cardThings(slot: CardSlot, h: Have): Thing[] {
  const worn = h.inv.looks[slot]?.d ?? DEFAULT_LOADOUT[slot];
  return cardOptions(slot, h.inv)
    .filter((o) => KEEPS.has(slot) || o.id !== DEFAULT_LOADOUT[slot])
    .map((o): Thing => ({
      key: o.id, part: slot, id: o.id, name: o.name, tier: itemDef(o.id)?.tier ?? 'common', own: o.owned, on: o.id === worn, keep: KEEPS.has(slot),
      token: o.token ?? undefined, price: o.price, lock: o.owned || o.price !== undefined ? undefined : o.how,
      color: slot === 'nameColor' ? NAME_COLORS.find((c) => c.id === o.id)?.color : undefined,
    }));
}

function badges({ pins, feats }: CardSide): Thing[] {
  const thing = (f: AchievementWire): Thing | null => {
    const a = achievementById(f.id);
    if (!a) return null;
    return { key: `pin:${a.id}`, part: 'pin', id: a.id, name: a.name, tier: 'common', own: !!f.at, on: pins.includes(a.id), lock: f.at ? undefined : a.how };
  };
  const near = (f: AchievementWire) => f.have / (achievementById(f.id)?.goal || 1);
  return [
    ...feats.filter((f) => f.at).sort((x, y) => (y.at ?? 0) - (x.at ?? 0)),
    ...feats.filter((f) => !f.at && !achievementById(f.id)?.hidden).sort((x, y) => near(y) - near(x)).slice(0, NEXT_BADGES),
  ].map(thing).filter((t): t is Thing => !!t);
}

/* ── All of it ─────────────────────────────────────────────────────────── */

const CARD_PARTS = ['card', 'cardBorder', 'cardFx', 'emblem', 'title'] as const;
const CARD_SHAPE: Partial<Record<CardSlot, Shape>> = { title: 'flat' };

export function lockerFrom(h: Have): LockerData {
  const { inv } = h;
  const items = (slot: ItemSlot, more: Partial<Shelf> = {}): Shelf => ({ id: slot, shape: 'stand', things: itemThings(slot, h), box: caseFor(slot), ...more });
  const dyes = itemThings('dye', h);
  const free = new Map(FREE_COLORS.map((c) => [c.id, c.hex]));
  const bare = !inv.looks.dye || inv.looks.dye.d === DEFAULT_LOADOUT.dye; // the color of their name: one of the ten
  const shelves: Record<LockerTab, readonly Shelf[]> = {
    robot: [
      { id: 'body', shape: 'tall', asIs: true, things: robots(h) },
      { id: 'color', shape: 'dot', asIs: true, things: dyes.filter((t) => free.has(t.id)).map((t) => ({ ...t, color: free.get(t.id), on: t.on || (bare && free.get(t.id) === h.color) })) },
      { id: 'dye', shape: 'bust', things: dyes.filter((t) => !free.has(t.id)) },
    ],
    name: [
      { id: 'nameFont', shape: 'flat', asIs: true, things: cardThings('nameFont', h) },
      { id: 'nameColor', shape: 'paint', asIs: true, things: cardThings('nameColor', h) },
    ],
    card: [
      ...CARD_PARTS.map((slot): Shelf => ({ id: slot, label: CARD_SLOTS.find((s) => s.slot === slot)?.label ?? slot, shape: CARD_SHAPE[slot] ?? 'sheet', things: cardThings(slot, h) })),
      ...(h.card ? [
        { id: 'pin', label: 'Badges', shape: 'sheet', asIs: true, things: badges(h.card) } satisfies Shelf,
        { id: 'stat', label: 'Numbers', shape: 'flat', asIs: true, things: h.card.stats.map((s): Thing => ({ key: `stat:${s.key}`, part: 'stat', id: s.key, name: statName(s.label), tier: 'common', own: true, on: s.on, note: s.value })) } satisfies Shelf,
      ] : []),
    ],
    hat: [items('hat')],
    face: [items('face')],
    back: [items('back')],
    gun: [{ id: 'mark', shape: 'wide', things: grownThings('mark', h) }, items('finish')],
    beam: [items('beam')],
    finisher: [items('finisher')],
    spawn: [{ id: 'trail', shape: 'wide', things: grownThings('trail', h) }, items('spawn')],
    taunt: [items('emote')],
    intro: [items('intro')],
    parting: [items('parting')],
    car: [items('car')],
    voice: h.voice === undefined ? [] : [{ id: 'announcer', shape: 'flat', asIs: true, things: ANNOUNCER_PACKS.map((p): Thing => ({ key: `voice:${p.id}`, part: 'announcer', id: p.id, name: p.name, tier: 'common', own: true, on: p.id === h.voice, keep: true })) }],
  };
  return {
    name: h.name,
    nameFont: inv.looks.nameFont?.d,
    nameColor: NAME_COLORS.find((c) => c.id === inv.looks.nameColor?.d)?.color ?? NAME_COLORS[0].color,
    coins: inv.credits,
    you: { color: h.color, who: h.name, body: bodyOf(inv.looks), items: inv.looks },
    shelves,
    market: !!h.market || inv.shelf !== undefined, // what they have earned stands there, whether they may trade yet or not
    news: inv.shelf,
    trades: !!h.market,
    spares: sparesOf(Object.values(shelves).flat(), inv),
  };
}

// Where each slot of the inventory is in the Locker (tests/locker-slots.test.ts).
export const SLOTS_SHOWN: ReadonlySet<Part> = new Set<Part>([...ALL_SLOTS, ...CARD_PARTS, 'nameFont']);

// What is worn after one thing was put on, before the server has answered.
export function withOn(inv: InventoryResp, t: Thing, token: string | null): InventoryResp {
  const slot = t.part as ItemSlot;
  const looks: Loadout = { ...inv.looks };
  if (token) looks[slot] = t.look ?? { d: t.id };
  else delete looks[slot];
  return { ...inv, looks, equipped: { ...inv.equipped, [slot]: token ?? `def:${DEFAULT_LOADOUT[slot]}` } };
}
