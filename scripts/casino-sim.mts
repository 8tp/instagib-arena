// What the corner does to a player's coins and to the coins of everybody (docs/casino.md).
// Plays the real rules with numbers from a fixed seed; nothing of the server is needed.
//   node --import tsx scripts/casino-sim.mts            (three minutes; one part alone: edge, day, hour, much, corner)
import { cardValue } from '../src/game/casino/blackjack';
import { blackjackBest } from '../src/game/casino/best-play';
import { rankOf, suitOf } from '../src/game/casino/cards';
import type { Draw } from '../src/game/casino/fair';
import { handCards } from '../src/game/casino/poker';
import { betsFor, GAME_NAMES, isSlot, playRound, type Choice, type GameId, type Move } from '../src/game/casino/rules';
import { SLOTS } from '../src/game/casino/slots';
import { CASINO } from '../src/game/economy-numbers';

// The same numbers again for the same place in the row: a round is played from its beginning.
let seed = 1;
const numbers = (from: number): Draw => {
  let a = from >>> 0;
  return (n) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * n);
  };
};
const luck = numbers(77);

type Way = { game: GameId; choice: Choice; secs: number; label: string };
const WAYS: Way[] = [
  { game: 'popcorn', choice: {}, secs: 3, label: 'Popcorn' },
  { game: 'double', choice: {}, secs: 4, label: 'The Late Show' },
  { game: 'overcharge', choice: {}, secs: 3, label: 'Overcharge' },
  { game: 'poker', choice: {}, secs: 8, label: 'Video poker, played simply' },
  { game: 'mines', choice: { mines: 3 }, secs: 8, label: 'Mines, 3 mines, taken after 3 tiles' },
  { game: 'blackjack', choice: {}, secs: 10, label: 'Blackjack, best play' },
  { game: 'drop', choice: { risk: 'low', rows: 12 }, secs: 2, label: 'Drop, low, 12 rows' },
  { game: 'drop', choice: { risk: 'high', rows: 16 }, secs: 2, label: 'Drop, high, 16 rows' },
];
const pots = Object.fromEntries(SLOTS.map((id) => [id, CASINO.pots[id].base as number]));
// One round to its end: what it cost and brought, in coins.
function round(w: Way, bet: number, purse: number): { staked: number; won: number; jackpot: number } {
  const from = (seed = (seed * 1664525 + 1013904223) >>> 0);
  const moves: Move[] = [];
  for (;;) {
    const p = playRound(numbers(from), w.game, bet, w.choice, moves);
    if (p.done) {
      let jackpot = 0;
      if (isSlot(w.game)) {
        pots[w.game] += bet * CASINO.pots[w.game].share;
        if (p.jackpot) [jackpot, pots[w.game]] = [pots[w.game], CASINO.pots[w.game].base];
      }
      return { staked: p.staked, won: p.won / 100 + jackpot, jackpot };
    }
    const v = p.view;
    if (isSlot(w.game)) moves.push(luck(2) ? 'film:western' : 'film:monster');
    else if (w.game === 'mines') moves.push(v.open!.length >= 3 ? 'take' : `open:${[...Array(25).keys()].filter((t) => !v.open!.includes(t))[Math.floor(luck(2 ** 31) / 2 ** 31 * (25 - v.open!.length))]}`);
    else if (w.game === 'blackjack') {
      const hand = v.hands![v.at!];
      moves.push(blackjackBest().move(hand, v.house![0], p.can.filter((m) => (m !== 'double' && m !== 'split') || purse >= p.staked + hand.bet)));
    } else {
      // What pays, four to a flush, or up to two high cards.
      const cards = v.cards!;
      let keep = handCards(cards, v.hand!);
      if (!keep.length) keep = [0, 1, 2, 3].map((s) => cards.flatMap((c, i) => (suitOf(c) === s ? [i] : []))).find((is) => is.length === 4) ?? [];
      if (!keep.length) keep = cards.flatMap((c, i) => (cards.some((d, j) => j !== i && rankOf(d) === rankOf(c)) ? [i] : []));
      if (!keep.length) keep = cards.flatMap((c, i) => (cardValue(c) >= 10 && rankOf(c) >= 9 ? [i] : [])).slice(0, 2);
      moves.push(`draw:${keep.join('')}`);
    }
  }
}
// Somebody who sits down with so many coins and plays so many rounds, or until the coins or the day's limit are gone.
function sitting(w: Way, coins: number, bet: number, rounds: number, jackpots = true): { left: number; bet: number; rounds: number } {
  let [left, all, played] = [coins, 0, 0];
  while (played < rounds && left >= bet && coins - left + bet <= CASINO.lossADay) {
    const r = round(w, bet, left);
    left += r.won - r.staked - (jackpots ? 0 : r.jackpot);
    all += r.staked;
    played += 1;
  }
  return { left, bet: all, rounds: played };
}
const at = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
const n0 = (x: number) => String(Math.round(x));
function table(title: string, coins: number, bet: (w: Way) => number, rounds: (w: Way) => number, people: number): void {
  console.log(`\n${title}\n| | bet | rounds | bet in all | kept on average | half have less than | nothing left | doubled | luckiest of 100 | of 1,000 |\n|---|---|---|---|---|---|---|---|---|---|`);
  for (const w of WAYS) {
    const all = Array.from({ length: people }, () => sitting(w, coins, bet(w), rounds(w)));
    const left = all.map((s) => s.left).sort((a, b) => a - b);
    const mean = (f: (s: (typeof all)[number]) => number) => all.reduce((n, s) => n + f(s), 0) / people;
    const share = (f: (x: number) => boolean) => `${((left.filter(f).length / people) * 100).toFixed(left.filter(f).length / people < 0.1 ? 1 : 0)} %`;
    console.log(`| ${[w.label, bet(w), n0(mean((s) => s.rounds)), n0(mean((s) => s.bet)), n0(mean((s) => s.left)), n0(at(left, 0.5)), share((x) => x < bet(w)), share((x) => x >= 2 * coins), n0(at(left, 0.99)), n0(at(left, 0.999))].join(' | ')} |`);
  }
}
const largest = (w: Way, upTo: number) => betsFor(w.game, w.choice).filter((b) => b <= upTo).at(-1)!;
// What comes back in the long run, jackpots with it: rounds of 25 for so many seconds each.
function edge(secs = 8): void {
  console.log('\nWhat comes back\n| | rounds | bet in all | comes back | give or take | the house keeps |\n|---|---|---|---|---|---|');
  for (const w of WAYS) {
    let [n, staked, sum, squares] = [0, 0, 0, 0];
    for (const end = Date.now() + secs * 1000; n % 1000 || Date.now() < end; n++) {
      const r = round(w, largest(w, 25), 1e9);
      const x = r.won - r.staked;
      [staked, sum, squares] = [staked + r.staked, sum + x, squares + x * x];
    }
    const pct = (x: number) => `${(x * 100).toFixed(2)} %`;
    console.log(`| ${[w.label, n0(n), n0(staked), pct(1 + sum / staked), pct((2 * Math.sqrt(squares - (sum * sum) / n)) / staked), pct(-sum / staked)].join(' | ')} |`);
  }
}
const parts: Record<string, () => void> = {
  edge,
  day: () => table('A day\'s coins: 600, bets of 25 (or the largest there is), at most 300 rounds', 600, (w) => largest(w, 25), () => 300, 1500),
  hour: () => table('Small bets for an hour: 600 coins, bets of 5', 600, () => 5, (w) => Math.round(3600 / w.secs), 400),
  much: () => table('Everything on it: 5,000 coins, the largest bet, until the day\'s limit or 300 rounds', 5000, (w) => largest(w, 250), () => 300, 1500),
  corner,
};
// The corner with so many people a day: 20 minutes each at two games, a bet one picks once
// (mostly small), 500 coins to lose. When a jackpot falls follows from the coins bet there.
function corner(): void {
  console.log('\nThe corner\n| people a day | bet a day | gone a day, without jackpots | of it into the pots | jackpots | Popcorn | The Late Show | Overcharge |\n|---|---|---|---|---|---|---|---|');
  const visits = 1600;
  let [bet, gone] = [0, 0];
  const at = Object.fromEntries(SLOTS.map((id) => [id, 0]));
  for (let i = 0; i < visits; i++) {
    const size = [5, 5, 10, 10, 10, 25, 25, 50][luck(8)];
    let purse = 500;
    for (let k = 0; k < 2; k++) {
      const w = WAYS[luck(WAYS.length)];
      const s = sitting(w, purse, largest(w, size), Math.round(600 / w.secs), false);
      bet += s.bet;
      gone += purse - s.left;
      if (isSlot(w.game)) at[w.game] += s.bet;
      purse = s.left;
    }
  }
  const every = (days: number) => (days >= 1 ? `every ${days.toFixed(1)} days` : `${(1 / days).toFixed(1)} a day`);
  for (const people of [5, 32]) {
    const a = (x: number) => (x / visits) * people;
    const often = SLOTS.map((id) => a(at[id]) / CASINO.pots[id].oneIn);
    const size = (id: (typeof SLOTS)[number], share: number) => n0(CASINO.pots[id].base - CASINO.pots[id].share * CASINO.pots[id].oneIn * Math.log(share));
    console.log(`| ${[people, n0(a(bet)), n0(a(gone)), n0(SLOTS.reduce((n, id) => n + a(at[id]) * (CASINO.pots[id].share + CASINO.pots[id].base / CASINO.pots[id].oneIn), 0)), every(1 / often.reduce((x, y) => x + y)),
      ...SLOTS.map((id, i) => `${n0(a(at[id]))} bet a day, ${every(1 / often[i])}: half over ${size(id, 0.5)}, a tenth over ${size(id, 0.1)}`)].join(' | ')} |`);
  }
}
for (const [name, run] of Object.entries(parts)) if (!process.argv[2] || process.argv[2] === name) run();
