// Direct trade offers (docs/economy.md §5). Offers are immutable; accept
// re-validates every item + credit and swaps atomically; offers expire after 48 h.

import { nameOf } from './gone';
import { sqlite } from './sqlite';
import { containsProfanity } from './profanity';
import { levelForXp } from '../src/game/progression';
import { TIER_META, TRADE, type ItemInstanceWire } from '../src/game/items/types';
import { addCredits, audit, econState, ensureOnboarded, getItemRow, itemEvent, q, tierOf, toWire, unequipUids } from './economy';
import { battleUsage } from './battle-rows';
import { countTrade } from './hub-marks';

export type TradeGate = { ok: true } | { ok: false; reason: 'guest' | 'level' | 'matches' | 'age'; need?: number };

// Both sides of a trade must be logged in, level ≥ 5, ≥ 10 recorded matches and
// an account ≥ 24 h old.
export function tradeGate(playerId: string, now = Date.now()): TradeGate {
  if (!playerId) return { ok: false, reason: 'guest' };
  const s = q(`SELECT total_xp, total_games FROM instagib_stats WHERE player_id = ?`).get(playerId) as { total_xp: number; total_games: number } | undefined;
  const u = q(`SELECT created_at FROM instagib_users WHERE id = ? AND is_guest = 0`).get(playerId) as { created_at: number } | undefined;
  if (!u) return { ok: false, reason: 'guest' };
  if (levelForXp(s?.total_xp ?? 0) < TRADE.minLevel) return { ok: false, reason: 'level', need: TRADE.minLevel };
  if ((s?.total_games ?? 0) < TRADE.minMatches) return { ok: false, reason: 'matches', need: TRADE.minMatches };
  if (now - u.created_at < TRADE.minAccountAgeMs) return { ok: false, reason: 'age', need: TRADE.minAccountAgeMs };
  return { ok: true };
}

type TradeRow = {
  id: number;
  from_id: string;
  to_id: string;
  give: string;
  get: string;
  give_credits: number;
  get_credits: number;
  note: string;
  state: string;
  created_at: number;
  resolved_at: number;
};

export type TradeWire = {
  id: number;
  fromId: string;
  from: string;
  toId: string;
  to: string;
  give: { items: ItemInstanceWire[]; credits: number }; // what the sender gives
  get: { items: ItemInstanceWire[]; credits: number }; // what the sender asks for
  note: string;
  state: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';
  createdAt: number;
  expiresAt: number;
  resolvedAt: number;
};

const uids = (s: string): string[] => {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
const itemsOf = (list: string[]): ItemInstanceWire[] => list.map((u) => getItemRow(u)).filter((r): r is NonNullable<typeof r> => !!r).map(toWire);

function wireTrade(t: TradeRow): TradeWire {
  return {
    id: t.id,
    fromId: t.from_id,
    from: nameOf(t.from_id),
    toId: t.to_id,
    to: nameOf(t.to_id),
    give: { items: itemsOf(uids(t.give)), credits: t.give_credits },
    get: { items: itemsOf(uids(t.get)), credits: t.get_credits },
    note: t.note,
    state: t.state as TradeWire['state'],
    createdAt: t.created_at,
    expiresAt: t.created_at + TRADE.expiryMs,
    resolvedAt: t.resolved_at,
  };
}

export function sweepExpiredTrades(now = Date.now()): number {
  return q(`UPDATE instagib_trades SET state = 'expired', resolved_at = ? WHERE state = 'pending' AND created_at <= ?`).run(now, now - TRADE.expiryMs).changes;
}

// Accepted trades in the trailing 24 h for one account, and what they count toward the
// allowance: the coins that moved, either way, and what came in in things (`gains`). A case
// battle is one trade, and counts what one side paid.
function dailyUsage(playerId: string, now: number): { trades: number; credits: number } {
  const r = q(
    `SELECT COUNT(*) AS n, COALESCE(SUM(give_credits + get_credits + CASE WHEN from_id = @id THEN from_gain ELSE to_gain END), 0) AS c FROM instagib_trades
      WHERE state = 'accepted' AND resolved_at >= @since AND (from_id = @id OR to_id = @id)`,
  ).get({ id: playerId, since: now - 24 * 3600_000 }) as { n: number; c: number };
  const battles = battleUsage(playerId, now - 24 * 3600_000);
  return { trades: r.n + battles.n, credits: r.c + battles.coins };
}

export type TradeResult<T = object> = ({ ok: true } & T) | { ok: false; error: string; need?: number; uid?: string };

export type OfferInput = { to: string; giveItems: unknown; giveCredits: unknown; getItems: unknown; getCredits: unknown; note?: unknown };

const cleanUids = (v: unknown): string[] | null => {
  if (v == null) return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || x.length > 40)) return null;
  return [...new Set(v as string[])];
};
const cleanCredits = (v: unknown): number | null => {
  if (v == null || v === '') return 0;
  return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= TRADE.maxCreditsPerDay ? (v as number) : null;
};

// Every item on a side must belong to that side, be `owned`, and be tradable.
function checkItems(owner: string, list: string[]): { ok: true } | { ok: false; error: string; uid: string } {
  for (const uid of list) {
    const r = getItemRow(uid);
    if (!r || r.owner_id !== owner || r.state !== 'owned') return { ok: false, error: 'item_unavailable', uid };
    if (!r.tradable) return { ok: false, error: 'item_bound', uid };
  }
  return { ok: true };
}

export function createOffer(fromId: string, o: OfferInput): TradeResult<{ trade: TradeWire }> {
  if (!fromId) return { ok: false, error: 'guest' };
  const give = cleanUids(o.giveItems);
  const get = cleanUids(o.getItems);
  const giveCredits = cleanCredits(o.giveCredits);
  const getCredits = cleanCredits(o.getCredits);
  if (!give || !get || giveCredits == null || getCredits == null) return { ok: false, error: 'bad_request' };
  if (give.length > TRADE.maxItemsPerSide || get.length > TRADE.maxItemsPerSide) return { ok: false, error: 'too_many_items', need: TRADE.maxItemsPerSide };
  if (give.length + get.length + giveCredits + getCredits === 0) return { ok: false, error: 'empty_offer' };
  const note = typeof o.note === 'string' ? o.note.trim().slice(0, TRADE.maxNote).trim() : '';
  if (note && containsProfanity(note)) return { ok: false, error: 'profanity' };
  const target = typeof o.to === 'string' ? (q(`SELECT id FROM instagib_users WHERE username_lower = ? AND is_guest = 0`).get(o.to.trim().toLowerCase()) as { id: string } | undefined) : undefined;
  if (!target) return { ok: false, error: 'no_player' };
  if (target.id === fromId) return { ok: false, error: 'self_trade' };
  return sqlite.transaction((): TradeResult<{ trade: TradeWire }> => {
    ensureOnboarded(fromId);
    ensureOnboarded(target.id);
    sweepExpiredTrades();
    const now = Date.now();
    const g1 = tradeGate(fromId, now);
    if (!g1.ok) return { ok: false, error: `gate_${g1.reason}`, need: g1.need };
    const g2 = tradeGate(target.id, now);
    if (!g2.ok) return { ok: false, error: `partner_gate_${g2.reason}`, need: g2.need };
    const c1 = checkItems(fromId, give);
    if (!c1.ok) return c1;
    const c2 = checkItems(target.id, get);
    if (!c2.ok) return { ok: false, error: 'partner_' + c2.error, uid: c2.uid };
    if (econState(fromId).credits < giveCredits) return { ok: false, error: 'insufficient', need: giveCredits };
    const pending = (q(`SELECT COUNT(*) AS n FROM instagib_trades WHERE from_id = ? AND state = 'pending'`).get(fromId) as { n: number }).n;
    if (pending >= 10) return { ok: false, error: 'too_many_pending', need: 10 };
    // Bound the recipient's inbox too (N senders × 10 each would be unbounded).
    const inbox = (q(`SELECT COUNT(*) AS n FROM instagib_trades WHERE to_id = ? AND state = 'pending'`).get(target.id) as { n: number }).n;
    if (inbox >= 40) return { ok: false, error: 'partner_inbox_full', need: 40 };
    const info = q(
      `INSERT INTO instagib_trades (from_id, to_id, give, get, give_credits, get_credits, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(fromId, target.id, JSON.stringify(give), JSON.stringify(get), giveCredits, getCredits, note, now);
    audit({ event: 'trade.offer', actorId: fromId, targetId: target.id, detail: { trade: Number(info.lastInsertRowid), give, get, giveCredits, getCredits } });
    return { ok: true, trade: wireTrade(q(`SELECT * FROM instagib_trades WHERE id = ?`).get(info.lastInsertRowid) as TradeRow) };
  })();
}

function loadPending(id: unknown): TradeRow | null {
  if (!Number.isInteger(id)) return null;
  sweepExpiredTrades();
  const t = q(`SELECT * FROM instagib_trades WHERE id = ?`).get(id) as TradeRow | undefined;
  return t ?? null;
}

// What a trade needs at the moment of the swap, looked up now: both gates, the day's
// limits, every owner, every coin. For an accepted offer and for a trade in the Plaza.
export type TradeSide = { id: string; items: string[]; credits: number };
export type TradeStopped = { ok: false; error: string; need?: number; uid?: string; whose: string }; // whose: the player it is about
// What comes in for each of the two in things, at what Salvage pays for their tier: over what
// goes out, and over the coins paid for it, which count already. So nobody gains more in a
// day than the allowance, however many accounts it comes from, and a fair swap costs nothing.
// One thing never counts more than all of it: an Unobtainable can be given to a friend, on a
// day without anything else.
const worthOf = (uid: string): number => { const r = getItemRow(uid); return r ? Math.min(TIER_META[tierOf(r)].salvage, TRADE.maxCreditsPerDay) : 0; };
const worth = (items: readonly string[]): number => items.reduce((n, uid) => n + worthOf(uid), 0);
export function gains(a: TradeSide, b: TradeSide): [a: number, b: number] {
  const more = worth(b.items) - worth(a.items);
  return [Math.max(0, more - a.credits), Math.max(0, -more - b.credits)];
}
export function tradeStopped(a: TradeSide, b: TradeSide, now = Date.now()): TradeStopped | null {
  const coins = a.credits + b.credits;
  const used = new Map<string, number>();
  for (const { id } of [a, b]) {
    const no = (error: string, need?: number): TradeStopped => ({ ok: false, error, need, whose: id });
    const g = tradeGate(id, now);
    if (!g.ok) return no(`gate_${g.reason}`, g.need);
    const u = dailyUsage(id, now);
    if (u.trades >= TRADE.maxTradesPerDay) return no('daily_trades', TRADE.maxTradesPerDay);
    if (coins > 0 && u.credits + coins > TRADE.maxCreditsPerDay) return no('daily_credits', TRADE.maxCreditsPerDay);
    used.set(id, u.credits);
  }
  for (const { id, items } of [a, b]) {
    const c = checkItems(id, items);
    if (!c.ok) return { ...c, whose: id };
  }
  const got = gains(a, b);
  for (const [i, { id }] of [a, b].entries()) {
    if (got[i] > 0 && used.get(id)! + coins + got[i] > TRADE.maxCreditsPerDay) return { ok: false, error: 'daily_credits', need: TRADE.maxCreditsPerDay, whose: id };
  }
  for (const { id, credits } of [a, b]) if (econState(id).credits < credits) return { ok: false, error: 'insufficient', need: credits, whose: id };
  return null;
}
// What is left of today's allowance: so many more coins may change hands in a trade of theirs.
export const tradeCoinsLeft = (playerId: string, now = Date.now()): number => Math.max(0, TRADE.maxCreditsPerDay - dailyUsage(playerId, now).credits);
export const tradesLeft = (playerId: string, now = Date.now()): number => Math.max(0, TRADE.maxTradesPerDay - dailyUsage(playerId, now).trades);

// Inside a transaction, and after `tradeStopped` found nothing. Should a step not take
// all the same, it throws, and the transaction takes everything back.
function swap(id: number, a: TradeSide, b: TradeSide, now: number): void {
  countTrade(a, b, now); // before the things' own history has this one
  const [from, to] = gains(a, b);
  const move = q(`UPDATE instagib_items SET owner_id = ?, origin = 'trade', updated_at = ? WHERE uid = ? AND owner_id = ? AND state = 'owned' AND tradable = 1`);
  const must = (took: boolean): void => { if (!took) throw new Error(`trade ${id}: a step did not take`); };
  for (const [giver, taker] of [[a, b], [b, a]]) {
    for (const uid of giver.items) {
      must(move.run(taker.id, now, uid, giver.id).changes === 1);
      itemEvent(uid, 'trade', giver.id, taker.id, { trade: id }, now);
    }
  }
  unequipUids(a.id, a.items);
  unequipUids(b.id, b.items);
  if (a.credits || b.credits) {
    must(addCredits(a.id, b.credits - a.credits));
    must(addCredits(b.id, a.credits - b.credits));
  }
  q(`UPDATE instagib_trades SET state = 'accepted', resolved_at = ?, from_gain = ?, to_gain = ? WHERE id = ?`).run(now, from, to, id);
}

export function acceptTrade(playerId: string, id: unknown): TradeResult<{ trade: TradeWire; credits: number }> {
  if (!playerId) return { ok: false, error: 'guest' };
  return sqlite.transaction((): TradeResult<{ trade: TradeWire; credits: number }> => {
    const t = loadPending(id);
    if (!t) return { ok: false, error: 'not_found' };
    if (t.state !== 'pending') return { ok: false, error: t.state === 'expired' ? 'expired' : 'not_pending' };
    if (t.to_id !== playerId) return { ok: false, error: 'not_recipient' };
    const now = Date.now();
    ensureOnboarded(playerId);
    const from: TradeSide = { id: t.from_id, items: uids(t.give), credits: t.give_credits };
    const to: TradeSide = { id: t.to_id, items: uids(t.get), credits: t.get_credits };
    const no = tradeStopped(from, to, now);
    if (no) {
      const mine = no.whose === playerId;
      if (no.uid) return { ok: false, error: 'offer_stale', uid: no.uid };
      if (no.error === 'insufficient') return mine ? { ok: false, error: 'insufficient', need: no.need } : { ok: false, error: 'offer_stale' };
      return { ok: false, error: `${mine ? '' : 'partner_'}${no.error}`, need: no.need };
    }
    swap(t.id, from, to, now);
    audit({ event: 'trade.accept', actorId: playerId, targetId: t.from_id, detail: { trade: t.id, give: from.items, get: to.items, giveCredits: t.give_credits, getCredits: t.get_credits } });
    return { ok: true, trade: wireTrade(q(`SELECT * FROM instagib_trades WHERE id = ?`).get(t.id) as TradeRow), credits: econState(playerId).credits };
  })();
}

// Both stand in the Plaza and have confirmed the same offer (hub-trade.ts): made and
// accepted in one step, so it is in their history and in the log like any other.
export function tradeNow(a: TradeSide, b: TradeSide, now = Date.now()): { ok: true; trade: number } | TradeStopped {
  const no = (error: string): TradeStopped => ({ ok: false, error, whose: a.id });
  if (!a.id || !b.id || a.id === b.id) return no('failed');
  for (const s of [a, b]) {
    if (s.items.length > TRADE.maxItemsPerSide || new Set(s.items).size !== s.items.length || cleanCredits(s.credits) !== s.credits) return no('failed');
  }
  if (a.items.length + b.items.length + a.credits + b.credits === 0) return no('empty');
  return sqlite.transaction((): { ok: true; trade: number } | TradeStopped => {
    ensureOnboarded(a.id);
    ensureOnboarded(b.id);
    const stopped = tradeStopped(a, b, now);
    if (stopped) return stopped;
    const id = Number(q(
      `INSERT INTO instagib_trades (from_id, to_id, give, get, give_credits, get_credits, note, created_at) VALUES (?, ?, ?, ?, ?, ?, '', ?)`,
    ).run(a.id, b.id, JSON.stringify(a.items), JSON.stringify(b.items), a.credits, b.credits, now).lastInsertRowid);
    swap(id, a, b, now);
    audit({ event: 'trade.accept', actorId: b.id, targetId: a.id, detail: { trade: id, give: a.items, get: b.items, giveCredits: a.credits, getCredits: b.credits, live: true } });
    return { ok: true, trade: id };
  })();
}

function resolveTrade(playerId: string, id: unknown, who: 'to' | 'from', state: 'declined' | 'cancelled'): TradeResult<{ trade: TradeWire }> {
  if (!playerId) return { ok: false, error: 'guest' };
  return sqlite.transaction((): TradeResult<{ trade: TradeWire }> => {
    const t = loadPending(id);
    if (!t) return { ok: false, error: 'not_found' };
    if (t.state !== 'pending') return { ok: false, error: t.state === 'expired' ? 'expired' : 'not_pending' };
    if ((who === 'to' ? t.to_id : t.from_id) !== playerId) return { ok: false, error: who === 'to' ? 'not_recipient' : 'not_sender' };
    q(`UPDATE instagib_trades SET state = ?, resolved_at = ? WHERE id = ?`).run(state, Date.now(), t.id);
    audit({ event: `trade.${state}`, actorId: playerId, targetId: who === 'to' ? t.from_id : t.to_id, detail: { trade: t.id } });
    return { ok: true, trade: wireTrade(q(`SELECT * FROM instagib_trades WHERE id = ?`).get(t.id) as TradeRow) };
  })();
}
export const declineTrade = (playerId: string, id: unknown) => resolveTrade(playerId, id, 'to', 'declined');
export const cancelTrade = (playerId: string, id: unknown) => resolveTrade(playerId, id, 'from', 'cancelled');

export function listTrades(playerId: string): { incoming: TradeWire[]; outgoing: TradeWire[]; history: TradeWire[]; gate: TradeGate } {
  sweepExpiredTrades();
  const rows = (sql: string, ...a: unknown[]) => (q(sql).all(...a) as TradeRow[]).map(wireTrade);
  return {
    incoming: rows(`SELECT * FROM instagib_trades WHERE to_id = ? AND state = 'pending' ORDER BY id DESC`, playerId),
    outgoing: rows(`SELECT * FROM instagib_trades WHERE from_id = ? AND state = 'pending' ORDER BY id DESC`, playerId),
    history: rows(`SELECT * FROM instagib_trades WHERE (from_id = ? OR to_id = ?) AND state != 'pending' ORDER BY id DESC LIMIT 30`, playerId, playerId),
    gate: tradeGate(playerId),
  };
}

let sweepTimer: NodeJS.Timeout | null = null;
// Expire stale offers every minute (also swept lazily on every trade call).
export function startTradeSweep(): void {
  if (sweepTimer) return;
  sweepTimer = setInterval(() => {
    try {
      sweepExpiredTrades();
    } catch (err) {
      console.error('[trades] sweep failed', err);
    }
  }, 60_000);
  sweepTimer.unref?.();
}
