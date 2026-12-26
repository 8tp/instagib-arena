// Fair numbers of the games corner: the mapping, and that a browser playing a round again
// from the secret gets exactly what the server played (docs/casino.md, "Fair").
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { test } from 'node:test';
import { testEnv } from './helpers/server';

testEnv('casino-fair');
await import('../server/db');
const { drawOf, hashOf, newSecret } = await import('../server/casino-book');
const { drawFrom, pack, take } = await import('../src/game/casino/fair');
const { playRound, idleMove, betsFor, GAMES } = await import('../src/game/casino/rules');
const { addPromise, checkRound, promiseFor } = await import('../src/game/casino/check');
const { blackjackBest } = await import('../src/game/casino/best-play');
type Choice = import('../src/game/casino/rules').Choice;
type Past = import('../src/game/casino/protocol').CasinoPastRound;

const words = (...n: number[]) => { const b = Buffer.alloc(n.length * 4); n.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return b; };

test('numbers over the last whole multiple are thrown away', () => {
  // 2^32 = 3 × 1431655765 + 1: only the very last number is over.
  assert.equal(drawFrom(() => words(0xffffffff, 5))(3), 2);
  assert.equal(drawFrom(() => words(0xfffffffe, 5))(3), 0xfffffffe % 3);
  assert.equal(drawFrom((i) => words(...(i === 0 ? [0xffffffff, 0xffffffff] : [7])))(5), 2, 'into the next block');
  assert.equal(drawFrom(() => words(0xffffffff))(2 ** 32), 0xffffffff);
  for (const n of [0, -1, 1.5, NaN, 2 ** 32 + 1]) assert.throws(() => drawFrom(() => words(1))(n));
});

test('the numbers are HMAC-SHA256 of "yours:n:block", and the hash is of the secret as text', () => {
  const [secret, yours] = ['ab'.repeat(32), 'me'];
  const first = createHmac('sha256', secret).update('me:7:0').digest();
  const second = createHmac('sha256', secret).update('me:7:1').digest();
  const draw = drawOf(secret, yours, 7);
  for (let i = 0; i < 8; i++) assert.equal(draw(2 ** 32), first.readUInt32BE(i * 4));
  assert.equal(draw(2 ** 32), second.readUInt32BE(0));
  assert.equal(hashOf(secret), createHash('sha256').update(secret, 'utf8').digest('hex'));
  const [a, b] = [newSecret(), newSecret()];
  assert.match(a.secret, /^[0-9a-f]{64}$/);
  assert.equal(a.hash, hashOf(a.secret));
  assert.notEqual(a.secret, b.secret);
});

test('each of them is as likely as the others', () => {
  for (const n of [2, 13, 25, 52]) {
    const draw = drawOf(`even${n}`, 'x', 1);
    const seen = new Array<number>(n).fill(0);
    const many = 40_000;
    for (let i = 0; i < many; i++) seen[draw(n)] += 1;
    const odd = seen.reduce((sum, k) => sum + (k - many / n) ** 2 / (many / n), 0); // chi squared, n - 1
    assert.ok(odd < n - 1 + 5 * Math.sqrt(2 * (n - 1)), `${n}: ${odd}`);
  }
  // Every place in the pack for every card.
  const at = Array.from({ length: 5 }, () => new Array<number>(5).fill(0));
  const draw = drawOf('mix', 'x', 1);
  for (let i = 0; i < 20_000; i++) take(draw, pack(5), 0, 5).forEach((card, place) => { at[card][place] += 1; });
  for (const row of at) for (const k of row) assert.ok(Math.abs(k - 4_000) < 300, String(k));
});

test('the browser plays every round again and gets the same, and notices what is not', async () => {
  const pick = drawOf('test', 'choices', 1);
  const { secret, hash } = newSecret();
  const kept = [{ from: 1, hash, yours: 'me-1' }];
  let n = 0;
  let shows = 0;
  for (const game of GAMES) for (let i = 0; i < 30 || (game === 'double' && shows < 5); i++) {
    const choice: Choice = game === 'drop' ? { risk: (['low', 'middle', 'high'] as const)[pick(3)], rows: ([8, 12, 16] as const)[pick(3)] } : game === 'mines' ? { mines: 1 + pick(24) } : {};
    const bets = betsFor(game, choice);
    const bet = bets[pick(bets.length)];
    n += 1;
    const moves: string[] = [];
    let p = playRound(drawOf(secret, 'me-1', n), game, bet, choice, moves);
    if (game === 'double' && p.done && i >= 30) continue; // enough of those without a show
    if (p.view.show) shows += 1;
    while (!p.done) {
      const free = game === 'mines' ? [...Array(25).keys()].filter((t) => !p.view.open!.includes(t)) : [];
      moves.push(game === 'mines' && pick(4) ? `open:${free[pick(free.length)]}`
        : game === 'poker' ? `draw:${[0, 1, 2, 3, 4].filter(() => pick(2)).join('')}`
        : game === 'double' ? `film:${(['western', 'monster'] as const)[pick(2)]}`
        : game === 'blackjack' ? blackjackBest().move(p.view.hands![p.view.at!], p.view.house![0], p.can) : idleMove(game, p));
      p = playRound(drawOf(secret, 'me-1', n), game, bet, choice, moves);
    }
    const jackpot = p.jackpot ? 700 : 0;
    const past: Past = { n, at: 0, game, ...choice, bet, staked: p.staked, won: p.won + jackpot * 100, jackpot, moves, view: jackpot ? { ...p.view, jackpot } : p.view, hash, yours: 'me-1', secret };
    const over = JSON.parse(JSON.stringify(past)) as Past; // as it arrives
    const seen = await checkRound(over, kept);
    assert.deepEqual([seen!.promised, seen!.round], [true, true], `${game} ${n}`);
    assert.equal((await checkRound({ ...over, won: over.won + 1 }, kept))!.round, false, 'another win');
    assert.equal((await checkRound(over, [{ ...kept[0], hash: hashOf('other') }]))!.promised, false, 'another secret than promised, whatever comes along with the answer');
    assert.equal((await checkRound(over, [{ ...kept[0], yours: 'me-2' }]))!.promised, false, 'not the number the player chose');
    assert.equal((await checkRound(over, []))!.promised, null, 'nothing was written down here');
    if (over.view.show) {
      const other = moves[0] === 'film:western' ? 'film:monster' : 'film:western';
      assert.equal((await checkRound({ ...over, moves: [other] }, kept))!.round, false, 'the other film');
      over.view.spins![1].stops[0] ^= 1;
      assert.equal((await checkRound(over, kept))!.round, false, 'another roll');
      over.view.spins![1].stops[0] ^= 1;
    }
    assert.equal(await checkRound({ ...over, secret: null }, kept), null);
  }
});

test('what the browser writes down: a hash counts from the round after it was told, not before', () => {
  let list = addPromise([], { next: 5, hash: 'a', yours: 'x' });
  list = addPromise(list, { next: 9, hash: 'a', yours: 'x' });
  assert.deepEqual(list, [{ from: 5, hash: 'a', yours: 'x' }], 'the same again is nothing new');
  list = addPromise(list, { next: 12, hash: 'b', yours: 'x' });
  assert.deepEqual([4, 5, 11, 12, 99].map((n) => promiseFor(list, n)?.hash), [undefined, 'a', 'a', 'b', 'b']);
  assert.deepEqual(addPromise(list, { next: 12, hash: 'b', yours: 'y' }).map((p) => p.yours), ['x', 'y'], 'changed twice before a round');
});
