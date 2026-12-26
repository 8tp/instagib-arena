// The cars people park at the Drive-in and sell from (docs/hub.md, "Your car is your booth"),
// and what stands on the spots where nobody has parked. One CarPark for all Plazas, a lot
// for each.
//
// A car sells what its owner has in the Market, and the Market does the selling: here is
// only what everybody gets to see of it. Nothing is kept; a car is there while its owner is.
// Changes are gathered and go out a few times a second at most, only the cars that changed.
//
// No sockets and no clock of its own, so a test can run it (CarHost, `now`).
import { HUB, HUB_CARS, type HubCar, type HubForSale, type HubParkNo } from '../src/game/hub/protocol';
import type { Vec3 } from '../src/game/types';
import type { CornerPerson } from './hub-corner';
import { forSale, Stalls, type Taken } from './hub-places';
import type { MarketNews } from './market';

export type CarHost = {
  spots: () => readonly Vec3[] | undefined; // undefined: the map has nothing of a Drive-in yet
  who: (conn: string) => CornerPerson | null;
  find: (id: string) => CornerPerson | null; // by account, whichever Plaza they are in
  gate: (id: string) => boolean; // may they sell and buy
  car: (id: string) => string; // the one they have equipped
  sale: (id: string) => HubForSale[]; // everything they have on sale, newest first
  saleKey: (id: string) => string; // changes whenever that does. Cheap
  send: (conn: string, msg: object) => void;
  all: (plaza: string, msg: object, but?: string) => void;
  sold?: (id: string) => void; // this account, while its car stood here
};
type Parked = {
  place: number;
  conn: string;
  id: string;
  at: number;
  picked: string[]; // uids, in the owner's order
  stale: boolean; // to be put together again:
  things: HubForSale[]; // all of them, those on show first
  key: string;
  n: number; // of this list; another one for other things
  wire: HubCar;
  text: string;
  sent: string; // what everybody has
};
type Lot = {
  cars: Map<number, Parked>;
  off: Map<number, number>; // a car is just driving off: the spot is free from then on
  gone: Set<number>; // and nobody has been told yet
  stalls: Stalls;
  moved: boolean; // which spots or things are taken has changed
  looks: Map<string, { place: number; n: number }>; // who has the window of which car open, and which list
  sentAt: number;
  checked: number;
  filled: number;
};

const EVERY_MS = 250; // changes go out this often at most
const [EVERY_CHECK, EVERY_FILL] = [2_000, 15_000];
const SAYS: ReadonlySet<string> = new Set(['hub-park', 'hub-unpark', 'hub-show', 'hub-car-look']);

const uidsOf = (v: unknown): string[] | null =>
  Array.isArray(v) ? [...new Set(v.slice(0, 32).filter((u): u is string => typeof u === 'string' && u.length <= 40))].slice(0, HUB_CARS.show) : null;
// What the owner has picked, in that order; then the most expensive.
const inOrder = (things: readonly HubForSale[], picked: readonly string[]): HubForSale[] => {
  const first = picked.flatMap((uid) => things.find((t) => t.item.uid === uid) ?? []);
  return [...first, ...things.filter((t) => !first.includes(t)).sort((a, b) => b.price - a.price || b.id - a.id)];
};

export class CarPark {
  private lots = new Map<string, Lot>();
  private again = new Map<string, number>(); // by account: may not park before then

  constructor(private readonly host: CarHost) {}

  static takes(type: string): boolean {
    return SAYS.has(type);
  }

  // ── What somebody sees who arrives ────────────────────────────────────────
  lot(plaza: string, now: number): Lot {
    let l = this.lots.get(plaza);
    if (!l) {
      l = { cars: new Map(), off: new Map(), gone: new Set(), stalls: new Stalls(Math.min(HUB.stalls, this.host.spots()?.length ?? HUB.stalls)), moved: false, looks: new Map(), sentAt: 0, checked: now, filled: now };
      l.stalls.fill(now);
      this.lots.set(plaza, l);
    }
    return l;
  }
  all(plaza: string, now: number): object[] {
    const l = this.lot(plaza, now);
    return [{ type: 'hub-stalls', stalls: l.stalls.list }, { type: 'hub-cars', cars: [...l.cars.values()].map((c) => this.fresh(c).wire) }];
  }

  // ── Messages ──────────────────────────────────────────────────────────────
  take(conn: string, msg: Record<string, unknown>, now: number): void {
    const p = this.host.who(conn);
    if (!p) return;
    const l = this.lot(p.plaza, now);
    if (msg.type === 'hub-park') this.park(p, l, msg.place, uidsOf(msg.show), now);
    else if (msg.type === 'hub-unpark') this.drive(l, p, now);
    else if (msg.type === 'hub-show') this.show(l, conn, uidsOf(msg.show));
    else if (msg.type === 'hub-car-look') this.look(p, l, msg.place);
  }

  private near(p: CornerPerson, place: number): boolean {
    const s = this.host.spots()?.[place];
    return !!s && Math.hypot(s.x - p.pos.x, s.y - p.pos.y, s.z - p.pos.z) <= HUB_CARS.reach + HUB_CARS.slack;
  }
  private carBy(l: Lot, conn: string): Parked | undefined {
    return [...l.cars.values()].find((c) => c.conn === conn);
  }

  private park(p: CornerPerson, l: Lot, at: unknown, show: string[] | null, now: number): void {
    const place = at as number;
    if (!Number.isInteger(place) || !this.host.spots()?.[place] || place >= HUB.stalls) return;
    const mine = this.carBy(l, p.conn);
    if (mine?.place === place) return this.show(l, p.conn, show); // it stands there already
    const no = (why: HubParkNo['why']): void => this.host.send(p.conn, { type: 'hub-park-no', place, why });
    if (!p.id || !this.host.gate(p.id)) return no('gate');
    if (!this.near(p, place)) return no('far');
    if (l.cars.has(place) || l.off.has(place)) return no('taken');
    if (now < (this.again.get(p.id) ?? 0)) return no('fast');
    this.again.set(p.id, now + HUB_CARS.againMs);
    if (mine) this.off(l, mine, now);
    const wire: HubCar = { place, who: p.conn, car: '', show: [], sale: 0, at: now };
    l.cars.set(place, { place, conn: p.conn, id: p.id, at: now, picked: show ?? [], stale: true, things: [], key: '', n: 0, wire, text: '', sent: '' });
    l.moved = true;
    this.flush(p.plaza, l, now);
  }
  private show(l: Lot, conn: string, uids: string[] | null): void {
    const c = this.carBy(l, conn);
    if (!c || !uids) return;
    c.picked = uids;
    c.stale = true;
  }
  private look(p: CornerPerson, l: Lot, at: unknown): void {
    const c = typeof at === 'number' ? l.cars.get(at) : undefined;
    if (!c || !this.near(p, c.place)) return void l.looks.delete(p.conn);
    l.looks.set(p.conn, { place: c.place, n: -1 });
  }

  // ── Coming and going ──────────────────────────────────────────────────────
  // They have left the Plaza.
  leave(conn: string, plaza: string, now: number): void {
    const l = this.lots.get(plaza);
    if (!l) return;
    l.looks.delete(conn);
    this.drive(l, { conn, plaza }, now);
  }
  private drive(l: Lot, p: Pick<CornerPerson, 'conn' | 'plaza'>, now: number): void {
    const c = this.carBy(l, p.conn);
    if (!c) return;
    this.off(l, c, now);
    this.flush(p.plaza, l, now);
  }
  private off(l: Lot, c: Parked, now: number): void {
    l.cars.delete(c.place);
    l.off.set(c.place, now + HUB_CARS.offMs);
    l.gone.add(c.place);
    l.moved = true;
    for (const [conn, w] of l.looks) if (w.place === c.place) l.looks.delete(conn);
  }
  closed(plaza: string): void {
    this.lots.delete(plaza);
  }
  // Another car, perhaps: what they have equipped has changed.
  dressed(conn: string): void {
    for (const l of this.lots.values()) for (const c of l.cars.values()) if (c.conn === conn) c.stale = true;
  }
  // Whose car stands there.
  ownerAt(plaza: string, place: unknown): string | null {
    return this.lots.get(plaza)?.cars.get(place as number)?.conn ?? null;
  }
  nearCar(conn: string, place: number): boolean {
    const p = this.host.who(conn);
    return !!p && this.near(p, place);
  }

  // ── The Market ────────────────────────────────────────────────────────────
  market(n: MarketNews): void {
    for (const [plaza, l] of this.lots) {
      const c = [...l.cars.values()].find((x) => x.id === n.seller);
      if (c) c.stale = true;
      const stall = l.stalls.list.find((s) => s.id === n.listing.id);
      if (stall) l.moved = true;
      if (n.what !== 'sold') continue;
      // It flies from where it stands; what stands nowhere comes out of its owner's trunk.
      const place = (c?.things.slice(0, HUB_CARS.show).some((t) => t.id === n.listing.id) ? c : stall ?? c)?.place;
      if (place === undefined) continue;
      const [buyer, seller] = [this.host.find(n.buyer), this.host.find(n.seller)];
      const msg = { type: 'hub-sold', place, thing: forSale(n.listing), ...(buyer?.plaza === plaza && { to: buyer.conn }) };
      const owner = seller?.plaza === plaza ? seller.conn : undefined;
      this.host.all(plaza, msg, owner);
      if (owner) this.host.send(owner, { ...msg, got: n.got });
      if (c) this.host.sold?.(n.seller);
    }
  }

  // ── The timer ─────────────────────────────────────────────────────────────
  // Many times a second, and nearly always for nothing.
  tick(now: number): void {
    for (const [id, until] of this.again) if (now >= until) this.again.delete(id);
    for (const [plaza, l] of this.lots) {
      for (const [place, until] of l.off) if (now >= until) { l.off.delete(place); l.filled = 0; } // something stands there again
      if (now - l.checked >= EVERY_CHECK) {
        l.checked = now;
        // Whatever went past us: staff took a thing away, an account is gone.
        for (const c of l.cars.values()) if (this.host.saleKey(c.id) !== c.key) c.stale = true;
        l.moved = true;
      }
      if (now - l.filled >= EVERY_FILL) {
        l.filled = now;
        if (l.stalls.fill(now, this.taken(l))) this.stalls(plaza, l);
      }
      if (now - l.sentAt >= EVERY_MS) this.flush(plaza, l, now);
    }
  }

  private taken(l: Lot): Taken {
    return { places: new Set([...l.cars.keys(), ...l.off.keys()]), things: new Set([...l.cars.values()].flatMap((c) => c.things.slice(0, HUB_CARS.show).map((t) => t.id))) };
  }
  private stalls(plaza: string, l: Lot): void {
    this.host.all(plaza, { type: 'hub-stalls', stalls: l.stalls.list });
  }
  private fresh(c: Parked): Parked {
    if (!c.stale) return c;
    c.stale = false;
    c.key = this.host.saleKey(c.id);
    const was = JSON.stringify(c.things);
    c.things = inOrder(this.host.sale(c.id), c.picked);
    if (JSON.stringify(c.things) !== was) c.n += 1;
    c.wire = { ...c.wire, car: this.host.car(c.id), show: c.things.slice(0, HUB_CARS.show), sale: c.things.length };
    c.text = JSON.stringify(c.wire);
    return c;
  }
  // Everything that has changed since the last time. Nothing has, mostly.
  private flush(plaza: string, l: Lot, now: number): void {
    const cars = [...l.cars.values()].filter((c) => this.fresh(c).text !== c.sent);
    let any = false;
    if (cars.length > 0 || l.gone.size > 0) {
      this.host.all(plaza, { type: 'hub-cars', cars: cars.map((c) => c.wire), ...(l.gone.size > 0 && { gone: [...l.gone] }) });
      for (const c of cars) c.sent = c.text;
      l.gone.clear();
      l.moved = any = true;
    }
    if (l.moved) {
      l.moved = false;
      if (l.stalls.check(now, this.taken(l))) { this.stalls(plaza, l); any = true; }
    }
    for (const [conn, w] of l.looks) {
      const c = l.cars.get(w.place);
      if (!c || c.n === w.n) continue;
      w.n = c.n;
      this.host.send(conn, { type: 'hub-car-list', place: c.place, who: c.conn, things: c.things });
      any = true;
    }
    if (any) l.sentAt = now;
  }
}
