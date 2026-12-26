// The machine's window and the server (src/game/casino/table.ts): what may be sent when, and
// that no answer, refusal or lost connection makes one bet into two. With the real house.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import type { CasinoRound } from '../src/game/casino/protocol';
import { account, testEnv } from './helpers/server';

testEnv('casino-table');
const { CasinoTable } = await import('../src/game/casino/table');
type Said = import('../src/game/casino/table').CasinoSaid;
type Event = import('../src/game/casino/table').TableEvent;
const { placeBet, makeMove, stateOf } = await import('../server/casino');
const { sqlite } = await import('../server/sqlite');

let made = 0;
let who = '';
beforeEach(async () => {
  who = `t${(made += 1)}`;
  await account(who, `Table${made}`);
  sqlite.prepare('UPDATE instagib_stats SET total_xp = 100000, total_games = 20, credits = 1000, econ_v3 = 1 WHERE player_id = ?').run(who);
});
const coins = () => (sqlite.prepare('SELECT credits FROM instagib_stats WHERE player_id = ?').get(who) as { credits: number }).credits;

// A window at the house. Messages wait until `run`, as on a slow line.
function window_(game: 'drop' | 'mines' | 'popcorn' | 'double' | 'poker') {
  const t = new CasinoTable();
  const line: Said[] = [];
  const got: Event[] = [];
  t.on((e) => got.push(e));
  t.plug((m) => line.push(m));
  const answer = (m: Said) => (m.type === 'casino' ? stateOf(who, game, true, Date.now()) : m.type === 'casino-bet' ? placeBet(who, m, Date.now()).msg : makeMove(who, m, game, Date.now()).msg);
  const run = (most = Infinity) => { for (let i = 0; line.length && i < most; i++) t.hear(answer(line.shift()!) as { type: string }); };
  t.sit(game);
  return { t, line, got, run, answer };
}
const rounds = (got: Event[]) => got.flatMap((e) => (e.kind === 'round' ? [e.round] : []));


test('sits down, asks once, and only then a bet can go', () => {
  const { t, line, got, run } = window_('popcorn');
  assert.deepEqual(line, [{ type: 'casino' }]);
  assert.equal(t.bet(5), false, 'the number of the round is not known yet');
  run();
  assert.equal(t.now.purse!.coins, 1000);
  assert.equal(t.bet(5), true);
  assert.equal(t.bet(5), false, 'one after the other');
  assert.equal(t.now.waits, 1);
  run();
  const [r] = rounds(got);
  assert.deepEqual([r.done, t.now.round, t.now.waits, t.now.purse!.coins], [true, null, 0, coins()]);
  assert.equal(t.bet(10), true);
  t.sit(null);
  assert.deepEqual([t.now.game, t.now.purse, t.bet(5)], [null, null, false]);
});

test('a round with moves: open, on, taken; no bet and no second move in between', () => {
  const { t, line, got, run } = window_('mines');
  run();
  assert.equal(t.move('take'), false);
  t.bet(5, { mines: 1 });
  run();
  assert.equal(t.now.round!.game, 'mines');
  assert.equal(t.bet(5, { mines: 1 }), false, 'a round is open');
  for (let tile = 0; t.now.round && tile < 3; tile++) {
    assert.equal(t.move(`open:${tile}`), true);
    assert.equal(t.move(`open:${tile + 9}`), false);
    assert.equal(line.length, 1);
    run();
  }
  if (t.now.round) t.move('take');
  run();
  assert.equal(t.now.round, null);
  assert.equal(rounds(got).at(-1)!.done, true);
  assert.equal(t.now.purse!.coins, coins());
});

test('The Late Show: a show waits for the pick, and goes on from there', () => {
  const { t, got, run } = window_('double');
  run();
  for (let i = 0; i < 3_000 && !t.now.round; i++) { // (one round in 96; the day's limit is out of the way)
    sqlite.prepare('UPDATE instagib_casino_accounts SET lost = 0 WHERE player_id = ?').run(who);
    sqlite.prepare('UPDATE instagib_stats SET credits = 1000 WHERE player_id = ?').run(who);
    assert.equal(t.bet(5, {}, i * 1_000), true);
    run();
  }
  assert.deepEqual(t.now.round!.can, ['film']);
  assert.equal(t.bet(5, {}, 1e9), false);
  assert.equal(t.move('film:monster'), true);
  run();
  const r = rounds(got).at(-1)!;
  assert.deepEqual([r.done, t.now.round, t.now.purse!.coins], [true, null, coins()]);
  assert.ok(r.view.spins!.length > 1);
});

test('an open round is there again after getting up and coming back', () => {
  const a = window_('poker');
  a.run();
  a.t.bet(5);
  a.run();
  const { n } = a.t.now.round!;
  const b = window_('poker');
  b.run();
  assert.equal(b.t.now.round!.n, n);
  assert.equal(b.t.move('draw:'), true);
  b.run();
  assert.equal(b.t.now.round, null);
  // The first window knows nothing of it: it is told, and goes on from there.
  a.t.move('draw:0');
  a.run();
  assert.deepEqual([a.got.at(-1)!.kind, a.t.now.round], ['no', null]);
  a.t.bet(5);
  a.run();
  assert.equal(a.t.now.round!.n, n + 1);
});

test('Drop: several at once, each its own round, in order', () => {
  const { t, got, run } = window_('drop');
  run();
  for (let i = 0; i < 5; i++) assert.equal(t.bet(5, { risk: 'low', rows: 8 }), true);
  assert.equal(t.now.waits, 5);
  run(2);
  assert.equal(t.bet(5, { risk: 'low', rows: 8 }), true, 'also while others are on the way');
  run();
  const n = rounds(got).map((r) => r.n);
  assert.deepEqual(n, n.map((_, i) => n[0] + i));
  assert.deepEqual([n.length, t.now.waits, t.now.purse!.coins], [6, 0, coins()]);
});

test('Drop: the coins run out with more on the way: nothing is bet twice, and it goes on', () => {
  sqlite.prepare('UPDATE instagib_stats SET credits = 12 WHERE player_id = ?').run(who);
  const { t, got, run } = window_('drop');
  run();
  t.bet(10, { risk: 'low', rows: 8 });
  t.bet(250, { risk: 'low', rows: 8 });
  t.bet(5, { risk: 'low', rows: 8 });
  run(2);
  assert.equal(got.at(-1)!.kind, 'no');
  assert.equal(t.bet(5, { risk: 'low', rows: 8 }), false, 'first the answers of those behind it');
  run();
  assert.deepEqual(got.map((e) => (e.kind === 'no' ? e.no.why : 'round')), ['round', 'coins', 'old']);
  sqlite.prepare('UPDATE instagib_stats SET credits = 50 WHERE player_id = ?').run(who);
  assert.equal(t.bet(5, { risk: 'low', rows: 8 }), true);
  run();
  const all = rounds(got);
  assert.deepEqual([all.length, all[1].n], [2, all[0].n + 1]);
  assert.equal(t.now.purse!.coins, coins());
});

test('never faster than the server reads; and one that was too fast goes again by itself', async () => {
  const { t, line, got, run, answer } = window_('drop');
  run();
  let sent = 0;
  for (let ms = 0; ms < 3_000; ms += 20) if (t.bet(5, { risk: 'low', rows: 8 }, 1e6 + ms)) sent++;
  assert.ok(sent >= 15 && sent <= 8 + 4 * 3, `${sent} in 3 s`);
  run();
  const before = rounds(got).length;
  assert.equal(t.bet(5, { risk: 'low', rows: 8 }, 2e6), true);
  const m = line.pop() as Extract<Said, { type: 'casino-bet' }>;
  t.hear({ type: 'casino-no', what: 'bet', n: m.n, why: 'fast', ms: 20 } as never);
  assert.deepEqual([t.now.waits, t.bet(5, {}, 3e6)], [1, false]);
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(line, [m], 'the same number');
  t.hear(answer(line.pop()!) as { type: string });
  assert.equal(rounds(got).length, before + 1);
  assert.equal(got.filter((e) => e.kind === 'no').length, 0, 'nobody has to know');
});

test('the corner closes while a bet is under way, and a round of another machine is none of yours', () => {
  const { t, line, got } = window_('mines');
  t.hear(stateOf(who, 'mines', true, Date.now()));
  t.bet(5, { mines: 3 });
  line.length = 0;
  t.hear({ type: 'casino-no', what: 'bet', n: 1, why: 'closed' } as never);
  assert.deepEqual([t.now.open, t.now.waits, t.bet(5, { mines: 3 })], [false, 0, false]);
  t.hear(stateOf(who, 'mines', true, Date.now()));
  assert.equal(t.now.open, true);
  const heard = got.length;
  t.hear({ type: 'casino-round', game: 'poker', n: 9, next: 10 } as Partial<CasinoRound> as CasinoRound);
  assert.equal(got.length, heard);
  assert.equal(t.hear({ type: 'hub-meta' }), false);
});
