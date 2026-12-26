// Where this player stands with ranked, whatever is on the screen: searching, an
// opponent found, Ready pressed. The menu's connection and a match's both report here,
// and a page only has to read `now` and call `join`, `cancel`, `ready` and `strike`.
// Times are this computer's (Date.now()).
import { padNow } from '../pad/now';
import { FriendDuel } from './friend-duel';
import type { RankedAsk, RankedFoundMessage, RankedLineMessage, RankedStatusMessage } from './ranked';

export type RankedFound = Pick<RankedFoundMessage, 'id' | 'opponent' | 'maps' | 'counts' | 'placement'> & {
  endsAt: number;
  you: boolean; // pressed Ready
  they: boolean;
  strike: string | null; // the map you don't want
};
// After a match: the same two again. Ready is yes; `off`: it isn't happening.
export type Rematch = RankedFound & { off: 'you' | 'they' | null };
export type RankedTo = { roomId: string; mapId: string };
export type RankedNow = {
  // Still set while an opponent is found. `alone`: nobody else has been looking for some
  // minutes; the search goes on in any other match.
  searching: { since: number; alone?: boolean } | null;
  found: RankedFound | null;
  rematch: Rematch | null; // on the page after a ranked match, once
  going: RankedTo | null; // both are ready: `found` (or `rematch`) stays for GOING_MS, then the match opens
  off: 'you' | 'they' | null; // who didn't take the last one; until the next is found
  why: NonNullable<RankedStatusMessage['reason']> | null; // why you are not in the queue
  again: number | null; // not ready twice in a row: from when `join` does something
};
type Wire = (ask: RankedAsk) => void;

const IDLE: RankedNow = { searching: null, found: null, rematch: null, going: null, off: null, why: null, again: null };
const GOING_MS = 800;

export class RankedLine {
  now: RankedNow = IDLE;
  // Set this once a screen shows `found`. Until then the server treats this client as
  // one from before Ready existed, and puts it straight into the match.
  asks = false;
  private wants = false;
  private unsaid = false; // cancelled with no connection open: said on the next
  private wires = new Set<Wire>();
  private readers = new Set<() => void>();
  private saving = new Set<() => void>();
  go: ((to: RankedTo) => void) | null = null; // from one match into another (Shell.tsx)
  readonly duel = new FriendDuel((to) => this.leaveFor(to)); // the same for a friend's question, unrated

  subscribe = (fn: () => void): (() => void) => {
    this.readers.add(fn);
    return () => { this.readers.delete(fn); };
  };
  get = (): RankedNow => this.now;
  get seeking(): boolean {
    return this.wants;
  }

  join(): void {
    if ((this.now.again ?? 0) > Date.now()) return;
    this.wants = true;
    this.unsaid = false;
    this.set({ rematch: null, off: null, why: null, again: null });
    this.say(this.queueAsk());
  }
  cancel(): void {
    if (this.now.going) return; // too late, the other is on the way
    this.wants = false;
    this.unsaid = !this.say({ type: 'ranked-cancel' });
    this.set({ searching: null, found: null, rematch: null, off: null, why: null });
  }
  // The question that is up. `strike` and `ready` answer it.
  private get asked(): RankedFound | null {
    const { found, rematch } = this.now;
    return found ?? (rematch?.off ? null : rematch);
  }
  private change(part: Partial<RankedFound>): void {
    const { found, rematch } = this.now;
    this.set(found ? { found: { ...found, ...part } } : { rematch: rematch && { ...rematch, ...part } });
  }
  // The map you don't want; the same one again takes it back. After Ready too.
  strike(map: string | undefined): void {
    const f = this.asked;
    if (!f || this.now.going || !map || !f.maps.includes(map)) return;
    this.change({ strike: f.strike === map ? null : map });
    if (f.you) this.ready();
  }
  ready(): void {
    const f = this.asked;
    if (!f || this.now.going) return;
    this.say({ type: 'ranked-ready', id: f.id, ...(f.strike && { strike: f.strike }) });
    this.change({ you: true });
  }

  // ── For the connections (net.ts) ──
  open(wire: Wire): void {
    this.wires.add(wire);
    if (this.wants) wire(this.queueAsk());
    else if (this.unsaid) wire({ type: 'ranked-cancel' });
    this.unsaid = false;
  }
  close(wire: Wire): void {
    this.wires.delete(wire);
    if (this.now.rematch && !this.now.going) this.set({ rematch: null }); // off that page, or cut off: the room is over
  }
  // `ahead`: the server's clock minus this one's. True if the message was one of these.
  hear(raw: { type?: string }, ahead: number): boolean {
    const m = raw as RankedLineMessage;
    const f = this.asked;
    if (m.type === 'ranked-status') {
      this.wants = m.state === 'searching';
      this.set(m.state === 'searching' ? { searching: { since: (m.since ?? Date.now() + ahead) - ahead, alone: m.alone === true }, why: null, again: null } : { searching: null, found: null, why: m.reason ?? null, again: m.again ? m.again - ahead : null });
    } else if (m.type === 'ranked-found') {
      const { id, opponent, maps, counts, placement } = m;
      const same = f?.id === id; // told again, after a reconnect
      const now = { id, opponent, maps, counts, ...(placement && { placement }), endsAt: m.until - ahead, you: same && f.you, they: same && f.they, strike: same ? f.strike : null };
      this.set(m.rematch ? { rematch: { ...now, off: null } } : { off: null, found: now, rematch: null });
    } else if (m.type === 'ranked-ready') {
      if (f?.id === m.id) this.change({ you: m.you, they: m.they });
    } else if (m.type === 'ranked-off') {
      const { rematch } = this.now;
      if (rematch?.id === m.id) this.set({ rematch: { ...rematch, off: m.reason } });
      else if (f?.id === m.id) this.set({ found: null, off: m.reason });
    } else return false;
    return true;
  }
  // Out of the queue without a word: a client that can't be asked outside the menu.
  drop(): void {
    this.wants = false;
    this.set(IDLE);
  }
  // Into the match, out of whatever is being played. `beforeLeaving`: what that has to
  // save first. Without a question (their own match again) there is nothing to look at.
  matched(to: RankedTo): void {
    this.wants = false;
    this.save();
    const f = this.asked;
    const both = f && { ...f, you: true, they: true };
    const go = () => { this.set(IDLE); this.go?.(to); };
    if (!both) return go();
    this.set({ ...IDLE, ...(this.now.found ? { found: both } : { rematch: { ...both, off: null } }), going: to });
    setTimeout(go, GOING_MS);
  }
  private save(): void {
    for (const save of [...this.saving]) save();
  }
  private leaveFor(to: RankedTo): void {
    this.save();
    this.go?.(to);
  }
  beforeLeaving = (save: () => void): (() => void) => {
    this.saving.add(save);
    return () => { this.saving.delete(save); };
  };

  private queueAsk(): RankedAsk {
    return { type: 'ranked-queue', ...(this.asks && { ready: true }), ...(padNow.on && { aim: 'pad' }) };
  }
  private say(ask: RankedAsk): boolean {
    const wire = [...this.wires].at(-1);
    wire?.(ask);
    return !!wire;
  }
  private set(part: Partial<RankedNow>): void {
    this.now = { ...this.now, ...part };
    for (const fn of this.readers) fn();
  }
}

export const rankedLine = new RankedLine();
