// The live trade in the Plaza (docs/hub.md). Two people, two halves, one offer number.
//
// The browser only ever says what it would like; what is offered, who is Ready and
// what is swapped is decided here. Every change of either half makes a new number and
// takes both Readys away. Both Ready: the halves are locked. Both Confirm the same,
// current number: one database step (trades.ts), with everything looked up again.
//
// No sockets and no clock of its own, so a test can run it (TradeHost, `now`).
import type { CardPayload } from '../src/game/types';
import { TIER_META, TRADE, type ItemInstanceWire, type Quality, type Tier } from '../src/game/items/types';
import { itemDef } from '../src/game/items/catalog';
import { HUB_PHRASES, HUB_TRADE, type HubServerMessage, type HubSide, type HubTradeEnd, type HubTradeNo, type HubWarning } from '../src/game/hub/protocol';
import { econState, getItemRow, toWire } from './economy';
import { priceFloor, suggestedPrice } from './market';
import { tradeCoinsLeft, tradeNow, tradeStopped, type TradeSide, type TradeStopped } from './trades';

export type Trader = { conn: string; id: string; name: string; admin: boolean; verified: boolean; card: CardPayload | null };
export type Swapped = { trade: number; sides: [TradeSide, TradeSide] };
export type TradeHost = {
  send: (conn: string, msg: HubServerMessage) => void;
  friends: (a: string, b: string) => boolean;
  blocked: (a: string, b: string) => boolean; // one of them has blocked the other
  busy: (conn: string) => void; // a trade began or ended for them
  swapped: (s: Swapped, now: number) => void;
};

type Half = {
  who: Trader;
  items: string[];
  coins: number;
  fresh: string[];
  coinsWere: number | null;
  coinsTop: number; // the most that has stood here in this trade
  taken: { item: ItemInstanceWire; worth: number }[]; // was in here and isn't now, newest last
  wished: Set<string>; // by the other one
  ready: boolean;
  confirmed: boolean;
  awakeAt: number;
  second: number; // their messages, counted by the second
  n: number;
  saidAt: number;
};
type Trade = { id: number; no: number; halves: [Half, Half]; readyFrom: number; lockedAt: number };
type No = HubTradeNo['why'];
type End = HubTradeEnd['why'];

const SAYS: ReadonlySet<string> = new Set(['hub-offer', 'hub-ready', 'hub-confirm', 'hub-wish', 'hub-say', 'hub-close']);
const PER_SECOND = 10; // a person dragging things about sends three or four
const SAY_MS = 700;
const REMEMBERED = 64; // taken-out things a half knows, for the warnings. HUB_TRADE.shadows of them are shown

// ── What things are worth ───────────────────────────────────────────────────
// Only for the warnings: what this kind sells for, or, never sold, a rough guess.
const FACTOR: Record<Quality, number> = { unusual: 12, professional: 4, killstreak: 2, strange: 2, festive: 1.5, founder: 20, admin: 20 };
const tierOf = (i: ItemInstanceWire): Tier => i.tier ?? itemDef(i.def)?.tier ?? 'common';
const better = (q: readonly Quality[]): number => q.reduce((n, x) => n * FACTOR[x], 1);
export function worthOf(i: ItemInstanceWire): number {
  return suggestedPrice(i.def, JSON.stringify(i.quality)) ?? Math.round(priceFloor(tierOf(i)) * better(i.quality));
}

export function warnings(give: { items: ItemInstanceWire[]; coins: number }, get: { items: ItemInstanceWire[]; coins: number; coinsTop?: number; taken: ItemInstanceWire[] }): HubWarning[] {
  const out: HubWarning[] = [];
  const gives = give.items.length > 0 || give.coins > 0;
  const gets = get.items.length > 0 || get.coins > 0;
  const worth = (s: { items: ItemInstanceWire[]; coins: number }): number => s.coins + s.items.reduce((n, i) => n + worthOf(i), 0);
  if (gives && !gets) out.push({ kind: 'nothing' });
  else if (gives) {
    const [a, b] = [worth(give), worth(get)];
    if (a >= b * HUB_TRADE.muchMore && a - b >= HUB_TRADE.muchMoreMin) out.push({ kind: 'much_more', give: a, get: b });
  }
  if (get.coinsTop && get.coinsTop > get.coins) out.push({ kind: 'coins_down', was: get.coinsTop, now: get.coins });
  for (const i of get.items) {
    const was = get.taken.filter((t) => t.def === i.def && (better(t.quality) > better(i.quality) || TIER_META[tierOf(t)].rank > TIER_META[tierOf(i)].rank)).at(-1);
    if (was) out.push({ kind: 'swapped', uid: i.uid, was: was.uid, quality: i.quality, wasQuality: was.quality });
  }
  return out;
}

// ── The trades ──────────────────────────────────────────────────────────────
// The most precious ones, in the order they went: worthless things moved in and out push nothing away.
function precious<T extends { worth: number }>(all: readonly T[], n: number): T[] {
  const keep = new Set([...all].sort((a, b) => b.worth - a.worth).slice(0, n));
  return all.filter((x) => keep.has(x));
}
const wires = (uids: readonly string[]): ItemInstanceWire[] => uids.flatMap((u) => { const r = getItemRow(u); return r ? [toWire(r)] : []; });
const mayOffer = (owner: string, uid: string): No | null => {
  const r = getItemRow(uid);
  return !r || r.owner_id !== owner || r.state !== 'owned' ? 'item_unavailable' : r.tradable ? null : 'item_bound';
};
const side = (h: Half): TradeSide => ({ id: h.who.id, items: h.items, credits: h.coins });
const empty = (t: Trade): boolean => t.halves.every((h) => h.items.length === 0 && h.coins === 0);

export class HubTrades {
  private byConn = new Map<string, Trade>();
  private seq = 0;

  constructor(private readonly host: TradeHost) {}

  // What may be said about a trade. These have a limit of their own (PER_SECOND), and are
  // told when they are over it; everything else has the one of the game server.
  static takes(type: string): boolean {
    return SAYS.has(type);
  }
  has(conn: string): boolean {
    return this.byConn.has(conn);
  }
  get size(): number {
    return this.byConn.size / 2;
  }

  open(a: Trader, b: Trader, now: number): boolean {
    if (a.conn === b.conn || !a.id || !b.id || a.id === b.id || this.has(a.conn) || this.has(b.conn)) return false;
    const half = (who: Trader): Half => ({
      who, items: [], coins: 0, fresh: [], coinsWere: null, coinsTop: 0, taken: [], wished: new Set(), ready: false, confirmed: false, awakeAt: now, second: 0, n: 0, saidAt: 0,
    });
    const t: Trade = { id: (this.seq += 1), no: 1, halves: [half(a), half(b)], readyFrom: now, lockedAt: 0 };
    for (const h of t.halves) this.byConn.set(h.who.conn, t);
    for (const h of t.halves) this.host.busy(h.who.conn);
    this.tell(t);
    return true;
  }

  awake(conn: string, now: number): void {
    const t = this.byConn.get(conn);
    if (t) this.sides(t, conn)[0].awakeAt = now;
  }

  // One message about their trade. Anything odd is refused or ignored, never fatal.
  take(conn: string, msg: Record<string, unknown>, now: number): void {
    const t = this.byConn.get(conn);
    if (!t || msg.id !== t.id) return; // about one that is over
    const [me] = this.sides(t, conn);
    const second = Math.floor(now / 1000);
    if (me.second !== second) [me.second, me.n] = [second, 0];
    me.n += 1;
    if (msg.type === 'hub-close') return this.end(conn, 'closed'); // that always works
    if (me.n > PER_SECOND) {
      if (me.n === PER_SECOND + 1) this.no(t, me, 'offer', 'too_fast');
      return;
    }
    me.awakeAt = now;
    if (msg.type === 'hub-offer') this.offer(t, me, msg, now);
    else if (msg.type === 'hub-ready') this.ready(t, me, msg, now);
    else if (msg.type === 'hub-confirm') this.confirm(t, me, msg, now);
    else if (msg.type === 'hub-wish') this.wish(t, me, msg);
    else if (msg.type === 'hub-say') this.say(t, me, msg, now);
  }

  private offer(t: Trade, me: Half, msg: Record<string, unknown>, now: number): void {
    const items = msg.items;
    const coins = msg.coins;
    if (!Array.isArray(items) || items.length > 64 || items.some((u) => typeof u !== 'string' || !u || u.length > 40) || new Set(items).size !== items.length
      || typeof coins !== 'number' || !Number.isInteger(coins) || coins < 0) return this.no(t, me, 'offer', 'bad_request');
    if (t.lockedAt) return this.no(t, me, 'offer', 'locked');
    if (items.length > TRADE.maxItemsPerSide) return this.no(t, me, 'offer', 'too_many_items', { need: TRADE.maxItemsPerSide });
    const next = items as string[];
    for (const uid of next) {
      const why = mayOffer(me.who.id, uid);
      if (why) return this.no(t, me, 'offer', why, { uid });
    }
    if (coins > 0 && coins !== me.coins) {
      const purse = econState(me.who.id).credits;
      if (coins > purse) return this.no(t, me, 'offer', 'insufficient', { need: coins });
      if (coins + this.other(t, me).coins > this.coinsMax(t, now)) return this.no(t, me, 'offer', 'daily_credits', { need: TRADE.maxCreditsPerDay });
    }
    if (coins === me.coins && next.length === me.items.length && next.every((u) => me.items.includes(u))) return this.tellOne(t, me); // the same again
    this.change(t, me, next, coins, now);
    this.tell(t);
  }

  // The only way a half changes.
  private change(t: Trade, me: Half, items: string[], coins: number, now: number): void {
    const gone = wires(me.items.filter((u) => !items.includes(u))).map((item) => ({ item, worth: worthOf(item) }));
    me.fresh = items.filter((u) => !me.items.includes(u));
    me.taken = precious([...me.taken.filter((t) => !items.includes(t.item.uid)), ...gone], REMEMBERED);
    me.coinsWere = coins === me.coins ? null : me.coins;
    me.coinsTop = Math.max(me.coinsTop, coins);
    me.items = items;
    me.coins = coins;
    for (const u of items) me.wished.delete(u);
    const them = this.other(t, me);
    them.fresh = [];
    them.coinsWere = null;
    this.renew(t, now);
  }
  private renew(t: Trade, now: number): void {
    t.no += 1;
    t.readyFrom = now + HUB_TRADE.waitMs;
    t.lockedAt = 0;
    for (const h of t.halves) h.ready = h.confirmed = false;
  }

  private ready(t: Trade, me: Half, msg: Record<string, unknown>, now: number): void {
    if (msg.on === false) { // always possible, whatever number they see
      if (t.lockedAt) this.renew(t, now);
      else if (me.ready) me.ready = false;
      else return;
      return this.tell(t);
    }
    if (msg.on !== true || me.ready) return;
    if (msg.no !== t.no) return this.no(t, me, 'ready', 'old');
    if (now < t.readyFrom) return this.no(t, me, 'ready', 'early');
    if (empty(t)) return this.no(t, me, 'ready', 'empty');
    if (this.clean(t, now)) return this.tell(t); // something in it is gone: not what they said Ready to
    me.ready = true;
    if (t.halves.every((h) => h.ready)) {
      const stopped = tradeStopped(side(t.halves[0]), side(t.halves[1]), now);
      if (stopped) return this.stop(t, 'ready', stopped, now);
      t.lockedAt = now;
    }
    this.tell(t);
  }

  private confirm(t: Trade, me: Half, msg: Record<string, unknown>, now: number): void {
    if (msg.no !== t.no || !t.lockedAt) return this.no(t, me, 'confirm', 'old');
    if (now < t.lockedAt + HUB_TRADE.lookMs) return this.no(t, me, 'confirm', 'early');
    if (me.confirmed) return;
    me.confirmed = true;
    if (!t.halves.every((h) => h.confirmed)) return this.tell(t);

    const [a, b] = t.halves;
    if (this.host.blocked(a.who.id, b.who.id)) return this.end(null, 'blocked', t);
    const sides: Swapped['sides'] = [side(a), side(b)];
    let done: ReturnType<typeof tradeNow>;
    try {
      done = tradeNow(sides[0], sides[1], now);
    } catch (err) {
      console.error('[plaza] a swap failed, nothing moved', err);
      done = { ok: false, error: 'failed', whose: '' };
    }
    if (!done.ok) return this.stop(t, 'swap', done, now);
    const wire: [ItemInstanceWire[], ItemInstanceWire[]] = [wires(a.items), wires(b.items)];
    this.close(t);
    t.halves.forEach((h, i) => {
      const o = t.halves[1 - i];
      this.host.send(h.who.conn, {
        type: 'hub-trade-end', id: t.id, why: 'done', by: 'server', trade: (done as { trade: number }).trade,
        gave: { items: wire[i], coins: h.coins }, got: { items: wire[1 - i], coins: o.coins }, coins: econState(h.who.id).credits,
      });
    });
    this.host.swapped({ trade: done.trade, sides }, now);
  }

  // Both had said yes, and it can't be done. Nothing has moved; back to the offers.
  private stop(t: Trade, what: 'ready' | 'swap', s: TradeStopped, now: number): void {
    if (!this.clean(t, now)) this.renew(t, now);
    for (const h of t.halves) this.no(t, h, what, s.error as No, { uid: s.uid, need: s.need, whose: s.whose ? (s.whose === h.who.id ? 'you' : 'they') : undefined }, true);
    this.tell(t);
  }

  // What was sold, listed or salvaged from another window meanwhile is taken out, and
  // coins that are not there any more. True: something was.
  private clean(t: Trade, now: number): boolean {
    let any = false;
    for (const h of t.halves) {
      const left = h.items.filter((u) => !mayOffer(h.who.id, u));
      const coins = Math.min(h.coins, h.coins && econState(h.who.id).credits);
      if (left.length === h.items.length && coins === h.coins) continue;
      any = true;
      this.change(t, h, left, coins, now);
    }
    return any;
  }

  private wish(t: Trade, me: Half, msg: Record<string, unknown>): void {
    const them = this.other(t, me);
    const uid = msg.uid;
    if (typeof uid !== 'string' || them.items.includes(uid)) return;
    if (msg.on === false) { if (!them.wished.delete(uid)) return; }
    else {
      if (them.wished.has(uid) || them.wished.size >= TRADE.maxItemsPerSide || mayOffer(them.who.id, uid)) return;
      them.wished.add(uid);
    }
    this.tell(t);
  }

  private say(t: Trade, me: Half, msg: Record<string, unknown>, now: number): void {
    const phrase = HUB_PHRASES.find((p) => p.id === msg.phrase)?.id;
    if (!phrase || now - me.saidAt < SAY_MS) return;
    me.saidAt = now;
    for (const h of t.halves) this.host.send(h.who.conn, { type: 'hub-trade-say', id: t.id, from: h === me ? 'you' : 'they', phrase });
  }

  // `conn`: who ended it. null: the server, and `t` says which.
  end(conn: string | null, why: Exclude<End, 'done'>, which?: Trade): void {
    const t = which ?? (conn ? this.byConn.get(conn) : undefined);
    if (!t) return;
    this.close(t);
    for (const h of t.halves) this.host.send(h.who.conn, { type: 'hub-trade-end', id: t.id, why, by: conn === null ? 'server' : h.who.conn === conn ? 'you' : 'they' });
  }
  // One of these two has just blocked the other.
  blocked(a: string, b: string): void {
    for (const t of new Set(this.byConn.values())) if (t.halves.every((h) => h.who.id === a || h.who.id === b)) this.end(null, 'blocked', t);
  }
  endAll(why: Exclude<End, 'done'>): void {
    for (const t of new Set(this.byConn.values())) this.end(null, why, t);
  }
  private close(t: Trade): void {
    for (const h of t.halves) this.byConn.delete(h.who.conn);
    for (const h of t.halves) this.host.busy(h.who.conn);
  }

  // Once a second.
  tick(now: number): void {
    for (const t of new Set(this.byConn.values())) {
      const asleep = t.halves.find((h) => now - h.awakeAt > HUB_TRADE.asleepMs);
      if (asleep) this.end(asleep.who.conn, 'asleep');
      else if (this.clean(t, now)) this.tell(t);
    }
  }

  // ── Telling them ──────────────────────────────────────────────────────────
  private sides(t: Trade, conn: string): [me: Half, them: Half] {
    const [a, b] = t.halves;
    return a.who.conn === conn ? [a, b] : [b, a];
  }
  private other(t: Trade, me: Half): Half {
    return t.halves[0] === me ? t.halves[1] : t.halves[0];
  }
  private coinsMax(t: Trade, now: number): number {
    return Math.min(...t.halves.map((h) => tradeCoinsLeft(h.who.id, now)));
  }
  private no(t: Trade, to: Half, what: HubTradeNo['what'], why: No, more: Pick<HubTradeNo, 'uid' | 'need' | 'whose'> = {}, tellsNext = false): void {
    this.host.send(to.who.conn, { type: 'hub-trade-no', id: t.id, what, why, ...more });
    if (!tellsNext) this.tellOne(t, to); // so that the screen shows what stands
  }
  private tell(t: Trade): void {
    for (const h of t.halves) this.tellOne(t, h);
  }
  private tellOne(t: Trade, me: Half): void {
    const them = this.other(t, me);
    const view = (h: Half): HubSide => ({
      items: wires(h.items), coins: h.coins, fresh: h.fresh, ...(h.coinsWere !== null && { coinsWere: h.coinsWere }), ...(h.coinsTop > h.coins && { coinsTop: h.coinsTop }),
      taken: precious(h.taken, HUB_TRADE.shadows).map((t) => t.item), wished: [...h.wished], ready: h.ready, confirmed: h.confirmed,
    });
    const [you, they] = [view(me), view(them)];
    const { conn, id, name, admin, verified, card } = them.who;
    this.host.send(me.who.conn, {
      type: 'hub-trade', id: t.id, no: t.no,
      with: { id: conn, name, admin, verified, friend: this.host.friends(me.who.id, id), card },
      you, they, readyFrom: t.readyFrom, locked: t.lockedAt > 0, confirmFrom: t.lockedAt ? t.lockedAt + HUB_TRADE.lookMs : 0,
      purse: econState(me.who.id).credits, coinsMax: this.coinsMax(t, Date.now()), warn: warnings(you, { ...they, taken: them.taken.map((t) => t.item) }),
    });
  }
}
