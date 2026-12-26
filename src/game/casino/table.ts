// The machine you sit at, as its window needs it: your coins, the open round, bets and moves,
// and the answers (docs/casino.md, "Messages"). The game feeds it; sitting down and getting up
// are hub/corner.ts. The server decides everything: nothing in here knows how a round ends
// before it says so. No React and no socket.
import { CASINO_PACE, type CasinoAsk, type CasinoBet, type CasinoMove, type CasinoNo, type CasinoPurse, type CasinoRound, type CasinoState } from './protocol';
import type { Choice, GameId, Move } from './rules';

export type CasinoSaid = CasinoAsk | CasinoBet | CasinoMove;
export type CasinoHeard = CasinoState | CasinoRound | CasinoNo;
export type TableNow = {
  game: GameId | null; // null: you sit at none
  open: boolean; // the corner's switch
  purse: CasinoPurse | null; // null: not known yet. After a round it counts what came back: show it when the reels stand
  round: CasinoRound | null; // the one that is open here
  waits: number; // bets and moves without an answer yet
};
export type TableEvent =
  | { kind: 'round'; round: CasinoRound } // a bet or a move was played
  | { kind: 'no'; no: CasinoNo }; // it was not, and nothing was taken
const NONE: TableNow = { game: null, open: true, purse: null, round: null, waits: 0 };
const TRIES = 3; // a bet that came too fast goes again by itself

// How many may go out: as the server counts them, so that it never has to say "too fast".
class Pace {
  private left: number;
  private at = 0;
  constructor(private readonly perSec: number, private readonly most: number) {
    this.left = most;
  }
  take(now: number): boolean {
    this.left = Math.min(this.most, this.left + (Math.max(0, now - this.at) / 1000) * this.perSec);
    this.at = now;
    if (this.left < 1) return false;
    this.left--;
    return true;
  }
}

export class CasinoTable {
  now: TableNow = NONE;
  private post: (m: CasinoSaid) => void = () => {};
  private next: number | null = null; // the number of the next bet; null: not known
  private asked: { m: CasinoBet | CasinoMove; tries: number }[] = [];
  private bets = new Pace(CASINO_PACE.bets * 0.95, CASINO_PACE.betsAtOnce - 1);
  private moves = new Pace(CASINO_PACE.moves * 0.95, CASINO_PACE.movesAtOnce - 1);
  private held = false; // one was refused with others behind it: first all their answers
  private again: ReturnType<typeof setTimeout> | null = null;
  private readonly seen = new Set<() => void>();
  private readonly told = new Set<(e: TableEvent) => void>();

  // ── The connection, and your seat ──
  plug(send: (m: CasinoSaid) => void): () => void {
    this.sit(null);
    this.post = send;
    return () => {
      if (this.post !== send) return;
      this.sit(null);
      this.post = () => {};
    };
  }
  sit(game: GameId | null): void {
    this.forget();
    this.set({ ...NONE, game });
    if (game) this.post({ type: 'casino' });
  }

  // ── You ──
  // Drop takes the next one while the ones before still fall; at every other machine a round
  // ends first. False: not now, and nothing was sent.
  bet(bet: number, how: Choice = {}, now = Date.now()): boolean {
    const { game, open, round, waits } = this.now;
    if (!game || !open || this.next === null || round || this.again || this.held || (waits > 0 && game !== 'drop')) return false;
    if (!this.bets.take(now)) return false;
    this.say({ type: 'casino-bet', n: this.next++, game, bet, ...how });
    return true;
  }
  move(move: Move, now = Date.now()): boolean {
    const { round, waits } = this.now;
    if (!round || waits > 0 || !this.moves.take(now)) return false;
    this.say({ type: 'casino-move', n: round.n, step: round.step, move });
    return true;
  }
  private say(m: CasinoBet | CasinoMove, tries = 1): void {
    this.asked.push({ m, tries });
    this.set({ waits: this.asked.length });
    this.post(m);
  }

  // ── The server ──
  // True: it was about this.
  hear(m: { type: string }): boolean {
    if (m.type === 'casino') this.state(m as CasinoState);
    else if (m.type === 'casino-round') this.round(m as CasinoRound);
    else if (m.type === 'casino-no') this.no(m as CasinoNo);
    else return false;
    return true;
  }
  private state({ open, next, round, coins, change, left, day }: CasinoState): void {
    if (!this.now.game) return;
    this.forget();
    this.next = next;
    this.set({ open, round, purse: { coins, change, left, day }, waits: 0 });
  }
  private round(m: CasinoRound): void {
    if (m.game !== this.now.game) return; // (you have got up since)
    this.answered(m.n);
    this.held &&= this.asked.length > 0;
    // (Behind it more bets may be under way: they have their numbers already.)
    if (this.next === null || m.next > this.next) this.next = m.next;
    this.set({ round: m.done ? null : m, purse: purseOf(m, this.now.purse), waits: this.asked.length });
    this.tell({ kind: 'round', round: m });
  }
  private no(m: CasinoNo): void {
    if (!this.now.game) return;
    const was = this.answered(m.n);
    if (m.why === 'fast' && was && was.tries < TRIES && this.asked.length === 0) {
      this.again = setTimeout(() => {
        this.again = null;
        this.say(was.m, was.tries + 1); // the same number: it can't count twice
      }, m.ms ?? 300);
      return this.set({ waits: 1 });
    }
    // It was not played, so its number is still the next one, and those sent after it come back as "old".
    if (m.what === 'bet') this.held = this.asked.length > 0;
    if (m.next !== undefined) this.next = m.next;
    else if (m.what === 'bet' && was && m.why !== 'old') this.next = Math.min(this.next ?? m.n, m.n);
    this.set({ purse: purseOf(m, this.now.purse), waits: this.asked.length, ...(m.round !== undefined && { round: m.round }), ...(m.why === 'closed' && { open: false }) });
    if (m.why === 'old' && m.next === undefined) this.post({ type: 'casino' }); // where are we?
    this.tell({ kind: 'no', no: m });
  }
  private answered(n: number): { m: CasinoBet | CasinoMove; tries: number } | null {
    const i = this.asked.findIndex((a) => a.m.n === n);
    return i < 0 ? null : this.asked.splice(i, 1)[0];
  }
  private forget(): void {
    if (this.again) clearTimeout(this.again);
    this.again = this.next = null;
    this.asked = [];
    this.held = false;
  }

  // ── Whoever wants to know ──
  readonly on = (fn: (e: TableEvent) => void): (() => void) => {
    this.told.add(fn);
    return () => void this.told.delete(fn);
  };
  readonly watch = (fn: () => void): (() => void) => {
    this.seen.add(fn);
    return () => void this.seen.delete(fn);
  };
  readonly get = (): TableNow => this.now;
  private tell(e: TableEvent): void {
    for (const fn of [...this.told]) fn(e);
  }
  private set(to: Partial<TableNow>): void {
    this.now = { ...this.now, ...to };
    for (const fn of [...this.seen]) fn();
  }
}
export const casinoTable = new CasinoTable(); // the one you sit at

const purseOf = (m: Partial<CasinoPurse>, was: CasinoPurse | null): CasinoPurse | null =>
  (m.coins === undefined ? was : { coins: m.coins, change: m.change ?? was?.change ?? 0, left: m.left ?? was?.left ?? 0, day: m.day ?? was?.day ?? 0 });
