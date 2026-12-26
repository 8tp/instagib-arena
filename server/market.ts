// Fixed-price market (docs/economy.md §4). Listing escrows the instance (state
// `listed`); a buy is ONE transaction: credits move, the 10% sale tax is burned,
// the owner flips, events + audit are written. All amounts are integers.

import { nameOf } from './gone';
import { sqlite } from './sqlite';
import {
  addCredits,
  audit,
  econState,
  ensureOnboarded,
  getItemRow,
  itemEvent,
  pluck,
  q,
  tierOf,
  toWire,
  unequipUids,
  type ItemRow,
} from './economy';
import { KS_EFFECTS, MARKET, TIER_META, UNUSUAL_EFFECTS, type ItemInstanceWire, type ItemSlot, type Tier, TIERS } from '../src/game/items/types';
import { tradeGate } from './trades';
import { ITEM_DEFS, itemDef } from '../src/game/items/catalog';

const PAGE_SIZE = 30;
// Anti-funnel caps (rolling 24 h). A buyer spends ≤ MARKET_DAILY_SPEND; a seller
// receives ≤ MARKET_DAILY_EARN (gross) no matter how many buyers — so N alt
// accounts can't pour credits into one main. Buyer and seller on the same
// network (hashed IP at list / buy time, addresses.ts) can't deal at all.
export const MARKET_DAILY_SPEND = 5000;
export const MARKET_DAILY_EARN = 10_000;

export const listingFee = (price: number): number => Math.max(1, Math.round(price * MARKET.listingFeePct));
export const saleTax = (price: number): number => Math.max(1, Math.ceil(price * MARKET.saleTaxPct));
export function priceFloor(tier: Tier): number {
  return Math.max(MARKET.minPrice, Math.ceil(TIER_META[tier].salvage * MARKET.floorMult));
}

export type ListingWire = {
  id: number;
  price: number;
  sellerId: string;
  seller: string;
  createdAt: number;
  item: ItemInstanceWire;
  tier: Tier;
  suggested: number | null;
};

type ListingRow = { id: number; uid: string; seller_id: string; price: number; created_at: number; state: string; buyer_id: string; sold_at: number; seller_net: string };

function wireListing(l: ListingRow, r: ItemRow): ListingWire {
  return {
    id: l.id,
    price: l.price,
    sellerId: l.seller_id,
    seller: nameOf(l.seller_id),
    createdAt: l.created_at,
    item: toWire(r),
    tier: tierOf(r),
    suggested: suggestedPrice(r.def, r.quality),
  };
}

// Median of the last 10 sales of the same def + same quality set (snapshotted on
// the listing row; an index range via idx_market_price_hist). Memoised per
// def+quality — browse asks for up to 30 per page — and dropped on each sale.
const suggestedCache = new Map<string, { v: number | null; at: number }>();
const SUGGESTED_TTL_MS = 5 * 60_000;
export function suggestedPrice(def: string, quality: string): number | null {
  const key = `${def}|${quality}`;
  const now = Date.now();
  const hit = suggestedCache.get(key);
  if (hit && now - hit.at < SUGGESTED_TTL_MS) return hit.v;
  const rows = q(
    `SELECT price FROM instagib_market WHERE def = ? AND quality = ? AND state = 'sold' ORDER BY sold_at DESC LIMIT 10`,
  ).all(def, quality) as { price: number }[];
  let v: number | null = null;
  if (rows.length > 0) {
    const p = rows.map((r) => r.price).sort((a, b) => a - b);
    const mid = p.length >> 1;
    v = p.length % 2 ? p[mid] : Math.round((p[mid - 1] + p[mid]) / 2);
  }
  if (suggestedCache.size > 5000) suggestedCache.clear();
  suggestedCache.set(key, { v, at: now });
  return v;
}

// The Market tells whoever listens what has just happened in it: the cars at the Drive-in
// (hub-cars.ts). After it is in the database, and nothing that goes wrong there can undo it.
export type MarketNews = { what: 'listed' | 'unlisted'; seller: string; listing: ListingWire } | { what: 'sold'; seller: string; buyer: string; listing: ListingWire; got: number };
const listening = new Set<(n: MarketNews) => void>();
export function onMarket(fn: (n: MarketNews) => void): () => void {
  listening.add(fn);
  return () => { listening.delete(fn); };
}
function tell(n: MarketNews): void {
  for (const fn of listening) {
    try {
      fn(n);
    } catch (err) {
      console.error('[market] a listener failed', err);
    }
  }
}

export type MarketResult<T = object> = ({ ok: true } & T) | { ok: false; error: string; need?: number };

export function listItem(playerId: string, uid: string, price: unknown, net = ''): MarketResult<{ listing: ListingWire; credits: number; fee: number }> {
  if (!playerId) return { ok: false, error: 'guest' };
  if (typeof uid !== 'string' || !Number.isInteger(price)) return { ok: false, error: 'bad_request' };
  const p = price as number;
  const done = sqlite.transaction((): MarketResult<{ listing: ListingWire; credits: number; fee: number }> => {
    ensureOnboarded(playerId);
    const g = tradeGate(playerId);
    if (!g.ok) return { ok: false, error: `gate_${g.reason}`, need: g.need };
    const r = getItemRow(uid);
    if (!r || r.owner_id !== playerId || r.state !== 'owned') return { ok: false, error: 'not_owned' };
    if (!r.tradable) return { ok: false, error: 'bound' };
    const floor = priceFloor(tierOf(r));
    if (p < floor) return { ok: false, error: 'below_floor', need: floor };
    if (p > MARKET.maxPrice) return { ok: false, error: 'above_max', need: MARKET.maxPrice };
    const active = (q(`SELECT COUNT(*) AS n FROM instagib_market WHERE seller_id = ? AND state = 'active'`).get(playerId) as { n: number }).n;
    if (active >= MARKET.maxListings) return { ok: false, error: 'too_many_listings', need: MARKET.maxListings };
    const fee = listingFee(p);
    if (econState(playerId).credits < fee) return { ok: false, error: 'insufficient_fee', need: fee };
    const now = Date.now();
    addCredits(playerId, -fee); // non-refundable
    q(`UPDATE instagib_items SET state = 'listed', updated_at = ? WHERE uid = ?`).run(now, uid);
    unequipUids(playerId, [uid]);
    const info = q(`INSERT INTO instagib_market (uid, seller_id, price, created_at, def, quality, seller_net) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      uid,
      playerId,
      p,
      now,
      r.def,
      r.quality,
      net,
    );
    itemEvent(uid, 'list', playerId, '', { price: p, fee, listing: info.lastInsertRowid }, now);
    audit({ event: 'market.list', actorId: playerId, targetId: uid, detail: { def: r.def, price: p, fee, listing: Number(info.lastInsertRowid) } });
    const l = q(`SELECT * FROM instagib_market WHERE id = ?`).get(info.lastInsertRowid) as ListingRow;
    return { ok: true, listing: wireListing(l, getItemRow(uid)!), credits: econState(playerId).credits, fee };
  })();
  if (done.ok) tell({ what: 'listed', seller: playerId, listing: done.listing });
  return done;
}

export function unlistItem(playerId: string, id: unknown): MarketResult<{ item: ItemInstanceWire }> {
  if (!playerId) return { ok: false, error: 'guest' };
  if (!Number.isInteger(id)) return { ok: false, error: 'bad_request' };
  let was: ListingWire | null = null;
  const done = sqlite.transaction((): MarketResult<{ item: ItemInstanceWire }> => {
    const l = q(`SELECT * FROM instagib_market WHERE id = ?`).get(id) as ListingRow | undefined;
    if (!l || l.state !== 'active') return { ok: false, error: 'not_active' };
    if (l.seller_id !== playerId) return { ok: false, error: 'not_yours' };
    was = listing(l.id);
    const now = Date.now();
    q(`UPDATE instagib_market SET state = 'cancelled', seller_net = '' WHERE id = ?`).run(l.id);
    q(`UPDATE instagib_items SET state = 'owned', updated_at = ? WHERE uid = ? AND state = 'listed'`).run(now, l.uid);
    itemEvent(l.uid, 'unlist', playerId, '', { listing: l.id }, now);
    audit({ event: 'market.unlist', actorId: playerId, targetId: l.uid, detail: { listing: l.id } });
    return { ok: true, item: toWire(getItemRow(l.uid)!) };
  })();
  if (done.ok && was) tell({ what: 'unlisted', seller: playerId, listing: was });
  return done;
}

export function buyListing(playerId: string, id: unknown, net = ''): MarketResult<{ item: ItemInstanceWire; price: number; credits: number }> {
  if (!playerId) return { ok: false, error: 'guest' };
  if (!Number.isInteger(id)) return { ok: false, error: 'bad_request' };
  let sold: MarketNews | null = null;
  const done = sqlite.transaction((): MarketResult<{ item: ItemInstanceWire; price: number; credits: number }> => {
    ensureOnboarded(playerId);
    const g = tradeGate(playerId);
    if (!g.ok) return { ok: false, error: `gate_${g.reason}`, need: g.need };
    const l = q(`SELECT * FROM instagib_market WHERE id = ?`).get(id) as ListingRow | undefined;
    if (!l || l.state !== 'active') return { ok: false, error: 'not_active' };
    if (l.seller_id === playerId) return { ok: false, error: 'own_listing' };
    const r = getItemRow(l.uid);
    if (!r || r.state !== 'listed' || r.owner_id !== l.seller_id) return { ok: false, error: 'not_active' };
    if (econState(playerId).credits < l.price) return { ok: false, error: 'insufficient', need: l.price };
    const now = Date.now();
    const spent = (q(`SELECT COALESCE(SUM(price), 0) AS n FROM instagib_market WHERE buyer_id = ? AND state = 'sold' AND sold_at >= ?`).get(playerId, now - 24 * 3600_000) as { n: number }).n;
    if (spent + l.price > MARKET_DAILY_SPEND) return { ok: false, error: 'daily_spend', need: Math.max(0, MARKET_DAILY_SPEND - spent) };
    if (net && l.seller_net && net === l.seller_net) return { ok: false, error: 'same_network' };
    const earned = (q(`SELECT COALESCE(SUM(price), 0) AS n FROM instagib_market WHERE seller_id = ? AND state = 'sold' AND sold_at >= ?`).get(l.seller_id, now - 24 * 3600_000) as { n: number }).n;
    if (earned + l.price > MARKET_DAILY_EARN) return { ok: false, error: 'seller_daily_cap' };
    const tax = saleTax(l.price);
    sold = { what: 'sold', seller: l.seller_id, buyer: playerId, listing: wireListing(l, r), got: l.price - tax };
    addCredits(playerId, -l.price);
    addCredits(l.seller_id, l.price - tax); // the tax is burned
    q(`UPDATE instagib_items SET owner_id = ?, state = 'owned', origin = 'market', updated_at = ? WHERE uid = ?`).run(playerId, now, l.uid);
    q(`UPDATE instagib_market SET state = 'sold', buyer_id = ?, sold_at = ?, seller_net = '' WHERE id = ?`).run(playerId, now, l.id);
    unequipUids(l.seller_id, [l.uid]);
    suggestedCache.delete(`${r.def}|${r.quality}`);
    suggestedCache.delete(`${r.def}|[]`);
    itemEvent(l.uid, 'sale', l.seller_id, playerId, { price: l.price, tax, listing: l.id }, now);
    audit({
      event: 'market.sale',
      actorId: playerId,
      targetId: l.seller_id,
      detail: { listing: l.id, uid: l.uid, def: r.def, price: l.price, tax },
    });
    return { ok: true, item: toWire(getItemRow(l.uid)!), price: l.price, credits: econState(playerId).credits };
  })();
  if (done.ok && sold) tell(sold);
  return done;
}

export type BrowseFilter = {
  slot?: string;
  tier?: string;
  quality?: string;
  effect?: string;
  q?: string;
  sort?: string;
  page?: number;
};

export function browse(f: BrowseFilter): { listings: ListingWire[]; page: number; pageSize: number; total: number } {
  const where: string[] = [`m.state = 'active'`];
  const args: unknown[] = [];
  const defIds = (pred: (d: (typeof ITEM_DEFS)[number]) => boolean): string[] => ITEM_DEFS.filter(pred).map((d) => d.id);
  if (f.slot) {
    const ids = defIds((d) => d.slot === (f.slot as ItemSlot));
    if (ids.length === 0) return { listings: [], page: 0, pageSize: PAGE_SIZE, total: 0 };
    where.push(`i.def IN (${ids.map(() => '?').join(',')})`);
    args.push(...ids);
  }
  if (f.tier && (TIERS as readonly string[]).includes(f.tier)) {
    const ids = defIds((d) => d.tier === f.tier);
    // Admin one-offs may override the def's tier (attrs.tier).
    where.push(`(COALESCE(json_extract(i.attrs, '$.tier'), '') = ? OR (json_extract(i.attrs, '$.tier') IS NULL AND i.def IN (${ids.map(() => '?').join(',') || "''"})))`);
    args.push(f.tier, ...ids);
  }
  if (f.quality) {
    where.push(`i.quality LIKE ?`);
    args.push(`%"${f.quality.replace(/[^a-z]/g, '')}"%`);
  }
  if (f.effect) {
    where.push(`json_extract(i.attrs, '$.effect') = ?`);
    args.push(f.effect);
  }
  if (f.q) {
    const needle = f.q.toLowerCase().slice(0, 40);
    // By the item's name, or by that of the effect on it.
    const any: [column: string, ids: string[]][] = [
      ['i.def', defIds((d) => d.name.toLowerCase().includes(needle) || d.id.includes(needle))],
      [`json_extract(i.attrs, '$.effect')`, UNUSUAL_EFFECTS.filter((e) => e.name.toLowerCase().includes(needle)).map((e) => e.id)],
      [`json_extract(i.attrs, '$.ksEffect')`, KS_EFFECTS.filter((e) => e.name.toLowerCase().includes(needle)).map((e) => e.id)],
    ];
    const hits = any.filter(([, ids]) => ids.length);
    if (!hits.length) return { listings: [], page: 0, pageSize: PAGE_SIZE, total: 0 };
    where.push(`(${hits.map(([column, ids]) => `${column} IN (${ids.map(() => '?').join(',')})`).join(' OR ')})`);
    args.push(...hits.flatMap(([, ids]) => ids));
  }
  const order = f.sort === 'price_asc' ? 'm.price ASC, m.id DESC' : f.sort === 'price_desc' ? 'm.price DESC, m.id DESC' : 'm.id DESC';
  const from = `FROM instagib_market m JOIN instagib_items i ON i.uid = m.uid WHERE ${where.join(' AND ')}`;
  const total = (sqlite.prepare(`SELECT COUNT(*) AS n ${from}`).get(...args) as { n: number }).n;
  const page = Math.max(0, Math.min(10_000, Math.floor(f.page ?? 0)));
  const rows = sqlite
    .prepare(`SELECT m.id AS mid FROM instagib_market m JOIN instagib_items i ON i.uid = m.uid WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`)
    .all(...args, PAGE_SIZE, page * PAGE_SIZE) as { mid: number }[];
  const listings: ListingWire[] = [];
  for (const { mid } of rows) {
    const l = q(`SELECT * FROM instagib_market WHERE id = ?`).get(mid) as ListingRow;
    const r = getItemRow(l.uid);
    if (r) listings.push(wireListing(l, r));
  }
  return { listings, page, pageSize: PAGE_SIZE, total };
}

// For the stalls in the Plaza: what is on sale, newest first, and any one of them in full.
export const onSale = (limit: number): { id: number; seller: string; def: string }[] =>
  q(`SELECT m.id, m.seller_id AS seller, i.def FROM instagib_market m JOIN instagib_items i ON i.uid = m.uid WHERE m.state = 'active' ORDER BY m.id DESC LIMIT ?`)
    .all(limit) as { id: number; seller: string; def: string }[];
export function listing(id: number): ListingWire | null {
  const l = q(`SELECT * FROM instagib_market WHERE id = ? AND state = 'active'`).get(id) as ListingRow | undefined;
  const r = l && getItemRow(l.uid);
  return l && r ? wireListing(l, r) : null;
}
// Everything one person has on sale, newest first. Nothing about who bought what.
export function saleOf(playerId: string): ListingWire[] {
  return (q(`SELECT * FROM instagib_market WHERE seller_id = ? AND state = 'active' ORDER BY id DESC`).all(playerId) as ListingRow[]).flatMap((l) => {
    const r = getItemRow(l.uid);
    return r ? [wireListing(l, r)] : [];
  });
}
// The same as numbers in one word: has anything changed?
export const saleKey = (playerId: string): string =>
  (pluck(`SELECT group_concat(id) FROM (SELECT id FROM instagib_market WHERE seller_id = ? AND state = 'active' ORDER BY id)`).get(playerId) as string | null) ?? '';
// How many different people have bought something of theirs. Two on the same network can't
// deal in the Market at all (buyListing), so second accounts at home don't count.
export const soldTo = (playerId: string): number =>
  playerId ? (pluck(`SELECT COUNT(DISTINCT buyer_id) FROM instagib_market WHERE seller_id = ? AND state = 'sold'`).get(playerId) as number) : 0;
export const lastSale = (uid: string): { price: number; at: number } | null =>
  (q(`SELECT price, sold_at AS at FROM instagib_market WHERE uid = ? AND state = 'sold' ORDER BY sold_at DESC LIMIT 1`).get(uid) as { price: number; at: number } | undefined) ?? null;

export function myListings(playerId: string): { listings: ListingWire[]; recentSales: { id: number; price: number; def: string; soldAt: number; buyer: string }[] } {
  const sold = q(
    `SELECT m.id, m.price, i.def, m.sold_at, m.buyer_id FROM instagib_market m JOIN instagib_items i ON i.uid = m.uid
      WHERE m.seller_id = ? AND m.state = 'sold' ORDER BY m.sold_at DESC LIMIT 20`,
  ).all(playerId) as { id: number; price: number; def: string; sold_at: number; buyer_id: string }[];
  return {
    listings: saleOf(playerId),
    recentSales: sold.map((s) => ({ id: s.id, price: s.price, def: s.def, soldAt: s.sold_at, buyer: nameOf(s.buyer_id) })),
  };
}

export function priceHistory(def: string): { def: string; known: boolean; sales: { price: number; soldAt: number; quality: string[] }[]; suggested: number | null; floor: number | null } {
  const d = itemDef(def);
  const rows = q(
    `SELECT price, sold_at, quality FROM instagib_market WHERE def = ? AND state = 'sold' ORDER BY sold_at DESC LIMIT 50`,
  ).all(def) as { price: number; sold_at: number; quality: string }[];
  const sales = rows.map((r) => {
    let quality: string[] = [];
    try {
      quality = JSON.parse(r.quality) as string[];
    } catch {
      /* corrupt row: show no quality */
    }
    return { price: r.price, soldAt: r.sold_at, quality };
  });
  // Suggested for the plain (no-quality) version of the def.
  return { def, known: !!d, sales, suggested: suggestedPrice(def, '[]'), floor: d ? priceFloor(d.tier) : null };
}
