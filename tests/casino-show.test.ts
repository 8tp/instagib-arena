// What the windows of the corner make of a round: how long it takes there (the others hear of
// it only then), and that the coins counted on the screen are the coins of the purse.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Draw } from '../src/game/casino/fair';
import { playRound, type Choice, type GameId, type Played } from '../src/game/casino/rules';
import { showsFor } from '../src/game/casino/show';
import { FILMS } from '../src/game/casino/slots';
import { showOf, spinOf } from '../src/screens/casino/late-show/rolls';
import { trioOf } from '../src/screens/casino/trio/rolls';
import { seeded } from '../scripts/casino-returns.mts';

const ms = (game: GameId, p: Played, how: Choice = {}): number => showsFor({ game, risk: how.risk, view: p.view });
const rounds = (n: number, game: GameId, bet: number, how: Choice, moves: string[] = []): Played[] => Array.from({ length: n }, (_, i) => { const draw: Draw = seeded(i + 1); return playRound(draw, game, bet, how, moves); });

test('a result takes its time, and no more than the corner waits', () => {
  for (const p of rounds(200, 'double', 25, {}).filter((r) => r.done)) assert.ok(ms('double', p) >= 1300 && ms('double', p) < 9000, `${ms('double', p)}`);
  for (const game of ['popcorn', 'overcharge'] as const) for (const p of rounds(2000, game, 25, {})) {
    assert.equal(ms(game, p), 1040, game);
    // A jackpot comes after what the reels brought, a big win counted first.
    const pot = ms(game, { ...p, view: { ...p.view, jackpot: 300 } });
    assert.equal(pot, p.won >= 2000 * 25 ? 9300 : p.won ? 6100 : 5050, game);
  }
  for (const rows of [8, 12, 16] as const) for (const p of rounds(30, 'drop', 25, { risk: 'high', rows })) assert.ok(ms('drop', p, { risk: 'high', rows }) > rows * 100 && ms('drop', p, { risk: 'high', rows }) < 5000);
  for (const p of rounds(60, 'poker', 25, {}, ['draw:'])) assert.equal(ms('poker', p), 1100);
  for (const p of rounds(200, 'blackjack', 25, {}).filter((r) => r.done)) assert.ok(ms('blackjack', p) >= 1400, 'dealt and over: every card is seen first');
});

test('a film is told when its total is there, and its rolls add up to it', () => {
  let films = 0;
  for (let seed = 1; films < 40 && seed < 60_000; seed++) {
    const first = playRound(seeded(seed), 'double', 25, {}, []);
    if (first.done) continue;
    films += 1;
    const film = FILMS[films % 2];
    const p = playRound(seeded(seed), 'double', 25, {}, [`film:${film}`]);
    const rolls = p.view.spins!.length - 1;
    assert.ok(ms('double', p) > 3000 + rolls * 1000 && ms('double', p) <= 120_000, `${rolls} rolls: ${ms('double', p)}`);
    const got = Math.floor(p.won / 100);
    const plan = showOf(p, 25, got);
    assert.equal(plan.won, got);
    assert.equal(plan.first + plan.list.reduce((n, r) => n + r.coins, 0), got, 'no half coin gets lost or comes from nowhere');
  }
  assert.equal(films, 40);
});

test('what is counted is what the purse goes up by', () => {
  const half = rounds(3000, 'double', 25, {}).find((p) => p.done && p.won % 100 === 50 && p.won > 5000)!;
  assert.equal(spinOf(half, 25, Math.floor(half.won / 100) + 1).won, Math.floor(half.won / 100) + 1, 'with the half of the round before');
  const quarter = rounds(3000, 'double', 5, {}).find((p) => p.done && p.won > 0 && p.won < 100);
  if (quarter) assert.equal(spinOf(quarter, 5, 0).tier, 'none', 'nothing came, nothing is said');
});

test('three reels show what was drawn: every line that pays, and nothing where nothing came', () => {
  for (const game of ['popcorn', 'overcharge'] as const) for (const p of rounds(2000, game, 25, {})) {
    const roll = trioOf(game, p, 25, Math.floor(p.won / 100));
    assert.equal(roll.lines.length > 0, p.won > 0, game);
    assert.equal(roll.tier === 'none', p.won === 0, game);
    assert.equal(roll.tier === 'back', p.won > 0 && p.won <= p.staked * 100, 'no more than was bet is never a win');
    roll.reels.forEach((strip, i) => assert.deepEqual(strip.slice(0, 3), roll.grid[i], 'the strip that runs ends in what stands there'));
  }
});
