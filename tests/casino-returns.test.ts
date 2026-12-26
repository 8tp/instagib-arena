// What each game of the corner gives back, calculated again from the reels, tables and
// rules it plays with, against what its "i" page says (src/game/casino/odds.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { everyHand, everyWindow, filmGives, manyShows, seeded } from '../scripts/casino-returns.mts';
import { blackjackBest } from '../src/game/casino/best-play';
import { pocketChance, pockets, RISKS, ROW_COUNTS } from '../src/game/casino/drop';
import { mineLadder, minePays, safeChance, TILES } from '../src/game/casino/mines';
import { dropGives, GIVES, lineOdds, POKER_ONE_IN, showOneIn, SHOWS } from '../src/game/casino/odds';
import { HANDS } from '../src/game/casino/poker';
import { betsFor, GAMES, mostPays, type Choice, type GameId } from '../src/game/casino/rules';
import { FILMS, MACHINES, playShow, SLOT_MOST, SLOTS } from '../src/game/casino/slots';
import { CASINO } from '../src/game/economy-numbers';

const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);

for (const id of SLOTS) test(`${id}: every window there is`, () => {
  const m = MACHINES[id];
  const w = everyWindow(m);
  const pot = CASINO.pots[id];
  const films = m.show ? FILMS.map((film) => ({ film, ...filmGives(id, film, w.opens, 800_000) })) : [];
  const shows = films.reduce((n, f) => n + f.gives, 0) / (films.length || 1);
  near(w.base + shows + (pot.share + pot.base / pot.oneIn) * 100, GIVES[id], 0.12, 'gives');
  if (m.show) {
    near(films[0].gives, films[1].gives, 0.3, 'both films give the same');
    for (const { film, off, paid } of films) {
      const says = SHOWS[film];
      assert.ok(off < 0.05, `${film}: ${off}`);
      near(paid.reduce((n, x) => n + x, 0) / paid.length / 100, says.average, 0.3, `${film}: on average`);
      near(paid[paid.length / 2] / 100, says.half, 0.5, `${film}: half`);
      near(paid[Math.floor(paid.length * 0.99)] / 100, says.hundredth, 6, `${film}: one in a hundred`);
      near(paid.filter((x) => x === m.show!.pays).length / paid.length, 1 / says.soldOut, 0.001, `${film}: sold out`);
    }
    near(1 / (w.opens[3] + w.opens[4] + w.opens[5]), showOneIn(id), 1e-6, 'opens');
    assert.ok(w.top <= m.show.pays);
  }
  assert.equal(m.show?.pays ?? w.top, SLOT_MOST[id]);
  // The lines one by one add up to the same.
  near(lineOdds(id).reduce((n, l) => n + l.pays / l.oneIn, 0) * m.lines.length, w.base, 1e-6, 'line by line');
});

test('the quick way to play shows is the one of the game', () => {
  for (const film of FILMS) for (const rolls of [8, 12, 20]) {
    const [quick, game] = [seeded(5), seeded(5)];
    const { paid } = manyShows('double', film, rolls, 1_500, quick);
    paid.forEach((x, i) => assert.equal(playShow(game, 'double', film, rolls, 20_000).pays, x, `${film} ${rolls} ${i}`));
  }
});

test('Drop: every table, and the balls add up', () => {
  for (const risk of RISKS) for (const rows of ROW_COUNTS) {
    const pays = pockets(risk, rows);
    assert.equal(pays.length, rows + 1);
    assert.deepEqual(pays, [...pays].reverse());
    near(pays.reduce((n, _, i) => n + pocketChance(rows, i), 0), 1, 1e-12, 'chances');
    near(dropGives(risk, rows), GIVES.drop, 0.05, `${risk} ${rows}`);
  }
});

test('Mines: never over 98 %, and never much under it, whenever one stops', () => {
  for (let mines = 1; mines < TILES; mines++) for (let open = 1; open <= mineLadder(mines, 5, CASINO.mostWon).length; open++) {
    const gives = minePays(mines, open) * safeChance(mines, open);
    assert.ok(gives <= GIVES.mines + 1e-9 && gives > 97.2, `${mines} mines, ${open} open: ${gives}`);
  }
});

test('blackjack: the best way to play', () => near(blackjackBest().gives * 100, GIVES.blackjack, 0.05, 'gives'));

test('poker: every hand with every way to hold it', () => {
  const all = everyHand();
  near(all.gives * 100, GIVES.poker, 0.05, 'gives');
  HANDS.slice(0, -1).forEach((hand, i) => near(all.oneIn[i], POKER_ONE_IN[hand as keyof typeof POKER_ONE_IN], 0.51, hand));
});

test('no bet can bring more than the largest win, and every game has small ones', () => {
  const choices = (game: GameId): Choice[] => game === 'drop' ? RISKS.flatMap((risk) => ROW_COUNTS.map((rows) => ({ risk, rows })))
    : game === 'mines' ? Array.from({ length: 24 }, (_, i) => ({ mines: i + 1 })) : [{}];
  for (const game of GAMES) for (const c of choices(game)) {
    const bets = betsFor(game, c);
    assert.ok(bets.includes(5) && bets.includes(10), `${game} ${JSON.stringify(c)}`);
    for (const bet of bets) {
      const most = game === 'mines' ? mineLadder(c.mines!, bet, CASINO.mostWon).at(-1)! : mostPays(game, c);
      assert.ok(most > 100 && (most * bet) / 100 <= CASINO.mostWon, `${game} ${JSON.stringify(c)} ${bet}`);
    }
  }
});
