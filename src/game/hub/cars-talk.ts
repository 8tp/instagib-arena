// The cars people have parked and sell from, as this browser knows them (docs/hub.md, "Your
// car is your booth"): which stand where, the one whose window you have open, and what was sold
// just now. The connection feeds it; the screens and the lot read `now`. What is bought or put on
// sale goes through the Market (economy/api.ts). No React and no socket here.
import { DEFAULT_CAR } from './cars';
import { HUB_CARS, type HubCar, type HubClientMessage, type HubForSale, type HubParkNo, type HubServerMessage, type HubSold } from './protocol';

// The one switch: off, and nobody's car is drawn, no key does anything and no word is said of it.
export const BOOTHS = true;

export type CarsNow = {
  cars: ReadonlyMap<number, HubCar>; // by the spot
  mine: number | null; // the spot of your own
  look: { place: number; things: readonly HubForSale[] | null } | null; // the window that is open; null: they are on their way
};
export type CarsEvent =
  | { kind: 'parked'; car: HubCar } // just now, not one that stood there when you came
  | { kind: 'left'; car: HubCar }
  | { kind: 'sold'; sold: HubSold }
  | { kind: 'no'; no: HubParkNo };

const NONE: CarsNow = { cars: new Map(), mine: null, look: null };
const PICKS = 'igarena.booth'; // the three you picked, for the next time you park

export class HubCarsTalk {
  now: CarsNow = NONE;
  private me = '';
  private there = false; // the first list has come
  private post: (m: HubClientMessage) => void = () => {};
  private readonly seen = new Set<() => void>();
  private readonly told = new Set<(e: CarsEvent) => void>();

  // ── The connection ──
  plug(send: (m: HubClientMessage) => void, me: string): () => void {
    this.reset();
    this.post = send;
    this.me = me;
    return () => {
      if (this.post !== send) return;
      this.post = () => {};
      this.reset();
    };
  }
  private reset(): void {
    this.there = false;
    this.set(NONE);
  }
  // True: it was about this.
  hear(m: HubServerMessage): boolean {
    if (!BOOTHS) return m.type === 'hub-cars' || m.type === 'hub-sold';
    if (m.type === 'hub-cars') this.cars(m.cars, m.gone ?? []);
    else if (m.type === 'hub-car-list') {
      if (this.now.look?.place === m.place) this.set({ look: { place: m.place, things: m.things } });
    } else if (m.type === 'hub-park-no') this.tell({ kind: 'no', no: m });
    else if (m.type === 'hub-sold') this.tell({ kind: 'sold', sold: m });
    else return false;
    return true;
  }
  private cars(fresh: readonly HubCar[], gone: readonly number[]): void {
    const cars = new Map(this.there ? this.now.cars : []);
    const left = gone.flatMap((place) => cars.get(place) ?? []);
    for (const c of left) cars.delete(c.place);
    const parked = fresh.filter((c) => cars.get(c.place)?.at !== c.at);
    for (const c of fresh) cars.set(c.place, c);
    const mine = [...cars.values()].find((c) => c.who === this.me)?.place ?? null;
    const { look } = this.now;
    this.set({ cars, mine, ...(look && !cars.has(look.place) && { look: null }) });
    for (const car of left) this.tell({ kind: 'left', car });
    if (this.there) for (const car of parked) this.tell({ kind: 'parked', car });
    this.there = true;
  }

  // ── You ──
  park(place: number): void {
    this.post({ type: 'hub-park', place, show: this.picks() });
  }
  leave(): void {
    this.post({ type: 'hub-unpark' });
  }
  // Which three stand on it, in this order. The browser remembers them.
  show(uids: readonly string[]): void {
    const show = uids.slice(0, HUB_CARS.show);
    try { localStorage.setItem(PICKS, JSON.stringify(show)); } catch { /* private window: only for now */ }
    if (this.now.mine !== null) this.post({ type: 'hub-show', show });
  }
  picks(): string[] {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(PICKS) ?? '[]');
      return Array.isArray(v) ? v.filter((u): u is string => typeof u === 'string').slice(0, HUB_CARS.show) : [];
    } catch {
      return [];
    }
  }
  // The window of the car on that spot. Null: closed.
  open(place: number | null): void {
    if (place !== null && !this.now.cars.has(place)) return;
    if (place === (this.now.look?.place ?? null)) return;
    this.set({ look: place === null ? null : { place, things: null } });
    this.post({ type: 'hub-car-look', place });
  }

  // ── Who listens ──
  readonly on = (fn: (e: CarsEvent) => void): (() => void) => {
    this.told.add(fn);
    return () => void this.told.delete(fn);
  };
  readonly watch = (fn: () => void): (() => void) => {
    this.seen.add(fn);
    return () => void this.seen.delete(fn);
  };
  readonly get = (): CarsNow => this.now;
  private tell(e: CarsEvent): void {
    for (const fn of [...this.told]) fn(e);
  }
  private set(to: Partial<CarsNow>): void {
    this.now = { ...this.now, ...to };
    for (const fn of [...this.seen]) fn();
  }
}
export const carOf = (c: HubCar): string => c.car || DEFAULT_CAR;

export const hubCars = new HubCarsTalk(); // the one you are in
