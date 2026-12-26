// The house of the games corner (server/casino.ts): one step a bet, every trick with the
// messages, open rounds, the day's limit, jackpots, and that no coin is made or lost.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { account, testEnv } from './helpers/server';

testEnv('casino');
await import('../server/db');
const { sqlite } = await import('../server/sqlite');
const { econState } = await import('../server/economy');
const book = await import('../server/casino-book');
const house = await import('../server/casino');
const { CASINO } = await import('../src/game/economy-numbers');
const { GAMES, betsFor, playRound, winStep } = await import('../src/game/casino/rules');
const { machineOf, MACHINES, readWindow, windowOf } = await import('../src/game/casino/slots');
const { handTotal } = await import('../src/game/casino/blackjack');
type Round = import('../src/game/casino/protocol').CasinoRound;
type No = import('../src/game/casino/protocol').CasinoNo;
type GameId = import('../src/game/casino/rules').GameId;
type Choice = import('../src/game/casino/rules').Choice;

const NOON = Date.UTC(2026, 11, 25, 12);
let made = 0;
async function guest(credits = 1_000): Promise<string> {
  const id = `c${(made += 1)}`;
  await account(id, `Gambler${made}`);
  sqlite.prepare('UPDATE instagib_stats SET credits = ?, econ_v3 = 1 WHERE player_id = ?').run(credits, id);
  return id;
}
const coins = (id: string) => econState(id).credits;
const step = <T,>(f: () => T): T => sqlite.transaction(f)();
const place = (id: string, m: Record<string, unknown>, now = NOON) => step(() => house.placeBet(id, m, now)).msg;
const bet = (id: string, game: GameId, coins_: number, more: Choice = {}, now = NOON): Round => {
  const m = place(id, { n: book.accountOf(id).n, game, bet: coins_, ...more }, now);
  assert.equal(m.type, 'casino-round', JSON.stringify(m));
  return m as Round;
};
const refused = (m: Round | No): No['why'] => { assert.equal(m.type, 'casino-no', JSON.stringify(m)); return (m as No).why; };
const move = (id: string, r: { n: number; step: number; game: GameId }, what: unknown, now = NOON) => step(() => house.makeMove(id, { n: r.n, step: r.step, move: what }, r.game, now)).msg;
// A secret with which the next round of this player comes out as wanted.
function wish(id: string, game: GameId, bet_: number, choice: Choice, ok: (p: ReturnType<typeof playRound>) => boolean, moves: string[] = []): void {
  const a = book.accountOf(id);
  for (let i = 0; i < 200_000; i++) {
    const secret = `wish-${i}`;
    try {
      if (!ok(playRound(book.drawOf(secret, a.yours, a.n), game, bet_, choice, moves))) continue;
    } catch { continue; } // not possible with these cards
    sqlite.prepare('UPDATE instagib_casino_accounts SET secret = ? WHERE player_id = ?').run(secret, id);
    return;
  }
  throw new Error('no such secret');
}

test('a bet is one step: coins, result, pay, book', async () => {
  const id = await guest();
  const r = bet(id, 'popcorn', 25);
  assert.deepEqual([r.n, r.next, r.step, r.done, r.staked], [1, 2, 0, true, 25]);
  assert.equal(coins(id), 1_000 - 25 + Math.floor(r.won / 100));
  assert.equal(r.coins, coins(id));
  assert.equal(r.change, r.won % 100);
  const [past] = book.pastRounds(id, 99);
  assert.deepEqual([past.n, past.game, past.bet, past.won], [1, 'popcorn', 25, r.won]);
  assert.deepEqual(book.pastRound(id, 1)!.view, r.view);
});

test('the same bet sent twice, a hundred times, or with a made-up number bets once', async () => {
  const id = await guest();
  const m = { n: 1, game: 'drop', bet: 10, risk: 'low', rows: 8 };
  assert.equal(place(id, m).type, 'casino-round');
  const after = coins(id);
  for (let i = 0; i < 100; i++) {
    const again = place(id, m) as No;
    assert.equal(refused(again), 'old');
    assert.equal(again.next, 2, 'and says which is next');
  }
  for (const n of [0, 3, -1, 1.5, '2', null, undefined, NaN, Infinity, {}, [2]]) assert.equal(refused(place(id, { ...m, n })), 'old');
  assert.equal(coins(id), after);
});

test('no bet but the ones there are', async () => {
  const id = await guest(100_000);
  const n = 1;
  for (const b of [0, -5, -250, 1, 7, 5.5, 0.1, 1e9, NaN, Infinity, '5', null, undefined, [5], { valueOf: () => 5 }, true]) assert.equal(refused(place(id, { n, game: 'mines', mines: 3, bet: b })), 'bet', String(b));
  assert.equal(refused(place(id, { n, game: 'overcharge', bet: 50 })), 'bet', 'too large for this machine');
  assert.equal(refused(place(id, { n, game: 'drop', risk: 'high', rows: 16, bet: 25 })), 'bet', 'a thousand times 25 is over the largest win');
  for (const more of [{}, { mines: 0 }, { mines: 25 }, { mines: -1 }, { mines: 2.5 }, { mines: '3' }]) assert.equal(refused(place(id, { n, game: 'mines', bet: 5, ...more })), 'bet');
  for (const more of [{}, { risk: 'high' }, { risk: 'none', rows: 8 }, { risk: 'low', rows: 9 }, { risk: '__proto__', rows: 8 }]) assert.equal(refused(place(id, { n, game: 'drop', bet: 5, ...more })), 'bet');
  for (const game of ['', 'plinko', 'constructor', null, 3, ['popcorn']]) assert.equal(refused(place(id, { n, game, bet: 5 })), 'bet');
  assert.equal(coins(id), 100_000);
  assert.equal(book.accountOf(id).n, 1);
});

test('not more than one has: also for a double and a split', async () => {
  const id = await guest(9);
  assert.equal(refused(place(id, { n: 1, game: 'popcorn', bet: 10 })), 'coins');
  sqlite.prepare('UPDATE instagib_stats SET credits = 30 WHERE player_id = ?').run(id);
  wish(id, 'blackjack', 25, {}, (p) => !p.done && p.can.includes('split'));
  const r = bet(id, 'blackjack', 25);
  assert.equal(coins(id), 5);
  assert.deepEqual(r.can, ['hit', 'stand'], 'not even offered');
  assert.equal(refused(move(id, r, 'double')), 'coins');
  assert.equal(refused(move(id, r, 'split')), 'coins');
  assert.equal(coins(id), 5);
});

test('one open round a game; other games go on beside it', async () => {
  const id = await guest();
  const r = bet(id, 'mines', 5, { mines: 3 });
  assert.equal(r.done, false);
  const second = place(id, { n: r.next, game: 'mines', bet: 5, mines: 3 }) as No;
  assert.equal(refused(second), 'open');
  assert.equal(second.round!.n, r.n, 'with the one that is open');
  const poker = bet(id, 'poker', 5);
  assert.equal(poker.n, r.n + 1);
  assert.equal(coins(id), 990);
  assert.equal((move(id, r, 'open:0') as Round).step, 1);
});

test('hidden things are not in any answer', async () => {
  const id = await guest(50_000);
  for (let i = 0; i < 60; i++) {
    const m = bet(id, 'mines', 5, { mines: 12 });
    assert.deepEqual(Object.keys(m.view).sort(), ['next', 'now', 'open']);
    const secret = book.accountOf(id).secret;
    for (const x of [m, house.stateOf(id, 'mines', true, NOON), book.fairOf(id)]) assert.ok(!JSON.stringify(x).includes(secret), 'the secret');
    let mine = m;
    while (!mine.done) {
      mine = move(id, mine, mine.view.open!.length === 2 ? 'take' : `open:${[...Array(25).keys()].find((t) => !mine.view.open!.includes(t))}`) as Round;
      if (!mine.done) assert.equal(mine.view.laid, undefined);
    }
    assert.equal(mine.view.laid!.length, 12, 'shown at the end');
    let b = bet(id, 'blackjack', 5);
    if (!b.done) assert.equal(b.view.house!.length, 1, 'one card of the house');
    while (!b.done) b = move(id, b, 'stand') as Round;
    assert.ok(b.view.house!.length >= 2);
    const p = bet(id, 'poker', 5);
    assert.deepEqual(Object.keys(p.view).sort(), ['cards', 'hand']);
    assert.equal(p.view.cards!.length, 5);
    move(id, p, 'draw:');
  }
  assert.equal(book.pastRound(id, book.accountOf(id).n), null, 'nor of a round that is not over');
});

test('moves: old, doubled, impossible and made-up ones do nothing', async () => {
  const id = await guest();
  wish(id, 'mines', 5, { mines: 5 }, (p) => !p.done, ['open:1', 'open:2']);
  const r = bet(id, 'mines', 5, { mines: 5 });
  assert.equal(refused(move(id, r, 'take')), 'move', 'nothing to take yet');
  const one = move(id, r, 'open:1') as Round;
  assert.equal(refused(move(id, r, 'open:1')), 'old', 'sent twice');
  assert.equal(refused(move(id, r, 'open:2')), 'old', 'two in the same step: only the first');
  for (const m of ['open:1', 'open:25', 'open:-1', 'open:', 'open', 'open:01x', 'back', 'hit', 'draw:', '', 'take:', 'take take', 'open:2 take', null, 7, {}, ['take'], 'a'.repeat(9_000)]) assert.equal(refused(move(id, one, m)), 'move', String(m).slice(0, 20));
  assert.equal(refused(move(id, { ...one, n: 77 }, 'take')), 'old');
  assert.equal(refused(move(id, { ...one, game: 'poker' }, 'take')), 'seat', 'from another machine');
  const other = await guest();
  assert.equal(refused(move(other, one, 'take')), 'old', 'somebody else\'s round');
  const two = move(id, one, 'open:2') as Round;
  const done = move(id, two, 'take') as Round;
  assert.ok(done.done);
  assert.equal(done.won, two.view.now! * 5);
  assert.equal(refused(move(id, two, 'take')), 'old', 'taken once');
  assert.equal(coins(id), 995 + Math.floor(done.won / 100));
});

test('poker: any cards kept, once', async () => {
  const id = await guest();
  const r = bet(id, 'poker', 5);
  for (const m of ['draw:5', 'draw:00', 'draw:10', 'draw:012345', 'draw', 'hit']) assert.equal(refused(move(id, r, m)), 'move', m);
  const done = move(id, r, 'draw:13') as Round;
  assert.deepEqual([done.view.cards![1], done.view.cards![3], done.view.held], [r.view.cards![1], r.view.cards![3], [1, 3]]);
  assert.equal(new Set([...done.view.cards!, r.view.cards![0], r.view.cards![2], r.view.cards![4]]).size, 8, 'a thrown card does not come back');
  assert.equal(refused(move(id, r, 'draw:')), 'old');
});

test('blackjack: 3 to 2, half coins kept, a split and two doubles', async () => {
  const id = await guest();
  wish(id, 'blackjack', 5, {}, (p) => p.done && p.won === 1250);
  const natural = bet(id, 'blackjack', 5);
  assert.deepEqual([natural.won, natural.coins, natural.change, winStep(natural)], [1250, 1_007, 50, 'win']);
  wish(id, 'blackjack', 5, {}, (p) => p.done && p.won === 1250);
  assert.deepEqual([bet(id, 'blackjack', 5).coins, book.accountOf(id).change], [1_015, 0], 'two halves make a coin');
  const all = ['split', 'double', 'double'];
  wish(id, 'blackjack', 5, {}, (p) => p.done && p.won === 4_000, all);
  let r = bet(id, 'blackjack', 5);
  for (const m of all) r = move(id, r, m) as Round;
  assert.deepEqual([r.done, r.staked, r.won, r.coins], [true, 20, 4_000, 1_015 + 20]);
  assert.deepEqual(r.view.hands!.map((h) => [h.bet, h.end]), [[10, 'won'], [10, 'won']]);
  assert.ok(handTotal(r.view.house!).total >= 17);
});

test('at most so much is lost in a day; a win gives room, midnight begins again', async () => {
  const id = await guest(50_000);
  book.accountOf(id);
  step(() => book.countLoss(id, 1_990, NOON));
  assert.equal(book.coinsLeft(id, NOON), 10);
  const no = place(id, { n: 1, game: 'mines', mines: 24, bet: 25 }) as No;
  assert.deepEqual([refused(no), no.left], ['limit', 10]);
  wish(id, 'mines', 10, { mines: 24 }, (p) => p.done && p.won === 0, ['open:3']);
  const lost = move(id, bet(id, 'mines', 10, { mines: 24 }), 'open:3') as Round;
  assert.equal(lost.left, 0);
  assert.equal(refused(place(id, { n: 2, game: 'mines', mines: 24, bet: 5 })), 'limit');
  assert.equal(refused(place(id, { n: 2, game: 'blackjack', bet: 5 })), 'limit');
  assert.equal(lost.day, Date.UTC(2026, 11, 26));
  assert.equal(bet(id, 'mines', 250, { mines: 24 }, lost.day).left, 1_750, 'a new day');
  wish(id, 'drop', 10, { risk: 'high', rows: 8 }, (p) => p.won === 28_000);
  assert.equal(bet(id, 'drop', 10, { risk: 'high', rows: 8 }, lost.day).left, 1_750 - 10 + 280, 'what is won may be lost again');
});

test('the limit also stops a double, and yesterday\'s win is no room for today', async () => {
  const id = await guest(50_000);
  book.accountOf(id);
  wish(id, 'blackjack', 100, {}, (p) => !p.done);
  step(() => book.countLoss(id, 1_850, NOON));
  const r = bet(id, 'blackjack', 100);
  assert.ok(!r.can.includes('double'));
  assert.equal(refused(move(id, r, 'double')), 'limit');
  const day = Date.UTC(2026, 11, 26);
  step(() => book.countLoss(id, 500, day + 1));
  let end = r;
  while (!end.done) end = move(id, end, 'stand', day + 2) as Round;
  assert.equal(end.left, 1_500);
});

test('a case battle counts here too, and goes back with its own transaction', async () => {
  const id = await guest();
  assert.equal(book.coinsLeft(id, NOON), CASINO.lossADay, 'nobody knows them yet');
  assert.throws(() => step(() => { book.countLoss(id, 300, NOON); throw new Error('their swap failed'); }));
  assert.equal(book.coinsLeft(id, NOON), CASINO.lossADay);
  step(() => book.countLoss(id, 300, NOON));
  assert.equal(book.coinsLeft(id, NOON), CASINO.lossADay - 300);
});

test('jackpots: every bet feeds its own pot, one that falls is paid once and begins again', async () => {
  const [a, b] = [await guest(50_000), await guest(50_000)];
  const pot = () => Number(sqlite.prepare(`SELECT pot FROM instagib_casino_pots WHERE game = 'popcorn'`).pluck().get());
  const others = () => sqlite.prepare(`SELECT pot FROM instagib_casino_pots WHERE game <> 'popcorn' ORDER BY game`).pluck().all();
  const [was, rest] = [pot(), others()];
  book.accountOf(b);
  for (let i = 0; i < 20; i++) { wish(a, 'popcorn', 5, {}, (p) => !p.jackpot); bet(a, 'popcorn', 5); }
  assert.equal(pot(), was + 20 * 5 * 2, '2 % of each, to the hundredth');
  wish(b, 'popcorn', 25, {}, (p) => p.jackpot);
  const before = pot();
  const won = bet(b, 'popcorn', 25);
  const jackpot = Math.floor((before + 50) / 100);
  assert.equal(won.view.jackpot, jackpot);
  assert.equal(winStep(won), 'jackpot');
  assert.equal(won.coins, 50_000 - 25 + Math.floor(won.won / 100));
  assert.ok(won.won >= jackpot * 100);
  assert.equal(pot(), CASINO.pots.popcorn.base * 100 + ((before + 50) % 100), 'back to what the house puts in');
  assert.deepEqual(others(), rest);
  assert.equal(book.pastRound(b, won.n)!.view.jackpot, jackpot);
});

test('a small bet has the same chance per coin', () => {
  const fell = (coins_: number) => { let n = 0; for (let i = 0; i < 60_000; i++) if (playRound(book.drawOf('pot', 'x', i), 'popcorn', coins_, {}, []).jackpot) n += 1; return n; };
  const [small, large] = [fell(5), fell(50)];
  assert.ok(small > 10 && small < 40, String(small)); // 24 expected
  assert.ok(large > 190 && large < 290, String(large)); // 240
});

test('an open round waits ten minutes, then ends without a decision', async () => {
  const id = await guest();
  const later = NOON + CASINO.waitMs;
  wish(id, 'mines', 25, { mines: 3 }, (p) => !p.done, ['open:4']);
  const m = move(id, bet(id, 'mines', 25, { mines: 3 }), 'open:4', NOON + 60_000) as Round;
  assert.equal(m.closes, NOON + 60_000 + CASINO.waitMs, 'counted from the last move');
  assert.deepEqual(house.stateOf(id, 'mines', true, later - 1).round!.view, m.view, 'until then it is there as it was');
  const waiting = (at: number) => book.openSince(at - CASINO.waitMs, 99).filter((r) => r.player_id === id);
  assert.equal(waiting(later).length, 0);
  const [row] = waiting(later + 60_000);
  const end = step(() => house.closeRound(row, 'time', later + 60_000)).msg as Round;
  assert.deepEqual([end.done, end.by, end.won], [true, 'time', m.view.now! * 25], 'Mines takes');
  assert.throws(() => step(() => house.closeRound(row, 'time', later)), 'and only once');
  const paid = coins(id);

  bet(id, 'mines', 50, { mines: 3 });
  const back = step(() => house.closeRound(book.openAt(id, 'mines')!, 'time', later)).msg as Round;
  assert.deepEqual([back.won, coins(id)], [5_000, paid], 'no tile opened: the bet comes back');
  const p = bet(id, 'poker', 5);
  const kept = step(() => house.closeRound(book.openAt(id, 'poker')!, 'time', later)).msg as Round;
  assert.deepEqual(kept.view.cards, p.view.cards, 'poker keeps everything');
  wish(id, 'blackjack', 5, {}, (x) => !x.done, ['split']);
  move(id, bet(id, 'blackjack', 5), 'split');
  const stood = step(() => house.closeRound(book.openAt(id, 'blackjack')!, 'closed', later)).msg as Round;
  assert.deepEqual([stood.done, stood.by, stood.view.hands!.length], [true, 'closed', 2], 'blackjack stands on both');
  assert.deepEqual(book.pastRound(id, stood.n)!.by, 'closed');
});

test('a round whose rules are gone gives the bet back', async () => {
  const id = await guest();
  bet(id, 'mines', 25, { mines: 3 });
  sqlite.prepare(`UPDATE instagib_casino_open SET moves = 'open:99' WHERE player_id = ?`).run(id);
  const row = book.openAt(id, 'mines')!;
  assert.throws(() => step(() => house.closeRound(row, 'time', NOON)));
  assert.equal(coins(id), 975);
  step(() => house.giveBack(row));
  assert.deepEqual([coins(id), book.openAt(id, 'mines'), book.coinsLeft(id, NOON)], [1_000, undefined, CASINO.lossADay]);
});

test('a failure in the middle takes everything back', async () => {
  const id = await guest();
  const was = { ...book.accountOf(id) };
  sqlite.exec(`CREATE TRIGGER broken BEFORE INSERT ON instagib_casino_rounds BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
  const pots = sqlite.prepare('SELECT * FROM instagib_casino_pots').all();
  assert.throws(() => place(id, { n: 1, game: 'double', bet: 25 }), /disk full/);
  sqlite.exec('DROP TRIGGER broken');
  assert.equal(coins(id), 1_000);
  assert.deepEqual(book.accountOf(id), was);
  assert.deepEqual(sqlite.prepare('SELECT * FROM instagib_casino_pots').all(), pots);
  assert.equal(place(id, { n: 1, game: 'double', bet: 25 }).type, 'casino-round', 'the same number is still good');
});

test('the secret is known by its hash before, shown after, and never used again', async () => {
  const id = await guest();
  const first = book.fairOf(id);
  const r = bet(id, 'popcorn', 5);
  assert.equal(book.pastRound(id, r.n)!.secret, null, 'not while it is in use');
  bet(id, 'mines', 5, { mines: 3 });
  assert.deepEqual(book.changeSecret(id, undefined), { error: 'open' }, 'or one could see the mines');
  step(() => house.closeRound(book.openAt(id, 'mines')!, 'time', NOON));
  for (const bad of ['', 'x'.repeat(33), 'a b', 'ü', 'a:b', 5, null, {}, ['a']]) assert.deepEqual(book.changeSecret(id, bad), { error: 'bad_request' });
  const changed = book.changeSecret(id, 'lucky_7');
  assert.ok('was' in changed);
  assert.equal(book.hashOf(changed.was.secret), first.hash);
  assert.deepEqual([changed.was.from, changed.was.to, changed.now.from], [1, 2, 3]);
  assert.equal(changed.now.hash, first.then, 'the next one was fixed before the player chose a number');
  assert.equal(changed.now.yours, 'lucky_7');
  const past = book.pastRound(id, r.n)!;
  assert.equal(past.secret, changed.was.secret);
  const again = playRound(book.drawOf(past.secret!, past.yours, past.n), past.game, past.bet, {}, []);
  assert.deepEqual(again.view, past.view);
  const next = bet(id, 'popcorn', 5);
  assert.equal(book.pastRound(id, next.n)!.hash, changed.now.hash);
  book.changeSecret(id, undefined);
  book.changeSecret(id, undefined);
  assert.equal(book.pastRound(id, r.n)!.secret, changed.was.secret, 'found among several');
});

test('a round belongs to the day it began: what is doubled after midnight, and what is won', async () => {
  const [late, early] = [Date.UTC(2026, 11, 25, 23, 58), Date.UTC(2026, 11, 26, 0, 3)];
  for (const other of [false, true]) { // whether something else was bet on the new day already
    const id = await guest(5_000);
    wish(id, 'blackjack', 100, {}, (p) => !p.done && p.can.includes('double'));
    const r = bet(id, 'blackjack', 100, {}, late);
    if (other) bet(id, 'mines', 50, { mines: 3 }, early);
    const b = move(id, r, 'double', early) as Round;
    assert.equal(b.done, true);
    const a = book.accountOf(id);
    assert.equal(book.leftOf(a, early), CASINO.lossADay - (other ? 50 : 0), 'the new day has nothing of it');
    assert.equal(book.leftOf(a, late), Math.floor(CASINO.lossADay - 200 + b.won / 100));
  }
  // And it can't be used to lose more than one day allows.
  const id = await guest(9_000);
  wish(id, 'blackjack', 100, {}, (p) => !p.done && p.can.includes('double'));
  const r = bet(id, 'blackjack', 100, {}, late);
  book.countLoss(id, CASINO.lossADay - 150, late);
  assert.equal(refused(move(id, r, 'double', early)), 'limit');
});

test('a move after the ten minutes ends the round, it is not played any more', async () => {
  const id = await guest();
  wish(id, 'blackjack', 25, {}, (p) => !p.done && p.can.includes('double'));
  const r = bet(id, 'blackjack', 25);
  const b = move(id, r, 'double', NOON + CASINO.waitMs) as Round;
  assert.deepEqual([b.done, b.by, b.staked, book.pastRound(id, r.n)!.moves], [true, 'time', 25, ['stand']]);
});

test('a round that is over can be neither closed nor given back once more', async () => {
  const id = await guest();
  const r = bet(id, 'mines', 100, { mines: 3 });
  const [row] = book.openSince(NOON + 1, 99).filter((o) => o.player_id === id);
  step(() => house.closeRound(row, 'time', NOON));
  assert.equal(coins(id), 1_000);
  assert.throws(() => step(() => house.giveBack(row)));
  assert.throws(() => step(() => house.closeRound(row, 'time', NOON)));
  assert.equal(refused(move(id, r, 'open:1')), 'old');
  assert.equal(coins(id), 1_000);
  assert.equal(book.leftOf(book.accountOf(id), NOON), CASINO.lossADay);
});

// ── A show at The Late Show ──────────────────────────────────────────────────
type Played = ReturnType<typeof playRound>;
const opensShow = (p: Played) => !!p.view.show;
const showFor = async (bet_ = 25, ok: (p: Played) => boolean = opensShow, moves: string[] = []) => {
  const id = await guest();
  wish(id, 'double', bet_, {}, ok, moves);
  const a = book.accountOf(id);
  const plays = (film?: string) => playRound(book.drawOf(a.secret, a.yours, a.n), 'double', bet_, {}, film ? [film] : []);
  return { id, plays, r: bet(id, 'double', bet_) };
};

test('a show waits for the pick, and says nothing of what is to come', async () => {
  const { id, r, plays } = await showFor(25, (p) => p.view.show?.rolls === 8); // (four reels of film open one with 12)
  assert.deepEqual([r.done, r.can, r.won, r.coins, r.closes], [false, ['film'], 0, 975, NOON + CASINO.waitMs]);
  assert.deepEqual(Object.keys(r.view).sort(), ['show', 'spins']);
  assert.deepEqual([r.view.spins!.length, r.view.show], [1, { rolls: 8 }]);
  assert.deepEqual(book.changeSecret(id, undefined), { error: 'open' }, 'the secret would show both films');
  assert.equal(book.pastRound(id, r.n), null);
  assert.equal(refused(place(id, { n: r.next, game: 'double', bet: 5 })), 'open');
  const b = move(id, r, 'film:monster') as Round;
  const all = plays('film:monster');
  assert.deepEqual([b.done, b.won, b.view], [true, all.won, all.view]);
  assert.equal(b.coins * 100 + b.change, 975 * 100 + all.won);
  assert.notDeepEqual(plays('film:western').view.spins, all.view.spins);
});

test('every trick with the pick: nothing but the two films, once, in the round that has a show', async () => {
  const { id, r } = await showFor();
  const before = coins(id);
  for (const bad of ['film', 'film:', 'film:comedy', 'film:Western', 'film:western ', 'film:western:monster', 'film:western film:monster', ' film:western', 'western', 'film:toolong1',
    'film:__proto__', 'take', 'back', 'draw:', 'stand', 'open:1', '', null, 1, ['film:western'], { film: 'western' }]) assert.equal(refused(move(id, r, bad)), 'move', JSON.stringify(bad));
  assert.equal(refused(move(id, { ...r, step: 1 }, 'film:western')), 'old');
  assert.equal(refused(step(() => house.makeMove(id, { n: r.n, step: 0, move: 'film:western' }, 'popcorn', NOON)).msg), 'seat');
  const other = await guest();
  assert.equal(refused(move(other, r, 'film:western')), 'old', 'somebody else\'s');
  assert.equal(coins(id), before);
  const b = move(id, r, 'film:western') as Round;
  assert.ok(b.done);
  const after = coins(id);
  for (const film of ['film:western', 'film:monster']) for (const at of [0, 1]) assert.equal(refused(move(id, { ...r, step: at }, film)), 'old', 'the other film as well, now that this one is known');
  assert.equal(coins(id), after);
  // No show, no pick.
  wish(id, 'double', 25, {}, (p) => p.done);
  assert.equal(refused(move(id, bet(id, 'double', 25), 'film:western')), 'old');
  assert.throws(() => playRound(book.drawOf('x', 'y', 1), 'popcorn', 25, {}, ['film:western']));
});

test('a jackpot behind an open pick is not told, and is paid whichever film it is', async () => {
  // One in 46,000 rolls: looked for once, with numbers of its own.
  const opens = (i: number, film?: string) => playRound(book.drawOf(`pot-${i}`, 'pot', 1), 'double', 50, {}, film ? [film] : []);
  let lucky = 0;
  while (!(opens(lucky).view.show && opens(lucky, 'film:western').jackpot)) lucky += 1;
  for (const film of ['film:western', 'film:monster']) {
    const id = await guest();
    book.accountOf(id);
    sqlite.prepare("UPDATE instagib_casino_accounts SET secret = ?, yours = 'pot' WHERE player_id = ?").run(`pot-${lucky}`, id);
    const r = bet(id, 'double', 50);
    assert.equal(opens(lucky).jackpot, false);
    assert.ok(!r.done && !/jackpot/i.test(JSON.stringify(r)), JSON.stringify(r));
    const pot = Math.floor(Number(sqlite.prepare("SELECT pot FROM instagib_casino_pots WHERE game = 'double'").pluck().get()) / 100);
    const b = move(id, r, film) as Round;
    assert.equal(b.view.jackpot, pot + 1);
    assert.equal(b.won, opens(lucky, film).won + (pot + 1) * 100);
    assert.equal(winStep(b), 'jackpot');
  }
});

test('nobody picks: after ten minutes, or when the corner closes, it is the Western, and paid', async () => {
  for (const by of ['time', 'closed'] as const) {
    const { id, r, plays } = await showFor();
    const [row] = book.openSince(NOON + 1, 99).filter((o) => o.player_id === id);
    const b = step(() => house.closeRound(row, by, NOON + CASINO.waitMs)).msg as Round;
    assert.deepEqual([b.by, b.done, b.view, b.won], [by, true, plays('film:western').view, plays('film:western').won]);
    assert.equal(coins(id), 975 + Math.floor(b.won / 100));
    assert.equal(refused(move(id, r, 'film:monster')), 'old');
    assert.deepEqual([book.pastRound(id, r.n)!.moves, book.pastRound(id, r.n)!.by], [['film:western'], by]);
  }
});

test('sold out: a show ends at 200 times the bet, 10,000 coins, the roll that opened it with it', async () => {
  for (const film of ['film:western', 'film:monster']) {
    const { id, r } = await showFor(50, (p) => !!p.view.show?.soldOut, [film]);
    const b = move(id, r, film) as Round;
    assert.equal(b.won - (b.view.jackpot ?? 0) * 100, CASINO.mostWon * 100);
    assert.equal(b.view.spins!.reduce((n, s) => n + s.pays, 0), 20_000);
    assert.equal(b.view.show!.pays, 20_000 - b.view.spins![0].pays);
    assert.ok(b.view.spins!.at(-1)!.pays > 0 && !b.view.spins!.at(-1)!.more, 'and ends with the roll that did it');
  }
});

test('what a show says of itself adds up, roll by roll', () => {
  let [shows, longest, added] = [0, 0, 0];
  for (let i = 0; i < 40_000 && shows < 250; i++) {
    const draw = () => book.drawOf(`add-${i}`, 'x', 1);
    const first = playRound(draw(), 'double', 10, {}, []);
    if (first.done) continue;
    shows += 1;
    assert.equal(windowOf(MACHINES.double, first.view.spins![0].stops).flat().filter((s) => s === 'F').length, { 8: 3, 12: 4, 20: 5 }[first.view.show!.rolls]);
    for (const film of ['western', 'monster'] as const) {
      const p = playRound(draw(), 'double', 10, {}, [`film:${film}`]);
      const { spins, show } = p.view as Required<typeof p.view>;
      const m = machineOf('double', film);
      let [left, times, stay] = [show.rolls, 1, [] as number[]];
      for (const s of spins.slice(1)) {
        assert.ok(left > 0);
        const seen = readWindow(m, s.stops, s.stay);
        if (film === 'western') {
          const landed = windowOf(m, s.stops).flat().flatMap((c, k) => (c === 'W' ? [k] : []));
          assert.deepEqual(s.stay, [...new Set([...stay, ...landed])].sort((a, b) => a - b), 'what stood there stays, what landed comes to it');
          stay = s.stay!;
        } else assert.equal(s.times, times);
        if (s !== spins.at(-1) || !show.soldOut) assert.equal(s.pays, seen.pays * times);
        if (film === 'monster' && s.pays) times = Math.min(10, times + 1);
        assert.ok(s.more === undefined || (s.more > 0 && s.more <= 5 && seen.reels >= 3));
        added += s.more ?? 0;
        left += (s.more ?? 0) - 1;
      }
      assert.ok(show.soldOut ? left >= 0 : left === 0, 'all of them were rolled');
      assert.ok(spins.length <= 31);
      longest = Math.max(longest, spins.length - 1);
      assert.equal(show.pays, spins.slice(1).reduce((n, s) => n + s.pays, 0));
      assert.equal(p.won, (spins[0].pays + show.pays!) * 10);
    }
  }
  assert.ok(shows === 250 && added > 0 && longest > 12, `${shows} ${added} ${longest}`);
});

test('of many rounds the last two thousand are kept, and large wins', async () => {
  const id = await guest(100_000);
  book.accountOf(id);
  for (let n = 1; n <= 2_300; n++) book.enter(id, { n, at: NOON, game: 'drop', bet: 5, staked: 5, won: n === 7 ? 200_000 : 0, jackpot: 0, choice: '{"risk":"low","rows":8}', moves: '', by: '' });
  sqlite.prepare('UPDATE instagib_casino_accounts SET n = 2301 WHERE player_id = ?').run(id);
  for (let i = 0; i < 3; i++) book.forgetOld(id, NOON);
  const kept = sqlite.prepare('SELECT n FROM instagib_casino_rounds WHERE player_id = ? ORDER BY n').pluck().all(id);
  assert.deepEqual([kept.length, kept[0], kept[1]], [2_001, 7, 301]);
});

test('the last large wins for the board: twenty times the bet and a thousand coins, or a jackpot', async () => {
  const id = await guest();
  const round = { game: 'drop' as GameId, bet: 50, staked: 50, won: 0, jackpot: 0, choice: '', moves: '', by: '' };
  const later = NOON + 90 * 86_400_000; // (nothing of the other tests)
  const rows = [{ won: 100_000 }, { won: 99_900 }, { won: 120_000, staked: 250 }, { won: 200, jackpot: 700 }, {}, { won: 900_000, jackpot: 1_000 }];
  for (const [n, r] of rows.entries()) book.enter(id, { ...round, n, at: later + n, ...r });
  assert.deepEqual(book.lastLarge(9, later + 9).map(({ id: who, ...w }) => (assert.equal(who, id), w)), [
    { name: '', game: 'drop', coins: 10_000, jackpot: true }, { name: '', game: 'drop', coins: 702, jackpot: true }, { name: '', game: 'drop', coins: 1_000 },
  ]);
  assert.equal(book.lastLarge(2, later + 9).length, 2);
  for (const r of rows) assert.equal(book.lastLarge(9, later + 9).some((w) => w.coins === Math.floor((r.won ?? 0) / 100) + (r.jackpot ?? 0)), !!r.jackpot || winStep({ staked: r.staked ?? 50, won: r.won ?? 0, view: {} } as Parameters<typeof winStep>[0]) === 'big' && r.won! >= 100_000);
  sqlite.prepare('DELETE FROM instagib_casino_rounds WHERE player_id = ?').run(id);
});

test('old rounds go after 30 days, with their secrets', async () => {
  const id = await guest();
  for (let i = 0; i < 3; i++) bet(id, 'drop', 5, { risk: 'low', rows: 8 });
  book.changeSecret(id, undefined);
  const later = NOON + 31 * 86_400_000;
  bet(id, 'drop', 5, { risk: 'low', rows: 8 }, later);
  book.forgetOld(id, later);
  assert.deepEqual(book.pastRounds(id, 99).map((r) => r.n), [4]);
  assert.equal(sqlite.prepare('SELECT COUNT(*) FROM instagib_casino_secrets WHERE player_id = ?').pluck().get(id), 0);
  // Of those who never come back as well, one player after the other.
  for (let i = 0; i < 200; i++) book.forgetNext(later + 31 * 86_400_000);
  assert.equal(sqlite.prepare('SELECT COUNT(*) FROM instagib_casino_rounds').pluck().get(), 0);
});

// Everything at random, right and wrong, for a long time: the purse is always exactly
// what the book says, and nobody has lost more than they may.
test('twenty thousand messages: not a coin too many, not one too few', async () => {
  const pick = book.drawOf('anything', 'goes', 1);
  const of = <T,>(list: readonly T[]): T => list[pick(list.length)];
  const people = await Promise.all([300, 5_000, 100_000].map(guest));
  const start = new Map(people.map((id) => [id, coins(id)]));
  const potSum = () => Number(sqlite.prepare('SELECT SUM(pot) FROM instagib_casino_pots').pluck().get());
  const potBefore = potSum();
  const last = new Map<string, Round>();
  let now = NOON + 40 * 86_400_000;
  const counts = { round: 0, no: 0 };
  for (let i = 0; i < 20_000; i++) {
    now += pick(50) ? pick(4_000) : 86_400_000; // four hundred days
    const id = of(people);
    if (coins(id) < 5) {
      sqlite.prepare('UPDATE instagib_stats SET credits = credits + 500 WHERE player_id = ?').run(id);
      start.set(id, start.get(id)! + 500);
    }
    const r = last.get(id);
    let answer: Round | No;
    if (r && !r.done && pick(4)) {
      const what = of(['hit', 'stand', 'double', 'split', 'take', 'film:western', 'film:drama', `open:${pick(27)}`, `open:${pick(25)}`, `draw:${of(['', '0', '013', '01234', '42'])}`]);
      answer = move(id, pick(12) ? r : { ...r, step: r.step + 1 }, pick(3) && r.can.length ? (r.can.includes('open') ? `open:${pick(25)}` : r.can.includes('draw') ? 'draw:02' : r.can.includes('film') ? of(['film:western', 'film:monster']) : of(r.can)) : what, now) as Round | No;
    } else {
      const game = of(GAMES);
      const choice: Choice = game === 'drop' ? { risk: of(['low', 'middle', 'high'] as const), rows: of([8, 12, 16] as const) } : game === 'mines' ? { mines: 1 + pick(24) } : {};
      const { n } = book.accountOf(id);
      answer = place(id, { n: pick(20) ? n : n + pick(3) - 1, game, bet: pick(10) ? of(betsFor(game, choice)) : of(CASINO.bets), ...choice }, now) as Round | No;
    }
    if (answer.type === 'casino-round') { counts.round += 1; last.set(id, answer); } else { counts.no += 1; if (answer.round) last.set(id, answer.round); }
    for (const row of book.openSince(now - CASINO.waitMs, 9)) step(() => house.closeRound(row, 'time', now));
    const a = book.accountOf(id);
    assert.ok(coins(id) >= 0 && a.change >= 0 && a.change < 100 && (a.day !== book.dayOf(now) || a.lost <= CASINO.lossADay * 100), `${i}: ${JSON.stringify(a)}`);
  }
  for (const row of book.openSince(now, 99)) step(() => house.closeRound(row, 'time', now));
  let fed = 0;
  let fell = 0;
  for (const id of people) {
    const b = sqlite.prepare('SELECT SUM(staked) AS staked, SUM(won) AS won, SUM(jackpot) AS jackpot, COUNT(*) AS rounds FROM instagib_casino_rounds WHERE player_id = ?').get(id) as { staked: number; won: number; jackpot: number; rounds: number };
    assert.equal(coins(id) * 100 + book.accountOf(id).change, (start.get(id)! - b.staked + b.jackpot) * 100 + b.won);
    assert.equal(b.rounds, book.accountOf(id).n - 1, 'every number once, none left out');
    fed += Number(sqlite.prepare(`SELECT COALESCE(SUM(bet), 0) FROM instagib_casino_rounds WHERE player_id = ? AND game IN ('popcorn','double','overcharge')`).pluck().get(id)) * 2;
    for (const f of sqlite.prepare('SELECT game, jackpot FROM instagib_casino_rounds WHERE player_id = ? AND jackpot > 0').all(id) as { game: 'popcorn'; jackpot: number }[]) fell += (f.jackpot - CASINO.pots[f.game].base) * 100;
  }
  assert.equal(potSum(), potBefore + fed - fell, 'the pots too');
  assert.ok(counts.round > 8_000 && counts.no > 1_000, JSON.stringify(counts));
  assert.ok(Number(sqlite.prepare("SELECT COUNT(*) FROM instagib_casino_rounds WHERE moves LIKE 'film:%'").pluck().get()) > 5, 'shows among them');
});
