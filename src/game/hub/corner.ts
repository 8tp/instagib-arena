// The corner with the machines, as it is now: who sits where, whose light is on, the jackpots
// (docs/hub.md, "The corner"). The game feeds it; the game's window, the sounds and what is
// drawn there read `now` or listen with `on`. No React, no Three.js and no socket here.
import type { AABB, Vec3 } from '../types';
import { clearLine } from '../replay-camera';
import type { HubSeat } from './places';
import { HUB_CORNER, type HubClientMessage, type HubLast, type HubServerMessage, type HubSitNo, type HubWin } from './protocol';

export type Taken = { who: string; on: boolean }; // on: a round is being played
export type CornerNow = {
  open: boolean; // false: the shutters are down
  seats: ReadonlyMap<number, Taken>; // by their number in HubPlaces.seats; only those that are taken
  pots: Readonly<Record<string, number>>; // by HubSeat.game
  last: readonly HubLast[]; // the last large wins, the newest first: the board at the gate
  mine: number | null; // the seat you are on
};
export type CornerEvent =
  | { kind: 'sit' | 'up'; seat: number } // you
  | { kind: 'no'; no: HubSitNo }
  | { kind: 'win'; win: HubWin; yours: boolean }; // when the one who plays sees it
const SHUT: CornerNow = { open: false, seats: new Map(), pots: {}, last: [], mine: null };
const ANSWER = 1_500; // ms: until then the key does nothing more

export class HubCornerNow {
  now: CornerNow = SHUT;
  private all: CornerNow = SHUT; // as the server says it
  private shown = true;
  private post = (_: HubClientMessage): void => {};
  private me = '';
  private askedAt = -Infinity;
  private readonly seen = new Set<() => void>();
  private readonly told = new Set<(e: CornerEvent) => void>();

  // ── The connection ──
  plug(send: (m: HubClientMessage) => void, me: string): () => void {
    this.unplug();
    this.post = send;
    this.me = me;
    return () => { if (this.post === send) this.unplug(); };
  }
  unplug(): void {
    this.post = () => {};
    this.askedAt = -Infinity;
    this.set(SHUT);
  }
  // True: it was about this.
  hear(m: HubServerMessage): boolean {
    if (m.type === 'hub-sit-no') {
      this.askedAt = -Infinity;
      this.tell({ kind: 'no', no: m });
      return true;
    }
    if (m.type !== 'hub-corner') return false;
    if (m.open === undefined && !this.all.open) return true; // it is shut here: nothing gets out, whatever is on elsewhere
    const seats = m.open === undefined ? new Map(this.all.seats) : new Map<number, Taken>(); // (with `open` it is all of it)
    for (const s of m.seats ?? []) {
      if (s.who === null) seats.delete(s.seat);
      else seats.set(s.seat, { who: s.who, on: s.on === true });
    }
    this.set({ open: m.open ?? this.all.open, seats, pots: m.open === undefined ? { ...this.all.pots, ...m.pots } : m.pots ?? {}, last: m.last ?? (m.open === undefined ? this.all.last : []) });
    if (this.shown) for (const win of m.wins ?? []) this.tell({ kind: 'win', win, yours: win.who === this.me });
    return true;
  }
  // 'peer-left': the server says so too, a moment later.
  gone(id: string): void {
    const seat = seatOf(this.all, id);
    if (seat === null) return;
    const seats = new Map(this.all.seats);
    seats.delete(seat);
    this.set({ seats });
  }

  // The setting, or a build without it: then it is shut for you, and nothing is told of it.
  show(on: boolean): void {
    if (on === this.shown) return;
    if (!on) this.stand();
    this.shown = on;
    this.set({});
  }

  // ── You ──
  sit(seat: number, now = Date.now()): void {
    if (this.now.mine !== null || now - this.askedAt < ANSWER) return;
    this.askedAt = now;
    this.post({ type: 'hub-sit', seat });
  }
  stand(): void {
    if (this.now.mine !== null) this.post({ type: 'hub-stand' });
  }

  readonly on = (fn: (e: CornerEvent) => void): (() => void) => {
    this.told.add(fn);
    return () => void this.told.delete(fn);
  };
  readonly watch = (fn: () => void): (() => void) => {
    this.seen.add(fn);
    return () => void this.seen.delete(fn);
  };
  readonly get = (): CornerNow => this.now;
  private tell(e: CornerEvent): void {
    for (const fn of [...this.told]) fn(e);
  }
  private set(to: Partial<CornerNow>): void {
    const was = this.now.mine;
    this.all = { ...this.all, ...to };
    this.all.mine = this.me ? seatOf(this.all, this.me) : null;
    const next = (this.now = this.shown ? this.all : SHUT);
    for (const fn of [...this.seen]) fn();
    if (next.mine === was) return;
    if (was !== null) this.tell({ kind: 'up', seat: was });
    if (next.mine === null) return;
    this.askedAt = -Infinity;
    this.tell({ kind: 'sit', seat: next.mine });
  }
}
export const hubCorner = new HubCornerNow(); // the one you are in

export function seatOf(now: CornerNow, id: string): number | null {
  for (const [n, s] of now.seats) if (s.who === id) return n;
  return null;
}

// ── Which seat you mean ──────────────────────────────────────────────────────
const AHEAD = 0.75; // m from a seat to its machine: that's what one looks at
const REACH = HUB_CORNER.reach - 0.1;
const VIEW = 0.75; // rad off the middle, from the side
const BETTER = 0.3; // m: the one you mean already stays, until another is this much better

export function seatBefore(me: Vec3, yaw: number, seats: readonly HubSeat[], taken: ReadonlyMap<number, unknown>, boxes: readonly AABB[], was: number | null): number | null {
  let best: number | null = null;
  let least = Infinity;
  for (const [n, s] of seats.entries()) {
    const far = Math.hypot(s.x - me.x, s.z - me.z);
    if (taken.has(n) || far > REACH || Math.abs(s.y - me.y) > 0.6) continue;
    const x = s.x - Math.sin(s.yaw) * AHEAD - me.x, z = s.z - Math.cos(s.yaw) * AHEAD - me.z;
    const off = Math.acos(Math.max(-1, Math.min(1, (-Math.sin(yaw) * x - Math.cos(yaw) * z) / (Math.hypot(x, z) || 1))));
    if (off > VIEW * (n === was ? 1.3 : 1)) continue;
    const cost = far + off * 2 - (n === was ? BETTER : 0);
    if (cost >= least || !clearLine(boxes, { x: me.x, y: me.y + 1.6, z: me.z }, { x: s.x, y: s.y + 1.2, z: s.z })) continue;
    least = cost;
    best = n;
  }
  return best;
}
