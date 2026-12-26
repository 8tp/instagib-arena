// The case battle (docs/hub.md) as this browser sees it: the terms page with one other
// person, the show after it, and the shows of everybody else in the lot. The game's
// connection plugs in, the screens and the lot read `now`. Who gets what is the server's
// word, all of it at once, before the first case falls. No React and no socket here.
import { TIER_META, type CaseId, type Tier } from '../items/types';
import type { BattleAgreed } from './battle-check';
import { knownAt } from './battle-beats';
import type { Show } from './crowd';
import { HUB_BATTLE, type HubBattleEnd, type HubBattleNo, type HubBattleRounds, type HubBattleSeen, type HubBattleShow, type HubBattleTerms, type HubClientMessage, type HubServerMessage } from './protocol';

// `agreed`: what this browser said yes to, in its own words, to work it all out again with.
// `first`: you are the `a` of it.
export type Fight = HubBattleShow & { with: HubBattleTerms['with']; first: boolean; agreed: BattleAgreed | null };
export type BattleNow = {
  terms: HubBattleTerms | null;
  fight: Fight | null; // your own show, until you close it
  got: boolean; // … and its things are in the Locker
  jump: number; // ms your show is ahead of everybody's, after a skip
  seen: ReadonlyMap<number, HubBattleSeen>; // all that go on in the lot, by number
};
export type BattleEvent =
  | { kind: 'open' }
  | { kind: 'theirs'; what: 'terms' | 'agree' | 'back' }
  | { kind: 'no'; no: HubBattleNo }
  | { kind: 'end'; end: HubBattleEnd; name: string }
  | { kind: 'show' }
  | { kind: 'jump' }
  | { kind: 'got' } // the things are in the Locker
  | { kind: 'over' }; // the show is closed

const NONE: BattleNow = { terms: null, fight: null, got: false, jump: 0, seen: new Map() };
const AGAIN = 250; // a little too early for the server: once more …
const TRIES = 3; // … this often, for the same terms only
const AWAKE = 20_000;

const random = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

export class HubBattle {
  now: BattleNow = NONE;
  private post = (_: HubClientMessage): void => {};
  private clock: () => number = Date.now; // the server's
  private readonly seen = new Set<() => void>();
  private readonly told = new Set<(e: BattleEvent) => void>();
  private again: ReturnType<typeof setTimeout> | undefined;
  private yes: { id: number; no: number; tries: number; agreed: BattleAgreed } | null = null; // the terms you agreed to, and your number for them
  private from = 0; // when Agree counts, on this computer's clock
  private awakeAt = 0;

  // ── The connection ──
  plug(send: (m: HubClientMessage) => void, clock: () => number = Date.now): () => void {
    this.unplug();
    this.post = send;
    this.clock = clock;
    return () => { if (this.post === send) this.unplug(); };
  }
  unplug(): void {
    const { terms, fight } = this.now;
    this.post = () => {};
    clearTimeout(this.again);
    this.set(NONE);
    if (terms) this.tell({ kind: 'end', end: { type: 'hub-battle-end', id: terms.id, why: 'left', by: 'you' }, name: terms.with.name });
    if (fight) this.tell({ kind: 'over' });
  }

  // True: it was about this.
  hear(m: HubServerMessage): boolean {
    const { terms, fight } = this.now;
    switch (m.type) {
      case 'hub-battle':
        this.terms(m);
        return true;
      case 'hub-battle-no':
        if (m.id === terms?.id) this.refused(m, terms);
        return true;
      case 'hub-battle-end':
        if (m.id !== terms?.id) return true;
        clearTimeout(this.again);
        this.set({ terms: null });
        this.tell({ kind: 'end', end: m, name: terms.with.name });
        return true;
      case 'hub-battle-show':
        clearTimeout(this.again);
        if (terms?.id !== m.id) return true; // the page is gone: the things come all the same
        this.set({ terms: null, got: false, jump: 0, fight: { ...m, with: terms.with, first: terms.first, agreed: this.yes?.id === m.id ? this.yes.agreed : null } });
        this.tell({ kind: 'show' });
        return true;
      case 'hub-battle-done':
        if (m.id === fight?.id) {
          this.set({ got: true });
          this.toTheEnd(); // the winner had seen enough
        }
        this.tell({ kind: 'got' });
        return true;
      case 'hub-battles': {
        const seen = new Map(this.now.seen);
        for (const b of m.battles) seen.set(b.id, this.moved(b));
        for (const id of m.gone ?? []) seen.delete(id);
        this.set({ seen });
        return true;
      }
      default:
        return false;
    }
  }

  // The winner had seen enough: for whoever looks on, the last round is known now.
  private moved(b: HubBattleSeen): HubBattleSeen {
    if (!b.won) return b;
    const was = this.now.seen.get(b.id);
    if (was?.won) return { ...b, startAt: was.startAt };
    return { ...b, startAt: Math.min(b.startAt, b.startAt + this.clock() - knownAt(b.startAt, b.rounds - 1)) };
  }

  private terms(m: HubBattleTerms): void {
    const { terms: was } = this.now;
    const fresh = was?.id !== m.id;
    if (!fresh && m.no < was.no) return;
    // The wait begins when you see the change, whatever the clocks say.
    if (fresh || m.no > was.no) this.from = Date.now() + HUB_BATTLE.waitMs;
    this.set(fresh ? { terms: m, fight: null, got: false, jump: 0 } : { terms: m });
    if (fresh) return this.tell({ kind: 'open' });
    if (m.no > was.no) {
      if (m.by === 'they') this.tell({ kind: 'theirs', what: 'terms' });
    } else if (m.they !== was.they) this.tell({ kind: 'theirs', what: m.they ? 'agree' : 'back' });
  }

  private refused(no: HubBattleNo, terms: HubBattleTerms): void {
    if (no.why === 'early') {
      const { yes } = this;
      if (yes?.id !== terms.id || yes.no !== terms.no || (yes.tries += 1) > TRIES) return;
      clearTimeout(this.again);
      this.again = setTimeout(() => this.send(yes.no), AGAIN);
      return;
    }
    if (no.why === 'old' || no.why === 'too_fast') return; // what stands is on its way
    this.tell({ kind: 'no', no });
  }

  // ── The terms ──
  agreeFrom(): number { return this.from; }
  change(caseId: CaseId, rounds: HubBattleRounds): void {
    const { terms } = this.now;
    if (terms && (terms.caseId !== caseId || terms.rounds !== rounds)) this.post({ type: 'hub-battle-terms', id: terms.id, caseId, rounds });
  }
  // `no`: of the terms they held it on. If they are others by now, nothing happens.
  agree(no: number): void {
    const { terms } = this.now;
    if (!terms || terms.no !== no || terms.you || terms.stopped || Date.now() < this.from) return;
    const { id, caseId, rounds, first, hash } = terms;
    this.yes = { id, no, tries: 0, agreed: { caseId, rounds, first, hash, mine: random() } };
    this.send(no);
  }
  private send(no: number): void {
    const { terms } = this.now;
    if (this.yes && terms?.no === no) this.post({ type: 'hub-battle-agree', id: terms.id, no, mine: this.yes.agreed.mine });
  }
  back(): void {
    const { terms } = this.now;
    if (terms?.you) this.post({ type: 'hub-battle-back', id: terms.id });
  }
  close(): void {
    const { terms } = this.now;
    if (terms) this.post({ type: 'hub-battle-close', id: terms.id });
  }
  awake(): void { // the mouse moves, a key was pressed
    if (Date.now() - this.awakeAt < AWAKE) return;
    this.awakeAt = Date.now();
    this.post({ type: 'hub-awake' });
  }

  // ── The show ──
  time(): number { return this.clock() + this.now.jump; } // of your own show, on the server's clock
  here(at: number): number { return Date.now() + at - this.time(); } // a moment of it, on this computer's
  // Enough seen: yours goes on where its last round is known. For everybody else it ends when the winner says so,
  // which is the server's to know: the button is the same for both, so it gives nothing away.
  skip(): void {
    const { fight } = this.now;
    if (!fight) return;
    this.post({ type: 'hub-battle-skip', id: fight.id });
    this.toTheEnd();
  }
  private toTheEnd(): void {
    const { fight, jump } = this.now;
    const ms = fight ? knownAt(fight.startAt, fight.rounds.length - 1) - this.time() : 0;
    if (ms <= 0) return;
    this.set({ jump: jump + ms });
    this.tell({ kind: 'jump' });
  }
  leave(): void { // the end was seen
    const { fight, got } = this.now;
    if (!fight) return;
    if (!got) this.post({ type: 'hub-battle-skip', id: fight.id });
    this.set({ fight: null });
    this.tell({ kind: 'over' });
  }

  // ── Who looks on ──
  readonly watch = (fn: () => void): (() => void) => {
    this.seen.add(fn);
    return () => void this.seen.delete(fn);
  };
  readonly get = (): BattleNow => this.now;
  on(fn: (e: BattleEvent) => void): () => void {
    this.told.add(fn);
    return () => void this.told.delete(fn);
  }
  private set(to: Partial<BattleNow>): void {
    this.now = { ...this.now, ...to };
    for (const fn of [...this.seen]) fn();
  }
  private tell(e: BattleEvent): void {
    for (const fn of [...this.told]) fn(e);
  }
}

export const hubBattle = new HubBattle(); // the one of the lot you are in

// All that go on in the lot, for whoever watches them there: your own where you are in it.
const higher = (a: Tier, b: Tier): Tier => (TIER_META[a].rank >= TIER_META[b].rank ? a : b);
export function showsNow(clock: number, talk: Pick<HubBattle, 'now' | 'time'> = hubBattle): Show[] {
  const { seen, fight } = talk.now;
  return [...seen.values()].map((b) => {
    const own = fight?.battle === b.id;
    const tiers = own ? fight.rounds.map((r) => higher(r.you.tier, r.they.tier)) : b.drops.map((d) => higher(d.a.tier, d.b.tier));
    return { id: b.id, at: b.at, startAt: own ? fight.startAt : b.startAt, rounds: b.rounds, clock: own ? talk.time() : clock, tiers };
  });
}
