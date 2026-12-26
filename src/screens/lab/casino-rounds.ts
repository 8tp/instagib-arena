// Rounds for the lab, played by the server's own rules from a made-up row of numbers. A
// round is looked for that tells what is to be shown; nothing in it is changed.
import { playRound, type Choice, type GameId, type Played } from '../../game/casino/rules';
import type { Draw } from '../../game/casino/fair';
import { handTotal } from '../../game/casino/blackjack';
import { handCards } from '../../game/casino/poker';

const drawer = (seed: number): Draw => {
  let a = (seed * 2654435761) >>> 0;
  return (n) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
};
export const playSeed = (seed: number, game: GameId, bet: number, choice: Choice, moves: readonly string[] = []): Played => playRound(drawer(seed), game, bet, choice, moves);
// The first number whose round is `want`ed, for what comes often enough.
export function findSeed(game: GameId, bet: number, choice: Choice, want: (p: Played, seed: number) => boolean, tries = 60_000): number {
  for (let seed = 1; seed <= tries; seed++) if (want(playSeed(seed, game, bet, choice), seed)) return seed;
  throw new Error(`no such round of ${game}`);
}
// The Late Show at 50 coins, one number for each round that is worth a picture. They belong to
// the reels as they are: after a change there, look for others.
export const LATE: Record<string, number> = { loss: 7, back: 16, small: 25, good: 56, big: 97, two: 203, western: 10726, monster: 263616, soldout: 14525, quiet: 9951 };

// The other machines: what is to be seen, looked for.
export const DIGS = [6, 12, 8, 16, 2, 18, 22];
const times = (p: Played) => p.won / 100 / p.staked;
const SPINS: Record<string, (p: Played) => boolean> = {
  loss: (p) => !p.won && !p.jackpot, back: (p) => p.won > 0 && times(p) <= 1, small: (p) => times(p) > 1 && times(p) < 5, good: (p) => times(p) >= 5 && times(p) < 20,
  big: (p) => times(p) >= 20, jackpot: (p) => p.jackpot && !p.won, both: (p) => p.jackpot && p.won > 0,
};
const FALLS: Record<string, readonly number[]> = { low: [5, 7], low2: [6], mid: [4, 8], big: [11] };
const total = (p: Played, i = 0) => handTotal(p.view.hands![i].cards).total;
export function roundFor(game: GameId, name: string, bet: number, choice: Choice): number {
  if (game === 'double') return LATE[name] ?? (name === 'jackpot' ? findSeed(game, bet, choice, (p) => p.jackpot && !p.won && p.view.spins!.length === 1) : LATE.big);
  if (game === 'popcorn' || game === 'overcharge') return findSeed(game, bet, choice, SPINS[name] ?? SPINS.big);
  if (game === 'drop') return findSeed(game, bet, choice, (p) => choice.rows !== 12 || (FALLS[name] ?? FALLS.big).includes(p.view.pocket!));
  if (game === 'mines') return findSeed(game, bet, choice, (p, s) => { const q = could(s, bet, [...DIGS.map((d) => `open:${d}`), 'open:11'], game, choice); return !!q?.done && !q.won; });
  if (game === 'poker') return findSeed(game, bet, choice, (p, s) => { if (p.view.hand !== 'jacks') return false; const held = handCards(p.view.cards!, 'jacks'); return playSeed(s, game, bet, choice, [`draw:${held.join('')}`]).view.hand === (name === 'lose' ? 'jacks' : 'full-house'); });
  if (name === 'win') return findSeed(game, bet, choice, (p) => p.done && p.view.hands![0].end === 'blackjack' && p.view.house!.length === 2);
  if (name === 'pair') return findSeed(game, bet, choice, (p, s) => { if (p.done || total(p) !== 16 || !p.can.includes('split')) return false; const q = could(s, bet, ['split', 'hit', 'stand', 'hit', 'stand']); return !!q?.done && q.won > q.staked * 100 && total(q) > 16 && total(q, 1) > 16; }, 400_000);
  return findSeed(game, bet, choice, (p, s) => !p.done && total(p) === 11 && handTotal(p.view.house!.slice(0, 1)).total === 10 && winner(s, bet));
}
// null: those moves are not possible with this number.
const could = (s: number, bet: number, moves: readonly string[], game: GameId = 'blackjack', choice: Choice = {}): Played | null => { try { return playSeed(s, game, bet, choice, moves); } catch { return null; } };
const winner = (s: number, bet: number): boolean => { const q = could(s, bet, ['double']); return !!q && q.won > q.staked * 100 && q.view.house!.length > 2; };
