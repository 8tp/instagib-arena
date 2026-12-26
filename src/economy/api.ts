import { apiFetch } from '../backend';
// Economy REST client (docs/economy.md §10–11) + the response shapes as the
// server (server/economy-routes.ts) sends them. With `?mockEconomy=1`
// (sticky for the tab) every call is answered by an in-memory mock (./mock.ts)
// that mirrors the same shapes, so the screens can be developed and
// screenshotted without a server.
import type { AchievementsResp } from '../game/achievements';
import type { ShelfResp } from '../game/top-shelf';
import type { CardNumbers } from '../game/card-stats';
import type { MeterView } from '../game/case-meter';
import type { MailCount } from '../game/letters';
import type { CardPayload } from '../game/types';
import { announceFeats } from '../profile/feat-bus';
import type { CaseDef, CaseId, CaseLuck, InboxMessageWire, ItemAttrs, ItemInstanceWire, ItemSlot, Loadout, Quality, RedeemCodeWire, RewardBundle, Tier } from '../game/items/types';

// slot → token: an instance uid, or `def:<id>` for a default / entitlement.
export type Equipped = Partial<Record<ItemSlot, string>>;

export type InventoryResp = {
  items: ItemInstanceWire[]; // owned + listed
  equipped: Equipped;
  looks: Loadout;
  credits: number;
  freeRolls: number;
  entitlements: string[]; // def ids equippable without an instance (cards, titles, defaults…)
  ranks?: Record<string, number>; // a look that grows → the rank reached (earned-looks.ts)
  shelf?: number; // things on the Top Shelf they have earned: how many they haven't looked at. Absent: none yet
  hallShut?: true; // the games hall is closed for them: nothing it gives is shown
};
export type EquipResp = { equipped: Equipped; looks: Loadout };
export type SalvageResp = { credits: number; gained: number; removed: string[] };

// GET /api/cases (public — guests too). `odds` are the EFFECTIVE tier odds
// (after empty-tier fallback) — show those; `nominalOdds` are the configured ones.
export type CaseInfo = Omit<CaseDef, 'odds'> & {
  odds: Record<Tier, number>;
  nominalOdds: Record<Tier, number>;
  pool: Record<Tier, number>; // defs per tier in this case
  qualityOdds: Partial<Record<'unusualHat' | 'unusualHatLegendaryPlus' | 'unusualEmote' | 'strange' | 'killstreak' | 'professional', number>>;
};
export type CasesResp = {
  cases: CaseInfo[];
  credits: number;
  freeRolls: number;
  dailyAvailable?: boolean; // the daily free standard-case open is ready (logged in only)
  nextDailyAt?: number; // ms — when it next is (0 = now)
  season?: { id: number; name: string };
  meter?: MeterView; // finished matches towards the next free case
  luck?: CaseLuck; // your opens so far, and since the last of each promised tier
};
export type BuyItemResp = { item: ItemInstanceWire; credits: number; price: number };
// Your own card: what you picked (`saved` = ever), the numbers to pick from,
// what can be pinned, and the card as others see it.
export type CardSheet = { prefs: { stats: string[]; pins: string[] }; saved: boolean; numbers: CardNumbers; feats: AchievementsResp; card: CardPayload | null };
// How an open is paid for: credits, a banked free roll, or today's daily free case.
export type CasePay = 'credits' | 'roll' | 'daily';
export type OpenCaseResp = { item: ItemInstanceWire; tier: Tier; credits: number; freeRolls: number; usedRoll: boolean; pay?: CasePay; nextDailyAt?: number; luck?: CaseLuck };

export type Listing = {
  id: number;
  price: number;
  sellerId: string;
  seller: string;
  createdAt: number;
  item: ItemInstanceWire;
  tier: Tier;
  suggested: number | null; // median of the last 10 sales of the same def + quality
};
export type MarketQuery = {
  slot?: ItemSlot | '';
  tier?: Tier | '';
  quality?: Quality | '';
  effect?: string;
  q?: string;
  sort?: 'newest' | 'price_asc' | 'price_desc';
  page?: number; // 0-based
};
export type MarketResp = { listings: Listing[]; page: number; pageSize: number; total: number };
export type HistoryResp = {
  def: string;
  known: boolean;
  sales: { price: number; soldAt: number; quality: string[] }[]; // newest first
  suggested: number | null;
  floor: number | null;
};
export type ListResp = { listing: Listing; credits: number; fee: number };
export type BuyResp = { item: ItemInstanceWire; price: number; credits: number };
export type MineResp = { listings: Listing[]; recentSales: { id: number; price: number; def: string; soldAt: number; buyer: string }[] };

// GET /api/hub/item/:uid: one thing in a trade, how often it changed hands and what it sold for.
export type HubItemResp = { made: number; trades: number; sales: number; last: { price: number; at: number } | null; usual: number | null };
export type TradeState = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';
// `give` = what the SENDER gives (the recipient receives it); `get` = what the
// sender asks for in return.
export type Trade = {
  id: number;
  fromId: string;
  from: string;
  toId: string;
  to: string;
  give: { items: ItemInstanceWire[]; credits: number };
  get: { items: ItemInstanceWire[]; credits: number };
  note: string;
  state: TradeState;
  createdAt: number;
  expiresAt: number;
  resolvedAt: number;
};
// The gate reports the first unmet requirement (level → matches → age).
export type TradeGate = { ok: true } | { ok: false; reason: 'guest' | 'level' | 'matches' | 'age'; need?: number };
export type TradesResp = { incoming: Trade[]; outgoing: Trade[]; history: Trade[]; gate: TradeGate };
export type OfferBody = { to: string; giveItems: string[]; giveCredits: number; getItems: string[]; getCredits: number; note?: string };
export type PlayerInvResp = { name: string; items: ItemInstanceWire[]; canTrade: boolean };

export type AdminInvResp = {
  player: string;
  id?: string;
  credits: number;
  freeRolls: number;
  equipped: Equipped;
  items: ItemInstanceWire[];
};
export type MintBody = {
  player: string;
  def: string; // catalog def (its art) — a one-off adds custom attrs / tier on top
  quality?: Quality[];
  attrs?: ItemAttrs; // customName / customDesc / tint / effect / kills / sheen / ksEffect / seed / wear / nameTag / festive
  tier?: Tier; // override the def's tier (incl. unobtainable)
  bound?: boolean;
  count?: number; // 1–25
};
export type ItemEvent = { id: number; uid: string; ts: number; kind: string; from: string; to: string; meta: unknown };
export type ItemHistoryResp = { item: ItemInstanceWire; owner: string; events: ItemEvent[] };

// Redeem codes + inbox (docs/economy.md §7b).
export type Granted = { credits: number; rolls: number; items: ItemInstanceWire[] };
export type InboxSummary = { unread: number; unclaimed: number } & MailCount;
export type InboxResp = InboxSummary & { messages: InboxMessageWire[] };
export type ClaimResp = { message: InboxMessageWire; granted: Granted; credits: number; freeRolls: number };
export type RedeemResp = { code: string; granted: Granted; credits: number; freeRolls: number; messageId: number };
export type CreateCodeBody = { code?: string; reward: RewardBundle; maxUses?: number; expiresAt?: number; minLevel?: number; note?: string };
export type Redemption = { player: string; at: number };
// Admin player lookup (the metrics players endpoint, trimmed to what a picker needs).
export type PlayerHit = { id: string; userName: string; level: number; lastSeen: number; admin?: boolean };

export type Res<T> = (T & { ok: true }) | { ok: false; status: number; reason?: string; error?: string; need?: number };

export function mockOn(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (new URLSearchParams(window.location.search).get('mockEconomy') === '1') {
      sessionStorage.setItem('ig-mock-economy', '1');
      return true;
    }
    return sessionStorage.getItem('ig-mock-economy') === '1';
  } catch {
    return false;
  }
}

async function real<T>(method: 'GET' | 'POST', url: string, body?: unknown): Promise<Res<T>> {
  try {
    const r = await apiFetch(url, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const d = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    announceFeats(d.feats); // equipping or opening something can earn one
    if (r.ok && d.ok !== false) return { ...d, ok: true } as unknown as Res<T>;
    const code = typeof d.error === 'string' ? d.error : typeof d.reason === 'string' ? d.reason : undefined;
    return { ok: false, status: r.status, reason: code, error: code, need: typeof d.need === 'number' ? d.need : undefined };
  } catch {
    return { ok: false, status: 0, reason: 'network' };
  }
}

const qs = (o: Record<string, string | number | undefined>): string => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

type Mock = typeof import('./mock');
let mockMod: Promise<Mock> | null = null;
const mock = async (): Promise<Mock> => {
  // A failed dynamic import (dev-server hiccup) must not stick: retry once.
  for (let attempt = 0; ; attempt++) {
    try {
      return await (mockMod ??= import('./mock'));
    } catch (err) {
      mockMod = null;
      if (attempt >= 2) throw err;
      await new Promise((r) => setTimeout(r, 400));
    }
  }
};

// One place that decides real vs mock, so every call site is a one-liner.
async function call<T>(method: 'GET' | 'POST', url: string, body: unknown, m: (mk: Mock) => Res<T> | Promise<Res<T>>): Promise<Res<T>> {
  if (mockOn()) return m(await mock());
  return real<T>(method, url, body);
}

export const econ = {
  inventory: () => call<InventoryResp>('GET', '/api/inventory', undefined, (m) => m.inventory()),
  // `token` = an owned instance uid, `def:<id>` (default / entitlement), or null (→ stock default).
  equip: (slot: ItemSlot, token: string | null) => call<EquipResp>('POST', '/api/inventory/equip', { slot, uid: token }, (m) => m.equip(slot, token)),
  salvage: (uids: string[]) => call<SalvageResp>('POST', '/api/inventory/salvage', { uids }, (m) => m.salvage(uids)),
  cases: () => call<CasesResp>('GET', '/api/cases', undefined, (m) => m.cases()),
  openCase: (caseId: CaseId, pay: CasePay) => call<OpenCaseResp>('POST', '/api/cases/open', { caseId, pay }, (m) => m.openCase(caseId, pay)),
  buyItem: (def: string) => call<BuyItemResp>('POST', '/api/items/buy', { def }, (m) => m.buyItem(def)),
  shelf: () => call<ShelfResp>('GET', '/api/shelf', undefined, (m) => m.shelf()),
  shelfSeen: () => call<object>('POST', '/api/shelf/seen', {}, (m) => m.shelfSeen()),
  shelfBuy: (id: string) => call<BuyItemResp>('POST', '/api/shelf/buy', { id }, (m) => m.shelfBuy(id)),
  card: () => call<CardSheet>('GET', '/api/card', undefined, (m) => m.card()),
  saveCard: (prefs: Partial<CardSheet['prefs']>) => call<{ prefs: CardSheet['prefs'] }>('POST', '/api/card', prefs, (m) => m.saveCard(prefs)),
  achievements: () => call<AchievementsResp>('GET', '/api/achievements', undefined, (m) => m.achievements()),
  playerCard: (name: string) => call<{ card: CardPayload }>('GET', `/api/players/${encodeURIComponent(name)}/card`, undefined, (m) => m.playerCard(name)),
  market: (q: MarketQuery) =>
    call<MarketResp>('GET', `/api/market${qs({ slot: q.slot, tier: q.tier, quality: q.quality, effect: q.effect, q: q.q, sort: q.sort, page: q.page })}`, undefined, (m) => m.market(q)),
  history: (def: string) => call<HistoryResp>('GET', `/api/market/history/${encodeURIComponent(def)}`, undefined, (m) => m.history(def)),
  list: (uid: string, price: number) => call<ListResp>('POST', '/api/market/list', { uid, price }, (m) => m.list(uid, price)),
  unlist: (id: Listing['id']) => call<{ item: ItemInstanceWire }>('POST', '/api/market/unlist', { id }, (m) => m.unlist(id)),
  buy: (id: Listing['id']) => call<BuyResp>('POST', '/api/market/buy', { id }, (m) => m.buy(id)),
  myListings: () => call<MineResp>('GET', '/api/market/mine', undefined, (m) => m.myListings()),
  trades: () => call<TradesResp>('GET', '/api/trades', undefined, (m) => m.trades()),
  offer: (b: OfferBody) => call<{ trade?: Trade }>('POST', '/api/trades/offer', b, (m) => m.offer(b)),
  tradeAct: (id: Trade['id'], act: 'accept' | 'decline' | 'cancel') => call<{ trade?: Trade }>('POST', `/api/trades/${id}/${act}`, {}, (m) => m.tradeAct(id, act)),
  hubItem: (uid: string) => call<HubItemResp>('GET', `/api/hub/item/${encodeURIComponent(uid)}`, undefined, () => ({ ok: false, status: 404 })),
  playerInventory: (name: string) => call<PlayerInvResp>('GET', `/api/players/${encodeURIComponent(name)}/inventory`, undefined, (m) => m.playerInventory(name)),
  // Inbox + redeem codes (logged-in players)
  inbox: () => call<InboxResp>('GET', '/api/inbox', undefined, (m) => m.inbox()),
  inboxSummary: () => call<InboxSummary>('GET', '/api/inbox?summary=1', undefined, (m) => m.inboxSummary()),
  inboxRead: (id: number | 'all') => call<object>('POST', `/api/inbox/${id}/read`, {}, (m) => m.inboxRead(id)),
  inboxClaim: (id: number) => call<ClaimResp>('POST', `/api/inbox/${id}/claim`, {}, (m) => m.inboxClaim(id)),
  redeem: (code: string) => call<RedeemResp>('POST', '/api/codes/redeem', { code }, (m) => m.redeem(code)),
  // Admin (session-only routes)
  adminInventory: (player: string, all = false) =>
    call<AdminInvResp>('GET', `/api/admin/inventory/${encodeURIComponent(player)}${all ? '?all=1' : ''}`, undefined, (m) => m.adminInventory(player, all)),
  adminMint: (b: MintBody) => call<{ items: ItemInstanceWire[] }>('POST', '/api/admin/items/mint', b, (m) => m.adminMint(b)),
  adminRevoke: (uid: string, reason?: string) => call<{ item: ItemInstanceWire }>('POST', '/api/admin/items/revoke', { uid, reason }, (m) => m.adminRevoke(uid)),
  adminGrant: (player: string, credits?: number, rolls?: number) =>
    call<{ credits: number; freeRolls: number; username?: string }>('POST', '/api/admin/economy/grant', { player, credits, rolls }, (m) => m.adminGrant(player, credits, rolls)),
  adminHistory: (uid: string) => call<ItemHistoryResp>('GET', `/api/admin/items/${uid}/history`, undefined, (m) => m.adminHistory(uid)),
  adminCodes: () => call<{ codes: RedeemCodeWire[] }>('GET', '/api/admin/codes', undefined, (m) => m.adminCodes()),
  adminCreateCode: (b: CreateCodeBody) => call<{ code: RedeemCodeWire }>('POST', '/api/admin/codes', b, (m) => m.adminCreateCode(b)),
  adminCodeActive: (code: string, active: boolean) =>
    call<{ code: RedeemCodeWire }>('POST', `/api/admin/codes/${encodeURIComponent(code)}/active`, { active }, (m) => m.adminCodeActive(code, active)),
  adminCodeRedemptions: (code: string) =>
    call<{ redemptions: Redemption[] }>('GET', `/api/admin/codes/${encodeURIComponent(code)}/redemptions`, undefined, (m) => m.adminCodeRedemptions(code)),
  adminValidateReward: (reward: RewardBundle) => call<object>('POST', '/api/admin/rewards/validate', { reward }, (m) => m.adminValidateReward(reward)),
  adminFindPlayers: (q: string) =>
    call<{ players: PlayerHit[] }>('GET', `/api/admin/metrics/players${qs({ sort: 'recent', limit: 8, q })}`, undefined, (m) => m.adminFindPlayers(q)),
};

// Where an error came from, for the codes that mean different things in
// different places (`not_found`, `level`, `expired`, `profanity`).
export type ReasonCtx = 'code' | 'inbox' | 'admin';

// Copy for an admin item-spec error (`item_<code>` inside a reward bundle, or
// the bare code from a direct mint). Null = not an item-spec error.
function itemSpecText(code: string): string | null {
  switch (code) {
    case 'unknown_def':
      return 'Unknown item. Pick one from the catalog.';
    case 'not_an_item':
      return 'Default items and unlocks (cards, titles) can’t be given.';
    case 'bad_effect':
      return 'Unknown Anomalous effect.';
    case 'bad_sheen':
      return 'Unknown Hot Streak sheen.';
    case 'bad_ksEffect':
      return 'Unknown Blazing Streak effect.';
    case 'bad_tint':
      return 'Tint must be a #rrggbb color.';
    case 'bad_tier':
      return 'Unknown tier.';
    case 'profanity_customName':
      return 'The custom name isn’t allowed. Keep it clean.';
    case 'profanity_customDesc':
      return 'The custom description isn’t allowed. Keep it clean.';
    case 'profanity_nameTag':
      return 'The name tag isn’t allowed. Keep it clean.';
    default:
      return null;
  }
}

// Human copy for the server's error codes.
export function reasonText(r: { status: number; reason?: string; error?: string; need?: number }, ctx?: ReasonCtx): string {
  const n = r.need != null ? r.need.toLocaleString() : '';
  const code = r.reason ?? r.error ?? '';
  // Codes whose meaning depends on the screen.
  if (ctx === 'code') {
    if (code === 'not_found') return 'No such code';
    if (code === 'level') return `From level ${r.need ?? '?'}`;
    if (code === 'expired') return 'This code ran out';
  }
  if (ctx === 'inbox') {
    if (code === 'not_found') return 'It’s gone';
    if (code === 'expired') return 'This gift ran out';
  }
  if (ctx === 'admin' && code === 'profanity') return 'The filter flagged that text. Reword it.';
  if (code.startsWith('item_')) {
    const t = itemSpecText(code.slice(5));
    if (t) return `Item: ${t}`;
  }
  const spec = itemSpecText(code);
  if (spec) return spec;
  switch (code) {
    // Redeem codes + inbox
    case 'already_redeemed':
      return 'You used this code already';
    case 'used_up':
      return 'This code is used up';
    case 'expired':
      return 'It ran out';
    case 'inactive':
      return 'This code is off';
    case 'bad_code':
      return 'Codes have 3 to 32 letters, numbers and dashes';
    case 'too_many_attempts':
      return 'Too many tries. Wait a few minutes';
    case 'claimed':
      return 'You have it already';
    case 'nothing':
      return 'Nothing in it';
    case 'stale_reward':
      return 'This gift can’t be given any more';
    case 'empty_reward':
      return 'A reward needs coins, free cases or at least one item.';
    case 'bad_credits':
      return 'Coins must be a whole number from 0 to 1,000,000.';
    case 'bad_rolls':
      return 'Free cases must be a whole number from 0 to 1,000.';
    case 'bad_items':
      return 'Up to 10 items per reward.';
    case 'code_taken':
      return 'That code already exists. Pick another.';
    case 'bad_max_uses':
      return 'Max uses must be 0 (unlimited) or a whole number.';
    case 'bad_expiry':
      return 'The expiry must be in the future.';
    case 'bad_min_level':
      return 'Min level must be a whole number from 0 to 1,000.';
    case 'no_title':
      return 'Give the message a title.';
    case 'bad_request':
      return 'That request was malformed.';
    case 'insufficient':
    case 'insufficient_fee':
      return 'Not enough coins';
    case 'daily_used':
      return 'The next free one is tomorrow';
    case 'empty_pool':
      return 'This case is empty right now';
    case 'daily_credits': // what comes in with trades, things too
      return `Over your ${n || '5,000'} a day. Things count, too`;
    case 'partner_daily_credits':
      return `Over their ${n || '5,000'} a day. Things count, too`;
    case 'partner_inbox_full':
      return 'They have too many offers waiting';
    case 'not_for_sale':
      return 'Only in cases';
    case 'no_rolls':
      return 'No free cases left';
    case 'roll_not_allowed':
      return 'The Vault costs coins';
    case 'not_active':
    case 'not_owned':
    case 'item_unavailable':
    case 'offer_stale':
      return 'It’s gone';
    case 'own_listing':
    case 'already_owned':
      return 'It’s yours';
    case 'not_earned':
      return 'Not earned yet';
    case 'below_floor':
      return `At least ${n} coins`;
    case 'above_max':
      return `At most ${n} coins`;
    case 'too_many_listings':
      return `At most ${n} on sale`;
    case 'bound':
    case 'item_bound':
      return 'This one stays with you';
    case 'not_salvageable':
      return 'This one stays with you';
    case 'too_many_items':
      return `At most ${n} on each side`;
    case 'empty_offer':
      return 'Nothing in it';
    case 'profanity':
      return 'Pick another message';
    case 'no_player':
    case 'not_found':
      return 'Nobody has that name';
    case 'same_network':
      return 'You two share a network';
    case 'seller_daily_cap':
      return 'Not today: they sold too much';
    case 'self_trade':
      return 'That’s you';
    case 'too_many_pending':
      return 'Too many offers waiting';
    case 'level':
    case 'gate_level':
      return `From level ${r.need ?? 5}`;
    case 'matches':
    case 'gate_matches':
      return `After ${r.need ?? 10} matches`;
    case 'age':
    case 'gate_age':
      return 'One day after you signed up';
    case 'gate_guest':
      return 'Sign in to trade';
    case 'guest':
      return 'Sign in first';
    case 'rate_limited':
      return 'Slow down';
    case 'network':
      return 'No connection';
    default:
  }
  if ((r.reason ?? '').startsWith('partner_')) return 'They can’t trade yet';
  if (r.status === 429) return 'Slow down';
  if (r.status === 401) return 'Sign in first';
  return 'That didn’t work';
}
