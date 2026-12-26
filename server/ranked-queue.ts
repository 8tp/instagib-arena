// Who is looking for a ranked duel, and the ten seconds in which both say Ready. One
// place per account, whatever it does meanwhile. No sockets and no rooms: the game
// server hands those in (QueueHost), so a test can run it by its own clock.
import { randomBytes } from 'node:crypto';
import type { AimKind } from '../src/game/aim-kind';
import { READY_SEC, REMATCH_SEC, type RankedCounts, type RankedLineMessage } from '../src/game/ranked';

export const READY_MS = READY_SEC * 1000;
export const REMATCH_MS = REMATCH_SEC * 1000;
const LATE_MS = 300; // a Ready pressed in the last moment is still on its way
// Not pressing Ready throws the other one back into the wait. From the second time in a
// row it costs this long, until they play one. Forgotten after an hour.
const MISSES = 2;
const WAIT_MS = 30_000;
const FORGET_MS = 3_600_000;
const ALONE_MS = 3 * 60_000; // nobody else in the queue for this long: say so
const AWAY_MS = 10_000; // without a connection, their place is kept this long (a reload, from the menu into a match)
// The rating gap that is fine, and how much wider it gets per second of waiting: after
// ten seconds nearly anybody fits.
const GAP = 150;
const GAP_PER_SEC = 75;

export type Waiting = {
  id: string; // the account
  conn: string; // the connection that asked, or that pressed Ready: it goes into the match
  asks: boolean; // its client shows the question. An older one doesn't, and counts as ready
  maps: ReadonlySet<string>; // what its client has
  rating: number;
  aim?: AimKind; // what they had in their hands when they asked
  since: number;
  awaySince: number; // 0 = somebody is there
  alone?: boolean; // what they were told last
};
type Side = { who: Waiting; ready: boolean; strike: string | null };
type Asking = Omit<Waiting, 'since' | 'awaySince' | 'alone'>;
// `rematch`: the two have just played each other and weren't searching.
type Found = { id: string; until: number; sides: [Side, Side]; maps: string[]; worth: { counts: RankedCounts; day: string }; rematch: boolean };

export type QueueHost = {
  here: (w: Waiting) => boolean; // somebody there who can be asked
  send: (w: Waiting, msg: RankedLineMessage) => void; // on every connection of the account
  opponent: (w: Waiting) => { name: string; looks: object; rating: number | null; aim?: AimKind };
  placement: (w: Waiting) => { n: number; of: number } | undefined;
  worth: (a: string, b: string, now: number) => { counts: RankedCounts; day: string };
  maps: readonly string[]; // the ranked pool
  start: (m: { players: [Waiting, Waiting]; mapId: string; struck: string[]; worth: Found['worth']; rematch: boolean }) => void;
};

export class RankedQueue {
  private waiting = new Map<string, Waiting>();
  private found = new Map<string, Found>(); // by account, so each is in here twice
  private looked = new Map<string, number>(); // who was in the queue in the last ALONE_MS, and when last
  private began = 0; // the first tick: a server that has just started knows nothing about the minutes before
  private missed = new Map<string, { times: number; at: number }>(); // by account: not ready in time

  constructor(private readonly host: QueueHost, private readonly random: () => number = Math.random) {}

  get size(): number {
    return this.waiting.size + this.found.size;
  }
  has(id: string): boolean {
    return this.waiting.has(id) || this.found.has(id);
  }
  searching(id: string): boolean {
    return this.waiting.has(id);
  }

  // From when they can search again; undefined: now.
  private again(id: string, now: number): number | undefined {
    const m = this.missed.get(id);
    return m && m.times >= MISSES && now < m.at + WAIT_MS ? m.at + WAIT_MS : undefined;
  }

  // Asking again (after a reload, or from another tab) keeps the place.
  join(ask: Asking, now: number): void {
    const again = this.again(ask.id, now);
    if (again) return this.host.send({ ...ask, since: now, awaySince: 0 }, { type: 'ranked-status', state: 'idle', reason: 'not-ready', again });
    this.noRematch(ask.id, now); // somebody new, then
    const was = this.waiting.get(ask.id) ?? this.found.get(ask.id)?.sides.find((s) => s.who.id === ask.id)?.who;
    if (was) Object.assign(was, { conn: ask.conn, maps: ask.maps, asks: was.asks || ask.asks, awaySince: 0 });
    else this.waiting.set(ask.id, { ...ask, since: now, awaySince: 0 });
    this.tell(ask.id);
  }

  // The same two once more, if both say so.
  rematch(a: Asking, b: Asking, now: number): void {
    if (this.has(a.id) || this.has(b.id)) return; // one of them is already searching
    this.meet({ ...a, since: now, awaySince: 0 }, { ...b, since: now, awaySince: 0 }, now, true);
  }
  noRematch(id: string, now: number): void {
    const f = this.found.get(id);
    if (f?.rematch) this.callOff(f, (s) => s.who.id !== id, now, null, false);
  }

  // Where they stand, for a page that has just opened.
  tell(id: string): void {
    const w = this.waiting.get(id);
    const f = this.found.get(id);
    const me = f?.sides.find((s) => s.who.id === id);
    if (w) this.host.send(w, { type: 'ranked-status', state: 'searching', since: w.since, ...(w.alone && { alone: true }) });
    else if (f && me) {
      if (!f.rematch) this.host.send(me.who, { type: 'ranked-status', state: 'searching', since: me.who.since });
      this.ask(f, me);
      this.sayReady(f, me);
    }
  }

  // Out, by their own wish or because the account is gone (`quiet`: nobody to tell).
  cancel(id: string, now: number, quiet = false): void {
    const w = this.waiting.get(id);
    this.waiting.delete(id);
    if (quiet) this.missed.delete(id);
    if (w && !quiet) this.host.send(w, { type: 'ranked-status', state: 'idle' });
    const f = this.found.get(id);
    if (f) this.callOff(f, (s) => s.who.id !== id, now, quiet ? id : null, false);
  }

  // Gone to play or watch something. An older client can't be asked there, so it leaves.
  elsewhere(id: string): void {
    if (this.waiting.get(id)?.asks === false) this.waiting.delete(id);
  }

  ready(id: string, conn: string, maps: ReadonlySet<string>, foundId: unknown, strike: unknown): void {
    const f = this.found.get(id);
    if (!f || f.id !== foundId) return; // the answer to an earlier one
    const me = f.sides.find((s) => s.who.id === id)!;
    Object.assign(me.who, { conn, maps });
    me.ready = true;
    me.strike = typeof strike === 'string' && f.maps.includes(strike) ? strike : null;
    if (f.sides.every((s) => s.ready)) return this.begin(f);
    for (const s of f.sides) this.sayReady(f, s);
  }

  // A few times a second.
  tick(now: number): void {
    for (const [id, m] of this.missed) if (now - m.at > FORGET_MS) this.missed.delete(id);
    for (const f of new Set(this.found.values())) if (now >= f.until + LATE_MS) this.callOff(f, (s) => s.ready, now, null, true);
    for (const w of this.waiting.values()) {
      if (this.host.here(w)) w.awaySince = 0;
      else if (!w.awaySince) w.awaySince = now;
      if (w.awaySince && (!w.asks || now - w.awaySince > AWAY_MS)) this.waiting.delete(w.id);
    }
    this.lookAround(now);
    // The longest wait first, each with whoever is nearest in rating.
    const line = [...this.waiting.values()].filter((w) => !w.awaySince).sort((a, b) => a.since - b.since);
    while (line.length > 1) {
      const a = line.shift()!;
      const fits = GAP + ((now - a.since) / 1000) * GAP_PER_SEC;
      let best: Waiting | null = null;
      for (const b of line) if (this.share(a, b).length > 0 && (!best || Math.abs(b.rating - a.rating) < Math.abs(best.rating - a.rating))) best = b;
      if (!best || Math.abs(best.rating - a.rating) > fits) continue;
      line.splice(line.indexOf(best), 1);
      this.meet(a, best, now);
    }
  }

  // Tell whoever searches when it turns out that nobody else does, or somebody again.
  private lookAround(now: number): void {
    this.began ||= now;
    for (const w of this.waiting.values()) if (!w.awaySince) this.looked.set(w.id, now);
    for (const [id, f] of this.found) if (!f.rematch) this.looked.set(id, now);
    for (const [id, at] of this.looked) if (now - at > ALONE_MS) this.looked.delete(id);
    for (const w of this.waiting.values()) {
      const alone = now - this.began >= ALONE_MS && this.looked.size === (this.looked.has(w.id) ? 1 : 0);
      if (!w.asks || alone === (w.alone ?? false)) continue;
      w.alone = alone;
      this.tell(w.id);
    }
  }

  // Maps both clients can draw.
  private share = (a: Waiting, b: Waiting): string[] => this.host.maps.filter((m) => a.maps.has(m) && b.maps.has(m));

  private meet(a: Waiting, b: Waiting, now: number, rematch = false): void {
    const side = (who: Waiting): Side => ({ who, ready: !who.asks, strike: null });
    const f: Found = { id: randomBytes(6).toString('hex'), until: now + (rematch ? REMATCH_MS : READY_MS), sides: [side(a), side(b)], maps: this.share(a, b), worth: this.host.worth(a.id, b.id, now), rematch };
    for (const w of [a, b]) {
      this.waiting.delete(w.id);
      this.found.set(w.id, f);
    }
    if (f.sides.every((s) => s.ready)) return this.begin(f);
    for (const s of f.sides) this.ask(f, s);
    if (f.sides.some((s) => s.ready)) for (const s of f.sides) this.sayReady(f, s);
  }

  private ask(f: Found, s: Side): void {
    if (!s.who.asks) return;
    const placement = f.worth.counts > 0 ? this.host.placement(s.who) : undefined;
    const { name, looks, rating, aim } = this.host.opponent(f.sides.find((o) => o !== s)!.who);
    this.host.send(s.who, { type: 'ranked-found', id: f.id, until: f.until, opponent: { name, looks, rating, ...(aim && { aim }) }, maps: f.maps, counts: f.worth.counts, ...(placement && { placement }), ...(f.rematch && { rematch: true as const }) });
  }

  private sayReady(f: Found, s: Side): void {
    if (s.who.asks) this.host.send(s.who, { type: 'ranked-ready', id: f.id, you: s.ready, they: f.sides.find((o) => o !== s)!.ready });
  }

  private begin(f: Found): void {
    for (const s of f.sides) {
      this.found.delete(s.who.id);
      this.missed.delete(s.who.id);
    }
    const [a, b] = f.sides;
    const both = f.maps.filter((m) => a.who.maps.has(m) && b.who.maps.has(m)); // Ready may have come from another page
    const struck = [...new Set(f.sides.flatMap((s) => s.strike ?? []))];
    const left = both.filter((m) => !struck.includes(m));
    const pool = left.length > 0 ? left : both.length > 0 ? both : f.maps;
    this.host.start({ players: [a.who, b.who], mapId: pool[Math.floor(this.random() * pool.length)], struck: left.length > 0 ? struck : [], worth: f.worth, rematch: f.rematch });
  }

  // Nothing comes of it. Whoever `stays` goes on searching, from their old place; after a
  // rematch there is none.
  private callOff(f: Found, stays: (s: Side) => boolean, now: number, quiet: string | null, late: boolean): void {
    for (const s of f.sides) this.found.delete(s.who.id);
    for (const s of f.sides) {
      const keep = stays(s);
      const on = keep && !f.rematch;
      if (on) this.waiting.set(s.who.id, s.who);
      else if (late && !f.rematch) this.missed.set(s.who.id, { times: (this.missed.get(s.who.id)?.times ?? 0) + 1, at: now });
      if (s.who.id === quiet || !s.who.asks) continue;
      this.host.send(s.who, { type: 'ranked-off', id: f.id, reason: keep ? 'they' : 'you', searching: on });
      if (!f.rematch) this.host.send(s.who, keep ? { type: 'ranked-status', state: 'searching', since: s.who.since } : { type: 'ranked-status', state: 'idle', ...(late && { reason: 'not-ready' as const, again: this.again(s.who.id, now) }) });
    }
  }
}
