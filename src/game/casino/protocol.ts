// The messages of the games corner (docs/casino.md, "Messages"), shared by server and
// browser. Sitting down and what others see is in docs/hub.md, "The corner".
import type { Risk, Rows } from './drop';
import type { Choice, GameId, Move, Played, View } from './rules';
import type { SlotId } from './slots';

// ── To the server ────────────────────────────────────────────────────────────
export type CasinoAsk = { type: 'casino' }; // after sitting down, and after a lost connection
// `n`: the number of the round, from the last answer. It counts up by one and never comes
// twice, so a message sent twice bets once.
export type CasinoBet = { type: 'casino-bet'; n: number; game: GameId; bet: number; risk?: Risk; rows?: Rows; mines?: number };
// `step`: from the last 'casino-round', for the same reason.
export type CasinoMove = { type: 'casino-move'; n: number; step: number; move: Move };

// ── To the browser ───────────────────────────────────────────────────────────
export type CasinoPurse = {
  coins: number; // in the purse
  change: number; // hundredths of a coin won that make no whole one yet
  left: number; // what may still be lost today
  day: number; // when that starts again (ms)
};
export type CasinoRound = CasinoPurse & Choice & Pick<Played, 'staked' | 'done' | 'can'> & {
  type: 'casino-round';
  n: number;
  step: number;
  game: GameId;
  bet: number;
  view: View;
  won: number; // hundredths of a coin, the jackpot with it; 0 until it is done
  next: number; // the number for the next bet
  closes?: number; // an open one is closed then, in the way that is best without a decision (ms)
  by?: 'time' | 'closed'; // nobody went on, or the corner was closed
};
export type CasinoState = CasinoPurse & {
  type: 'casino';
  open: boolean; // the switch
  next: number;
  round: CasinoRound | null; // the open one of the game they sit at
};
export type CasinoWhy =
  | 'closed' // the corner, by the switch
  | 'seat' // not sitting at this game
  | 'gate' // level 5, 10 matches, 24 hours, no guest
  | 'bet' // there is no such bet or choice
  | 'coins' // more than they have
  | 'limit' // more than may still be lost today: `left`
  | 'open' // a round of this game is still open: `round`
  | 'old' // not the number that is next: `next`, or the open one: `round`
  | 'move' // not possible now
  | 'fast' // too many: send the same again after `ms`
  | 'error'; // ours; nothing was taken
export type CasinoNo = Partial<CasinoPurse> & { type: 'casino-no'; what: 'bet' | 'move'; n: number; why: CasinoWhy; next?: number; round?: CasinoRound | null; ms?: number };

// ── GET /api/casino/fair, POST /api/casino/fair {yours?} ─────────────────────
// `hash`: SHA-256 of the secret number that is in use; `then`: of the one after it.
export type CasinoFair = { yours: string; hash: string; then: string; from: number; next: number; busy: boolean };
export type CasinoSecret = { secret: string; hash: string; yours: string; from: number; to: number }; // shown: rounds from … to
// ── GET /api/casino/rounds?before=n, GET /api/casino/rounds/:n ───────────────
export type CasinoPast = Choice & { n: number; at: number; game: GameId; bet: number; staked: number; won: number; jackpot: number };
export type CasinoPastRound = CasinoPast & { moves: Move[]; view: View; by?: 'time' | 'closed'; hash: string; yours: string; secret: string | null };

export type CasinoPots = Record<SlotId, number>;
export const YOURS = /^[A-Za-z0-9_-]{1,32}$/; // the player's own number
// More at once are not read: bets a second and how many can come together, moves the same.
export const CASINO_PACE = { bets: 4, betsAtOnce: 8, moves: 8, movesAtOnce: 16 } as const;
