// A round of any game, from its numbers and what the player did: the same in the server,
// which plays it, and in the browser, which can check it afterwards. A round is always
// played from its beginning, so nothing about an open one is kept but the moves.
//
// Money: bets are whole coins; everything that comes back is hundredths of a coin.
import { CASINO } from '../economy-numbers';
import { dealTable, END_PAYS, handEnd, moveTable, tableCan, type BlackjackMove, type HandEnd } from './blackjack';
import type { Card } from './cards';
import { playDrop, pockets, RISKS, ROW_COUNTS, type Risk, type Rows } from './drop';
import { pack, take, type Draw } from './fair';
import { layMines, mineLadder, TILES } from './mines';
import { HAND_PAYS, readHand, type HandId } from './poker';
import { FILMS, playSlot, SLOT_MOST, SLOTS, type Show, type SlotId, type Spin } from './slots';

// `HubSeat.game` on the map, and the key of a pot, are these.
export const GAMES = [...SLOTS, 'poker', 'mines', 'blackjack', 'drop'] as const;
export type GameId = (typeof GAMES)[number];
export { GAME_NAMES } from './names';
export const isSlot = (game: GameId): game is SlotId => (SLOTS as readonly string[]).includes(game);
// `risk` and `rows` for Drop, `mines` for Mines, nothing for the others.
export type Choice = { risk?: Risk; rows?: Rows; mines?: number };

// What a round shows. Whatever is still hidden is not in it.
export type View = {
  spins?: Spin[]; // slots: the first, then those of a show
  show?: Show; // The Late Show: three film reels opened one
  jackpot?: number; // slots: the coins of the pot, only when it fell
  path?: string; pocket?: number; // Drop: 'l' or 'r' a row
  open?: number[]; now?: number; next?: number; laid?: number[]; // Mines: tiles, what it pays now and after the next one; at the end where the mines were
  cards?: Card[]; hand?: HandId; held?: number[]; // poker: what lies there makes `hand`; `held` once drawn
  house?: Card[]; hands?: { cards: Card[]; bet: number; end?: HandEnd }[]; at?: number; // blackjack: `at`: the hand being played
};
// 'hit' 'stand' 'double' 'split' | 'draw:' and the places kept, 'draw:03' | 'open:' and a tile, 'open:12' | 'take'
// | 'film:western' 'film:monster'.
// 'back' is the server's alone: a round of Mines nobody opened a tile in gives the bet back.
export type Move = string;
export type Played = {
  view: View;
  staked: number; // coins, with what a double or a split added
  done: boolean;
  won: number; // hundredths of a coin; 0 until it is done
  can: string[]; // the moves there are, without tile, places or film
  jackpot: boolean; // the pot falls, whatever is in it
};

const has = <T>(list: readonly T[], x: unknown): x is T => (list as readonly unknown[]).includes(x);
// The choice as it counts, or null if there is no such thing.
export function readChoice(game: GameId, c: { risk?: unknown; rows?: unknown; mines?: unknown }): Choice | null {
  if (game === 'drop') return has(RISKS, c.risk) && has(ROW_COUNTS, c.rows) ? { risk: c.risk, rows: c.rows } : null;
  if (game === 'mines') return Number.isInteger(c.mines) && (c.mines as number) >= 1 && (c.mines as number) < TILES ? { mines: c.mines as number } : null;
  return {};
}
// The most a bet can bring, in hundredths of it, a jackpot apart. Mines ends before it would be too much.
export function mostPays(game: GameId, c: Choice): number {
  if (isSlot(game)) return SLOT_MOST[game];
  if (game === 'drop') return Math.max(...pockets(c.risk!, c.rows!));
  if (game === 'poker') return HAND_PAYS.royal;
  return game === 'blackjack' ? 800 : 0; // split, and both doubled
}
// The bets there are: none that could bring more than CASINO.mostWon.
export const betsFor = (game: GameId, c: Choice): number[] =>
  CASINO.bets.filter((b) => b * mostPays(game, c) <= CASINO.mostWon * 100 && (!isSlot(game) || b <= CASINO.pots[game].most));

export class BadMove extends Error {}

export function playRound(draw: Draw, game: GameId, bet: number, choice: Choice, moves: readonly Move[]): Played {
  const over = (view: View, won: number, staked = bet, jackpot = false): Played => ({ view, staked, done: true, won, can: [], jackpot });
  const still = (view: View, can: string[], staked = bet): Played => ({ view, staked, done: false, won: 0, can, jackpot: false });
  const none = () => {
    if (moves.length) throw new BadMove(game);
  };

  if (isSlot(game)) {
    const film = FILMS.find((f) => moves[0] === `film:${f}`);
    if (moves.length > 1 || (moves.length && !film)) throw new BadMove(moves[0]);
    const { spins, pays, jackpot, show } = playSlot(draw, game, bet, CASINO.pots[game].oneIn, film);
    if (film && !show) throw new BadMove(film);
    if (show && !film) return still({ spins, show }, ['film']); // and not a word about a jackpot
    return over({ spins, ...(show && { show }) }, pays * bet, bet, jackpot);
  }
  if (game === 'drop') {
    none();
    const { path, pocket, pays } = playDrop(draw, choice.risk!, choice.rows!);
    return over({ path, pocket }, pays * bet);
  }
  if (game === 'mines') {
    const laid = layMines(draw, choice.mines!);
    const ladder = mineLadder(choice.mines!, bet, CASINO.mostWon);
    const open: number[] = [];
    let end: Played | null = null;
    for (const move of moves) {
      if (end) throw new BadMove(move);
      const now = ladder[open.length - 1] ?? 0;
      if (move === 'take' && open.length) end = over({ open, now, laid }, now * bet);
      else if (move === 'back' && !open.length) end = over({ open, now: 100, laid }, 100 * bet);
      else {
        const tile = Number(/^open:(\d{1,2})$/.exec(move)?.[1] ?? -1);
        if (tile < 0 || tile >= TILES || open.includes(tile)) throw new BadMove(move);
        open.push(tile);
        if (laid.includes(tile)) end = over({ open, now: 0, laid }, 0);
        else if (open.length === ladder.length) end = over({ open, now: ladder[open.length - 1], laid }, ladder[open.length - 1] * bet);
      }
    }
    return end ?? still({ open, now: ladder[open.length - 1] ?? 0, next: ladder[open.length] }, open.length ? ['open', 'take'] : ['open']);
  }
  if (game === 'poker') {
    const from = pack(52);
    const dealt = take(draw, from, 0, 5);
    if (!moves.length) return still({ cards: dealt, hand: readHand(dealt) }, ['draw']);
    const kept = /^draw:(0?1?2?3?4?)$/.exec(moves[0])?.[1];
    if (kept === undefined || moves.length > 1) throw new BadMove(moves[0]);
    const held = [...kept].map(Number);
    const more = take(draw, from, 5, 5 - held.length);
    const cards = dealt.map((c, i) => (held.includes(i) ? c : more.shift()!));
    const hand = readHand(cards);
    return over({ cards, hand, held }, HAND_PAYS[hand] * bet);
  }
  const t = dealTable(draw, bet);
  for (const move of moves) {
    if (!has(tableCan(t), move)) throw new BadMove(move);
    moveTable(draw, t, move as BlackjackMove);
  }
  const staked = t.hands.reduce((n, h) => n + h.bet, 0);
  if (t.at >= 0) return still({ house: t.house.slice(0, 1), hands: t.hands.map(({ cards, bet }) => ({ cards, bet })), at: t.at }, tableCan(t), staked);
  const hands = t.hands.map((h) => ({ cards: h.cards, bet: h.bet, end: handEnd(t, h) }));
  return over({ house: t.house, hands, at: -1 }, hands.reduce((n, h) => n + h.bet * END_PAYS[h.end], 0), staked);
}

// The best without a decision, for a round nobody goes on with.
export const idleMove = (game: GameId, p: Played): Move =>
  isSlot(game) ? 'film:western' : game === 'mines' ? (p.view.open!.length ? 'take' : 'back') : game === 'poker' ? 'draw:01234' : 'stand';

// How big a result is: the light and the sound go up in these steps, for the one who plays
// and for those who see it. Never a win when no more came back than was bet.
export type WinStep = 'over' | 'win' | 'good' | 'big' | 'jackpot';
export function winStep(p: Pick<Played, 'staked' | 'won' | 'view'>): WinStep {
  if (p.view.jackpot) return 'jackpot';
  const times = p.won / 100 / p.staked;
  return times <= 1 ? 'over' : times < 5 ? 'win' : times < 20 ? 'good' : 'big';
}
