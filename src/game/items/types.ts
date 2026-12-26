// Inventory & economy v3 — shared types (THREE-free; client + server).
// Spec: docs/economy.md. Nothing here may affect gameplay.

import { BUY_PRICE, CASE_COST, CASE_ODDS, CASE_PROMISES, ONBOARDING, QUALITY_ODDS, SALVAGE, VAULT_COST, VAULT_ODDS } from '../economy-numbers';
import type { LetterGo, LetterPic } from '../letters';

export { BUY_PRICE, CASE_COST, CASE_PROMISES, ONBOARDING, QUALITY_ODDS }; // all prices and odds: economy-numbers.ts

export type Tier = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'relic' | 'unobtainable';
export const TIERS: readonly Tier[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'relic', 'unobtainable'];

// `salvage`: what a spare one gives back.
export const TIER_META: Record<Tier, { label: string; color: string; salvage: number; rank: number }> = {
  common: { label: 'Common', color: '#b0b7c3', salvage: SALVAGE.common, rank: 0 },
  uncommon: { label: 'Uncommon', color: '#5ec46b', salvage: SALVAGE.uncommon, rank: 1 },
  rare: { label: 'Rare', color: '#4b8dff', salvage: SALVAGE.rare, rank: 2 },
  epic: { label: 'Epic', color: '#a855f7', salvage: SALVAGE.epic, rank: 3 },
  legendary: { label: 'Legendary', color: '#f59e0b', salvage: SALVAGE.legendary, rank: 4 },
  relic: { label: 'Relic', color: '#ef4444', salvage: SALVAGE.relic, rank: 5 },
  unobtainable: { label: 'Unobtainable', color: '#ff4fd8', salvage: SALVAGE.unobtainable, rank: 6 },
};

export type ItemSlot =
  | 'hat'
  | 'face'
  | 'back'
  | 'dye' // armour colour / animated body skin (src/game/dyes.ts)
  | 'finish' // railgun skin
  | 'beam' // rail colour
  | 'finisher' // kill effect / death animation
  | 'spawn'
  | 'emote'
  | 'card'
  | 'nameColor'
  | 'title'
  | 'cardBorder'
  | 'cardFx'
  | 'emblem'
  | 'nameFont'
  | 'body' // which robot you are (src/game/bodies.ts)
  | 'trail' // behind you at speed (src/game/earned-looks.ts)
  | 'mark' // what your frags left on the gun (same file)
  | 'intro' // how your play of the game opens (src/game/intros/)
  | 'parting' // what your kills put on the screen of whoever they hit (src/game/parting.ts)
  | 'car'; // your booth at the Drive-in (src/game/hub/cars.ts). Never in anybody's looks

export const ITEM_SLOTS: readonly ItemSlot[] = [
  'hat', 'face', 'back', 'dye', 'finish', 'beam', 'finisher', 'spawn', 'emote', 'card', 'nameColor', 'title',
  'cardBorder', 'cardFx', 'emblem', 'nameFont', 'body', 'trail', 'mark', 'intro', 'parting', 'car',
];
// Slots filled by what an account has reached (level, achievements), never by an
// item: nothing in them can be traded, sold or dropped.
export const ENTITLED_SLOTS: ReadonlySet<ItemSlot> = new Set<ItemSlot>(['card', 'title', 'cardBorder', 'cardFx', 'emblem', 'nameFont', 'body', 'trail', 'mark']);

// Internal quality ids are stable (they're stored in DB rows, listings, codes).
// Players see QUALITY_LABEL: 'unusual' → "Anomalous", 'strange' → "Tracked".
export type Quality = 'unusual' | 'strange' | 'festive' | 'killstreak' | 'professional' | 'founder' | 'admin';

export const QUALITY_LABEL: Record<Quality, string> = {
  unusual: 'Anomalous',
  strange: 'Tracked',
  festive: 'String Lights',
  killstreak: 'Hot Streak',
  professional: 'Blazing Streak',
  founder: 'Founder',
  admin: 'Staff',
};

// Per-instance attributes rolled at mint (or set by an admin).
export type ItemAttrs = {
  effect?: string; // Anomalous effect id (UNUSUAL_EFFECTS) — hats + emotes
  kills?: number; // Tracked counter (server-maintained)
  sheen?: string; // killstreak sheen colour id (KS_SHEENS)
  ksEffect?: string; // professional killstreak effect id (KS_EFFECTS)
  festive?: boolean;
  seed?: number; // pattern seed 0..999 (finishes)
  nameTag?: string;
  customName?: string; // admin one-off
  customDesc?: string;
  tint?: string; // admin one-off tint '#rrggbb'
};

// Which rolled/admin attributes mean anything on which slot — the admin editor
// only offers these, and the server drops the rest at mint (prepareAdminItem).
// Name tags and the admin one-off name/description apply to every slot.
export type SlotAttr = 'effect' | 'kills' | 'sheen' | 'ksEffect' | 'festive' | 'seed' | 'tint';
export const SLOT_ATTRS: Record<ItemSlot, readonly SlotAttr[]> = {
  hat: ['effect', 'festive', 'tint'],
  face: ['tint'],
  back: ['tint'],
  dye: [],
  finish: ['kills', 'sheen', 'ksEffect', 'festive', 'seed'],
  beam: ['kills'],
  finisher: ['kills'],
  spawn: [],
  emote: ['effect'],
  card: [],
  nameColor: [],
  title: [],
  cardBorder: [],
  cardFx: [],
  emblem: [],
  nameFont: [],
  body: [],
  trail: [],
  mark: [],
  intro: [],
  parting: [],
  car: [],
};
export const slotAllows = (slot: ItemSlot, attr: SlotAttr): boolean => SLOT_ATTRS[slot].includes(attr);

export type ItemOrigin = 'case' | 'shop' | 'spin' | 'code' | 'gift' | 'admin' | 'road' | 'challenge' | 'feat' | 'season' | 'founder' | 'title' | 'market' | 'trade' | 'legacy';
export type ItemState = 'owned' | 'listed' | 'traded' | 'salvaged' | 'revoked' | 'battle'; // battle: won, while the show goes on (server/battles.ts)

// An owned item as sent to its owner (and in market/trade views).
export type ItemInstanceWire = {
  uid: string;
  def: string;
  mint: number; // serial of this def ("#37")
  quality: Quality[];
  attrs: ItemAttrs;
  origin: ItemOrigin;
  tradable: boolean;
  state: ItemState;
  createdAt: number; // ms
  tier?: Tier; // admin one-offs may override the def tier
};

// What other players see of an equipped item (compact, in the room meta).
export type Look = {
  d: string; // def id
  e?: string; // unusual effect
  s?: string; // killstreak sheen
  k?: string; // professional killstreak effect
  f?: 1; // festive
  p?: number; // pattern seed
  t?: string; // admin tint
  r?: number; // rank of an earned look that grows (earned-looks.ts), 1..4
};
export type Loadout = Partial<Record<ItemSlot, Look>>;

export type CaseId = 'hat' | 'weapon' | 'accessory' | 'taunt' | 'vault';

export type CaseDef = {
  id: CaseId;
  name: string;
  blurb: string;
  cost: number; // credits
  slots: readonly ItemSlot[]; // pool = tradable case-droppable defs in these slots
  odds: Record<Tier, number>; // probabilities (sum 1); no case drops an Unobtainable
  premium?: boolean;
};

export const CASES: readonly CaseDef[] = [
  { id: 'hat', name: 'Hat Case', blurb: 'Hats, sometimes an Anomalous one.', cost: CASE_COST, slots: ['hat'], odds: CASE_ODDS },
  { id: 'weapon', name: 'Gun Case', blurb: 'Railgun finishes and rail beams. Tracked and Hot Streak variants.', cost: CASE_COST, slots: ['finish', 'beam'], odds: CASE_ODDS },
  { id: 'accessory', name: 'Gear Case', blurb: 'Face gear, backpacks, wings, capes, dyes and name colors.', cost: CASE_COST, slots: ['face', 'back', 'dye', 'nameColor'], odds: CASE_ODDS },
  { id: 'taunt', name: 'Moves Case', blurb: 'Emotes, finishers, spawn effects, intros and Parting Shots. Anomalous taunts drop here.', cost: CASE_COST, slots: ['emote', 'finisher', 'spawn', 'intro', 'parting'], odds: CASE_ODDS },
  {
    id: 'vault', name: 'Vault Case', blurb: 'Everything, weighted up.', cost: VAULT_COST, premium: true,
    slots: ['hat', 'face', 'back', 'dye', 'finish', 'beam', 'finisher', 'spawn', 'emote', 'intro', 'parting'],
    odds: VAULT_ODDS,
  },
];

// An account's opens so far, and how many since the last of each tier or better.
export type CaseLuck = { opens: number; epic: number; legendary: number; relic: number };
export const NO_LUCK: CaseLuck = { opens: 0, epic: 0, legendary: 0, relic: 0 };
// The next open, counted as the promise counts it: 1 = this one is certain.
export const luckLeft = (l: CaseLuck): { epic: number; legendary: number; relic: number } => ({
  epic: Math.max(1, CASE_PROMISES.epicWithin - l.epic),
  legendary: Math.max(1, CASE_PROMISES.legendaryWithin - l.legendary),
  relic: Math.max(1, CASE_PROMISES.relicWithin - l.relic),
});
export function luckAfter(l: CaseLuck, tier: Tier): CaseLuck {
  const r = TIER_META[tier].rank;
  const next = (n: number, t: Tier) => (r >= TIER_META[t].rank ? 0 : n + 1);
  return { opens: l.opens + 1, epic: next(l.epic, 'epic'), legendary: next(l.legendary, 'legendary'), relic: next(l.relic, 'relic') };
}
// The lowest tier the next open may give, if a promise is due.
export function promisedTier(l: CaseLuck): Tier | undefined {
  const n = luckLeft(l);
  return n.relic === 1 ? 'relic' : n.legendary === 1 ? 'legendary' : n.epic === 1 ? 'epic' : undefined;
}

// ── Seasons ──────────────────────────────────────────────────────────────────
// Every ItemDef belongs to a season. Cases only drop CURRENT_SEASON defs; when a
// new season starts the whole case pool rotates — older-season items stop
// dropping but stay owned, tradable and equippable (and keep their season tag).
// To start a season: add its SeasonDef, tag the new defs with `season: N`, and
// bump CURRENT_SEASON (client + server ship together). The ranked ladder moves with it.
// Ranked goes by the same seasons (server/ranked-season.ts): the first start of the server
// with a new one moves the ladder on.
export type SeasonDef = { id: number; name: string; title: string; startedAt: string; endsAt?: string };
export const SEASONS: readonly SeasonDef[] = [{ id: 0, name: 'Season 0', title: 'Origins', startedAt: '2026-09-28' }];
export const CURRENT_SEASON = 0;
export const seasonName = (id: number): string => SEASONS.find((s) => s.id === id)?.name ?? `Season ${id}`;

// ── Daily free case ──────────────────────────────────────────────────────────
// One free open of any STANDARD case (not the Vault) per UTC day per account —
// the same roll as a paid open (same odds + qualities). Separate from free rolls.
export const DAILY_CASE = { premiumAllowed: false } as const;
export const nextUtcMidnight = (now: number): number => {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
};
export const utcDayKey = (now: number): string => new Date(now).toISOString().slice(0, 10);

// Tracked rank ladder: the item's name prefix climbs with its kill count. The
// steps are those of the Coil Marks (earned-looks.ts).
export const STRANGE_RANKS: readonly { kills: number; name: string }[] = [
  { kills: 0, name: 'Tracked' },
  { kills: 10, name: 'Warm' },
  { kills: 100, name: 'Bright' },
  { kills: 500, name: 'Molten' }, // not "White-Hot": it stands next to Hot Streak
  { kills: 2500, name: 'Gold' },
];

export function strangeRank(kills: number): string {
  let name = STRANGE_RANKS[0].name;
  for (const r of STRANGE_RANKS) if (kills >= r.kills) name = r.name;
  return name;
}

// Anomalous (internal: unusual) effects (renderer: src/game/fx/unusuals.ts keys by `kind`). `taunt` = also valid on emotes.
// `drops: false` = never rolled (staff grants and items already owned keep it).
export const UNUSUAL_EFFECTS: readonly { id: string; name: string; kind: string; taunt?: boolean; drops?: false }[] = [
  { id: 'fx.embers', name: 'Searing Embers', kind: 'embers', taunt: true },
  { id: 'fx.orbit', name: 'Orbiting Energy', kind: 'orbit' },
  { id: 'fx.halo', name: 'Radiant Halo', kind: 'halo' },
  { id: 'fx.storm', name: 'Storm Cloud', kind: 'storm', taunt: true },
  { id: 'fx.aura', name: 'Sovereign Aura', kind: 'aura', drops: false }, // staff only
  { id: 'fx.plasma', name: 'Plasma Arcs', kind: 'plasma', taunt: true },
  { id: 'fx.prism', name: 'Prismatic', kind: 'prism', taunt: true },
  { id: 'fx.galaxy', name: 'Galaxy', kind: 'galaxy', taunt: true },
  { id: 'fx.ghostfire', name: 'Ghostfire', kind: 'ghostfire', taunt: true },
  { id: 'fx.hearts', name: 'Lovestruck', kind: 'hearts', taunt: true },
  { id: 'fx.binary', name: 'Overheating', kind: 'binary' },
  // v3 additions (renderers added by the VFX track)
  { id: 'fx.sunbeams', name: 'Skylight', kind: 'sunbeams', taunt: true },
  { id: 'fx.bubbles', name: 'Soda', kind: 'bubbles' },
  { id: 'fx.frostbite', name: 'Frostbite', kind: 'frostbite', taunt: true },
  { id: 'fx.voidrift', name: 'Void Rift', kind: 'voidrift', taunt: true },
  { id: 'fx.fireflies', name: 'Fireflies', kind: 'fireflies' },
  { id: 'fx.cosmic', name: 'Pocket Planet', kind: 'cosmic' },
  { id: 'fx.lightning', name: 'Thunderhead', kind: 'lightning', taunt: true },
  { id: 'fx.sakura', name: 'Sakura Drift', kind: 'sakura', taunt: true },
];

// Killstreak sheens + professional effects. Ids are stable (stored on items);
// the names are ours.
export const KS_SHEENS: readonly { id: string; name: string; color: string }[] = [
  { id: 'sheen.team', name: 'Arc Blue', color: '#5cc8ff' },
  { id: 'sheen.gold', name: 'Solar Gold', color: '#ffd24a' },
  { id: 'sheen.orange', name: 'Afterburn', color: '#ff8a1f' },
  { id: 'sheen.green', name: 'Radium', color: '#7dff5a' },
  { id: 'sheen.lime', name: 'Neon Mint', color: '#3bffb0' },
  { id: 'sheen.violet', name: 'Ultraviolet', color: '#b86bff' },
  { id: 'sheen.pink', name: 'Magenta Surge', color: '#ff5fcf' },
];

export const KS_EFFECTS: readonly { id: string; name: string; drops?: false }[] = [
  { id: 'ks.fire', name: 'Ember Crown' },
  { id: 'ks.cerebral', name: 'Neural Arc', drops: false },
  { id: 'ks.tornado', name: 'Vortex', drops: false },
  { id: 'ks.flames', name: 'Wildfire' },
  { id: 'ks.singularity', name: 'Gravity Well', drops: false },
  { id: 'ks.incinerator', name: 'Meltdown', drops: false },
  { id: 'ks.hypno', name: 'Mesmer Beam' },
];

// What a roll may hand out. The full tables above stay valid for owned items.
export const DROP_EFFECTS = UNUSUAL_EFFECTS.filter((e) => e.drops !== false);
export const DROP_KS_EFFECTS = KS_EFFECTS.filter((e) => e.drops !== false);

// Economy constants (docs/economy.md §4–6).
export const MARKET = {
  listingFeePct: 0.02,
  saleTaxPct: 0.1,
  floorMult: 1.5,
  minPrice: 5,
  maxPrice: 1_000_000,
  maxListings: 25,
} as const;

export const TRADE = {
  minLevel: 5,
  minMatches: 10,
  minAccountAgeMs: 24 * 3600_000,
  maxItemsPerSide: 8,
  maxNote: 80, // letters of its message
  maxTradesPerDay: 20,
  maxCreditsPerDay: 5000,
  expiryMs: 48 * 3600_000,
} as const;

export function qualityPrefix(q: readonly Quality[], attrs: ItemAttrs): string {
  const parts: string[] = [];
  if (q.includes('unusual')) parts.push(QUALITY_LABEL.unusual);
  if (q.includes('strange')) parts.push(strangeRank(attrs.kills ?? 0));
  if (q.includes('festive')) parts.push(QUALITY_LABEL.festive);
  if (q.includes('professional')) parts.push(QUALITY_LABEL.professional);
  else if (q.includes('killstreak')) parts.push(QUALITY_LABEL.killstreak);
  return parts.join(' ');
}

// ── Redeem codes + inbox (docs/economy.md §7b) ───────────────────────────────
// A reward bundle: what a code grants, or what an inbox gift carries.
export type RewardItemSpec = { def: string; quality?: Quality[]; attrs?: ItemAttrs; tier?: Tier; bound?: boolean };
export type RewardBundle = { credits?: number; rolls?: number; items?: RewardItemSpec[] };
export const REWARD_LIMITS = { credits: 1_000_000, rolls: 1000, items: 10 } as const;

export type InboxKind = 'gift' | 'code' | 'system';
export type InboxMessageWire = {
  id: number;
  kind: InboxKind;
  title: string;
  body: string;
  sender: string; // display name, e.g. "Instagib Staff"
  createdAt: number;
  readAt: number; // 0 = unread
  claimedAt: number; // 0 = attachments not yet claimed (or none)
  expiresAt: number; // 0 = never
  reward: RewardBundle; // attachments (preview before claiming; what was granted after)
  granted: ItemInstanceWire[]; // minted instances once claimed
  pic?: LetterPic;
  go?: LetterGo; // its button
};

// Admin view of a code.
export type RedeemCodeWire = {
  code: string;
  reward: RewardBundle;
  note: string;
  maxUses: number; // 0 = unlimited
  uses: number;
  expiresAt: number; // 0 = never
  minLevel: number;
  active: boolean;
  createdBy: string;
  createdAt: number;
};

export type RedeemResult =
  | { ok: true; code: string; granted: { credits: number; rolls: number; items: ItemInstanceWire[] }; credits: number; freeRolls: number; messageId: number }
  | { ok: false; error: 'guest' | 'bad_code' | 'not_found' | 'expired' | 'inactive' | 'used_up' | 'already_redeemed' | 'level' | 'too_many_attempts'; need?: number };
