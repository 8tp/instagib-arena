// The house of the games corner: takes a bet, plays the round, pays (docs/casino.md). The
// browser says "25 on this" and "keep 1 and 3"; everything else is decided here. No clock,
// no socket: casino-floor.ts brings the messages, puts each into a transaction of its own
// and says what happened once it is written.
import { CASINO } from '../src/game/economy-numbers';
import type { CasinoNo, CasinoPurse, CasinoRound, CasinoState, CasinoWhy } from '../src/game/casino/protocol';
import { BadMove, betsFor, GAMES, idleMove, isSlot, playRound, readChoice, type Choice, type GameId, type Played } from '../src/game/casino/rules';
import { isBlackjack } from '../src/game/casino/blackjack';
import { countHall } from './achievements';
import {
  accountOf, choiceText, countLoss, countOn, dayOf, drawOf, enter, feedPot, leftOf, openAt, openWith, readChoiceText, readMoves, type Account, type OpenRow,
} from './casino-book';
import { addCredits, econState, q } from './economy';

const DAY = 86_400_000;
// `over`: a round that has just ended, for the pots on show, the totals and the others in the Plaza.
export type Answer = { msg: CasinoRound | CasinoNo; over?: { game: GameId; played: Played; staked: number; won: number; jackpot: number; pot: number | null; feats: string[] } };

export function purseOf(playerId: string, now: number, a: Account = accountOf(playerId)): CasinoPurse {
  return { coins: econState(playerId).credits, change: a.change, left: leftOf(a, now), day: (dayOf(now) + 1) * DAY };
}
// Doubling and splitting only for who has the coins, and may lose them on the day it began (`left`).
function canNow(p: Played, purse: CasinoPurse, left: number): string[] {
  const more = p.view.hands?.[p.view.at ?? -1]?.bet ?? 0;
  return p.can.filter((m) => (m !== 'double' && m !== 'split') || more <= Math.min(purse.coins, left));
}
const playOf = (a: Account, r: Pick<OpenRow, 'n' | 'game' | 'bet'>, choice: Choice, moves: readonly string[]): Played =>
  playRound(drawOf(a.secret, a.yours, r.n), r.game, r.bet, choice, moves);

function wire(playerId: string, r: OpenRow, p: Played, now: number, more: Partial<CasinoRound> = {}): CasinoRound {
  const a = accountOf(playerId);
  const purse = purseOf(playerId, now, a);
  return {
    type: 'casino-round', n: r.n, step: readMoves(r.moves).length, game: r.game, bet: r.bet, ...readChoiceText(r.choice),
    staked: p.staked, done: p.done, can: canNow(p, purse, leftOf(a, r.began)), view: p.view, won: p.won, ...purse, next: a.n,
    ...(!p.done && { closes: r.at + CASINO.waitMs }), ...more,
  };
}
const openRound = (playerId: string, r: OpenRow | undefined, now: number): CasinoRound | null =>
  r ? wire(playerId, r, playOf(accountOf(playerId), r, readChoiceText(r.choice), readMoves(r.moves)), now) : null;

export const stateOf = (playerId: string, game: GameId | null, open: boolean, now: number): CasinoState => {
  const a = accountOf(playerId);
  return { type: 'casino', open, ...purseOf(playerId, now, a), next: a.n, round: game && openRound(playerId, openAt(playerId, game), now) };
};

export const isGame = (x: unknown): x is GameId => (GAMES as readonly unknown[]).includes(x);
const whole = (x: unknown): x is number => Number.isSafeInteger(x);

// What a round that is over counts for the achievements.
function deeds(playerId: string, game: GameId, { view, staked, won }: Played, jackpot: number, now: number): string[] {
  const natural = view.hands?.length === 1 && isBlackjack(view.hands[0].cards);
  return countHall(playerId, (was) => ({
    bet: (was.bet ?? 0) + staked, [`game:${game}`]: 1, ...(natural && { natural: 1 }), ...(view.hand === 'four' && { four: 1 }),
    ...(game === 'mines' && won >= staked * 1_000 && { steady: 1 }), ...(jackpot > 0 && { jackpot: 1 }),
  }), now);
}

// Everything back into the purse, the pot, the book. Inside the caller's transaction.
function finish(playerId: string, a: Account, r: OpenRow, p: Played, now: number, by: '' | 'time' | 'closed' = ''): Answer {
  const fed = isSlot(r.game) ? feedPot(r.game, r.bet, p.jackpot) : null;
  const jackpot = fed?.jackpot ?? 0;
  const all = a.change + p.won;
  const coins = Math.floor(all / 100) + jackpot;
  if (coins > 0 && !addCredits(playerId, coins)) throw new Error('casino: could not pay');
  q('UPDATE instagib_casino_accounts SET change = ? WHERE player_id = ?').run(all % 100, playerId);
  // What is won counts for the day it began, like the bet: yesterday's is no more room for today.
  countOn(playerId, -(p.won + jackpot * 100), r.began);
  enter(playerId, { n: r.n, at: now, game: r.game, bet: r.bet, staked: p.staked, won: p.won, jackpot, choice: r.choice, moves: r.moves, by });
  const won = p.won + jackpot * 100;
  const view = jackpot ? { ...p.view, jackpot } : p.view;
  return {
    msg: wire(playerId, r, { ...p, view, won }, now, by ? { by } : {}),
    over: { game: r.game, played: { ...p, view }, staked: p.staked, won: p.won, jackpot, pot: fed && fed.pot, feats: deeds(playerId, r.game, p, jackpot, now) },
  };
}

// What a browser has sent: every field may be anything.
type Sent = Readonly<Record<string, unknown>>;
export function placeBet(playerId: string, m: Sent, now: number): Answer {
  const no = (why: CasinoWhy, more: Partial<CasinoNo> = {}): Answer => ({ msg: { type: 'casino-no', what: 'bet', n: whole(m.n) ? m.n : 0, why, ...more } });
  if (!isGame(m.game)) return no('bet');
  const choice = readChoice(m.game, m);
  if (!choice || !whole(m.bet) || !betsFor(m.game, choice).includes(m.bet)) return no('bet');
  const a = accountOf(playerId);
  const open = openAt(playerId, m.game);
  if (m.n !== a.n) return no('old', { next: a.n, round: openRound(playerId, open, now) });
  if (open) return no('open', { next: a.n, round: openRound(playerId, open, now) });
  const purse = purseOf(playerId, now, a);
  if (m.bet > purse.coins) return no('coins', { ...purse, next: a.n });
  if (m.bet > purse.left) return no('limit', { ...purse, next: a.n });

  if (!addCredits(playerId, -m.bet)) throw new Error('casino: could not take the bet');
  countLoss(playerId, m.bet, now);
  q('UPDATE instagib_casino_accounts SET n = n + 1 WHERE player_id = ?').run(playerId);
  const row: OpenRow = { player_id: playerId, game: m.game, n: a.n, began: now, at: now, bet: m.bet, staked: m.bet, choice: choiceText(choice), moves: '' };
  const played = playOf(a, row, choice, []);
  if (played.done) return finish(playerId, accountOf(playerId), row, played, now);
  q('INSERT INTO instagib_casino_open (player_id, game, n, began, at, bet, staked, choice, moves) VALUES (@player_id, @game, @n, @began, @at, @bet, @staked, @choice, @moves)').run(row);
  return { msg: wire(playerId, row, played, now) };
}

// `game`: the one they sit at. A round of another one waits until they are back there.
export function makeMove(playerId: string, m: Sent, game: GameId, now: number): Answer {
  const n = whole(m.n) ? m.n : 0;
  const no = (why: CasinoWhy, more: Partial<CasinoNo> = {}): Answer => ({ msg: { type: 'casino-no', what: 'move', n, why, ...more } });
  const row = openWith(playerId, n);
  const a = accountOf(playerId);
  if (!row) return no('old', { next: a.n, round: openRound(playerId, openAt(playerId, game), now) });
  if (row.game !== game) return no('seat');
  if (now - row.at >= CASINO.waitMs) return closeRound(row, 'time', now); // too late, only nobody has come by yet
  const moves = readMoves(row.moves);
  if (m.step !== moves.length) return no('old', { next: a.n, round: openRound(playerId, row, now) });
  if (typeof m.move !== 'string' || !/^[a-z]{3,6}(:[a-z0-9]{0,7})?$/.test(m.move)) return no('move');
  const choice = readChoiceText(row.choice);
  const before = playOf(a, row, choice, moves);
  const what = m.move.split(':')[0];
  if (!before.can.includes(what)) return no('move');
  const purse = purseOf(playerId, now, a);
  if (!canNow(before, purse, leftOf(a, row.began)).includes(what)) return no((before.view.hands?.[before.view.at!].bet ?? 0) > purse.coins ? 'coins' : 'limit', { ...purse });
  let played: Played;
  try {
    played = playOf(a, row, choice, [...moves, m.move]);
  } catch (err) {
    if (err instanceof BadMove) return no('move');
    throw err;
  }
  return go(playerId, row, [...moves, m.move], played, now);
}
// Ends an open round, once: whatever is paid for it comes after this, in the same transaction.
function shut(row: OpenRow): void {
  if (q('DELETE FROM instagib_casino_open WHERE player_id = ? AND game = ? AND n = ?').run(row.player_id, row.game, row.n).changes !== 1) throw new Error('casino: that round is over');
}
// Writes what a move has led to; a double or a split is paid for first.
function go(playerId: string, row: OpenRow, moves: string[], p: Played, now: number, by: '' | 'time' | 'closed' = ''): Answer {
  const more = p.staked - row.staked;
  if (more > 0) {
    if (!addCredits(playerId, -more)) throw new Error('casino: could not take the second bet');
    countLoss(playerId, more, row.began);
  }
  const next: OpenRow = { ...row, at: now, staked: p.staked, moves: moves.join(' ') };
  if (p.done) {
    shut(row);
    return finish(playerId, accountOf(playerId), next, p, now, by);
  }
  q('UPDATE instagib_casino_open SET at = @at, staked = @staked, moves = @moves WHERE player_id = @player_id AND game = @game').run({ at: next.at, staked: next.staked, moves: next.moves, player_id: playerId, game: row.game });
  return { msg: wire(playerId, next, p, now) };
}
// For a round that can't be played to its end any more (its rules have changed under it):
// everything bet comes back.
export function giveBack(row: OpenRow): void {
  shut(row);
  if (!addCredits(row.player_id, row.staked)) throw new Error('casino: could not give the bet back');
  countOn(row.player_id, -row.staked * 100, row.began);
}
// An open round nobody goes on with, to its end without a decision.
export function closeRound(row: OpenRow, by: 'time' | 'closed', now: number): Answer {
  const [a, choice, moves] = [accountOf(row.player_id), readChoiceText(row.choice), readMoves(row.moves)];
  let played = playOf(a, row, choice, moves);
  while (!played.done) {
    moves.push(idleMove(row.game, played));
    played = playOf(a, row, choice, moves);
  }
  return go(row.player_id, row, moves, played, now, by);
}
