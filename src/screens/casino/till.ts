// What a machine's window knows of its table: the coins as they are to be seen, and the
// rounds as they come. The server's purse counts at once what a round brought; here it
// shows only when the picture has got that far (`pay`, `settle`).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CasinoNo, CasinoRound } from '../../game/casino/protocol';
import type { CasinoTable } from '../../game/casino/table';
import { playCorner } from '../../game/hub/corner-ears';
import type { Choice, GameId, Move } from '../../game/casino/rules';

export type TillEars = {
  round: (r: CasinoRound, got: number) => void; // a bet or a move was played; got: the whole coins it brought
  back: (r: CasinoRound) => void; // one that is open already: a lost connection, another window
  no?: (no: CasinoNo) => void;
};
type Shown = { ready: boolean; purse: number | null; waits: number; left: number };
const EVERY = 50; // ms: a running count goes to React no more often than this

export class Till {
  shown: Shown = { ready: false, purse: null, waits: 0, left: Infinity };
  ears: TillEars | null = null;
  private out = 0; // bet, and not answered yet
  private held = 0; // won, and not to be seen yet
  private open: number | null = null; // the open round we know of
  private due: ReturnType<typeof setTimeout> | null = null;
  private stops: (() => void)[] = [];
  constructor(readonly table: CasinoTable, private readonly tell: (s: Shown) => void) {}

  start(): () => void {
    this.stops = [
      this.table.on((e) => {
        if (e.kind === 'no') {
          if (e.no.what === 'bet') this.out = 0;
          this.ears?.no?.(e.no);
          return;
        }
        const { round } = e;
        const got = brought(round);
        this.out = Math.max(0, this.out - round.bet);
        this.held += got;
        this.open = round.done ? null : round.n;
        this.ears?.round(round, got);
      }),
      // The table says "changed" just before it says what: both are taken together.
      this.table.watch(() => queueMicrotask(() => this.look())),
    ];
    this.look();
    return () => { this.stops.forEach((f) => f()); this.stops = []; if (this.due) clearTimeout(this.due); this.due = null; };
  }
  private look(): void {
    if (!this.stops.length) return;
    const { round } = this.table.now;
    if (round && round.n !== this.open) {
      this.open = round.n;
      this.ears?.back(round);
    }
    this.show();
  }
  private show(): void {
    const { purse, waits } = this.table.now;
    const next: Shown = { ready: purse !== null, purse: purse && Math.max(0, purse.coins - this.held - this.out), waits, left: purse?.left ?? Infinity };
    if ((Object.keys(next) as (keyof Shown)[]).every((k) => next[k] === this.shown[k])) return;
    this.shown = next;
    this.tell(next);
  }

  bet(bet: number, how: Choice = {}): boolean {
    if (this.why(bet) || !this.table.bet(bet, how)) return false;
    this.out += bet;
    this.show();
    playCorner('bet');
    return true;
  }
  move(m: Move): boolean { return this.table.move(m); }
  // So much of what was won has been counted on the screen.
  pay(v: number): void {
    this.held = Math.max(0, this.held - v);
    this.due ??= setTimeout(() => { this.due = null; this.show(); }, EVERY);
  }
  settle(): void { this.held = 0; this.show(); }
  // Why this bet is not possible now, in a few words.
  why(bet: number): string | null {
    const { purse, left } = this.shown;
    if (purse === null) return null;
    if (left < bet) return left > 0 ? `${left.toLocaleString('en-US')} left today` : 'Enough for today';
    return purse < bet ? 'Not enough coins' : null;
  }
}
// Hundredths that made no whole coin yet go into the next ones (`change`).
export function brought({ won, change }: Pick<CasinoRound, 'won' | 'change'>): number {
  const before = (((change - won) % 100) + 100) % 100;
  return Math.round((before + won - change) / 100);
}

export function useTill(table: CasinoTable, ears: TillEars): Till {
  const [, seen] = useState<Shown | null>(null);
  const [till] = useState(() => new Till(table, seen));
  const last = useRef(ears);
  useEffect(() => { last.current = ears; });
  useEffect(() => {
    till.ears = { round: (r, got) => last.current.round(r, got), back: (r) => last.current.back(r), no: (n) => last.current.no?.(n) };
    return till.start();
  }, [till]);
  return till;
}

// The bet somebody left a machine with, for as long as the page is open.
const lastBets = new Map<GameId, number>();
export const keepBet = (game: GameId, bet: number): void => void lastBets.set(game, bet);
export const betOf = (game: GameId): number => lastBets.get(game) ?? 25;
export function useBet(game: GameId, all: readonly number[]): [number, (v: number) => void] {
  const [bet, setBet] = useState(() => lastBets.get(game) ?? all[Math.min(2, all.length - 1)]);
  const set = useCallback((v: number) => { keepBet(game, v); setBet(v); }, [game]);
  // A choice can have smaller bets than the one before.
  return [all.includes(bet) ? bet : all[all.length - 1], set];
}
// The big button stays down for a moment, however fast the answer is.
export function usePress(): [boolean, () => void] {
  const [down, setDown] = useState(false);
  const press = useCallback(() => { playCorner('press'); setDown(true); window.setTimeout(() => setDown(false), 130); }, []);
  return [down, press];
}
