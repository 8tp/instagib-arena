// The table of the games corner on a thread of its own (server/casino-thread.ts): the game's
// thread writes nothing and waits for nobody, and whatever happens to the other one, every
// bet is played once or not at all, and has one answer.
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import Database from 'better-sqlite3';
import { pause, testEnv, until } from './helpers/server';

testEnv('casino-thread');
await import('../server/db');
const { databasePath, sqlite } = await import('../server/sqlite');
const book = await import('../server/casino-book');
const { ThreadTable } = await import('../server/casino-thread');
const { walFlag } = await import('../server/wal-keeper');
const { flushWrites } = await import('../server/write-buffer');
const { CASINO } = await import('../src/game/economy-numbers');
const { coins, guest, paper } = await import('./helpers/casino');

type Inside = { table: { line: { worker: { terminate(): Promise<number> } } | null; lostAt: number } };
const threaded = (t: TestContext) => {
  const p = paper(t, { table: (host) => new ThreadTable(host) });
  return { ...p, table: (p.floor as unknown as Inside).table };
};
const drop = (n: number, bet = 5) => ({ type: 'casino-bet', n, game: 'drop', bet, risk: 'low', rows: 8 });
const written = () => sqlite.prepare('SELECT total_changes()').pluck().get();
const fair = (id: string, had = 1_000) => assert.equal(coins(id) * 100 + book.accountOf(id).change, had * 100 + book.pastRounds(id, 9_999).reduce((n, r) => n + r.won - r.staked * 100, 0));

test('bets, moves, the state and rounds left open: this thread writes none of it', async (t) => {
  const id = await guest();
  const p = threaded(t);
  p.sit(id, 'c', 'mines');
  flushWrites();
  const was = written();
  p.say(id, 'c', { type: 'casino' });
  p.say(id, 'c', { type: 'casino-bet', n: 1, game: 'mines', bet: 10, mines: 1 });
  p.say(id, 'c', { type: 'casino-move', n: 1, step: 0, move: 'open:3' });
  p.say(id, 'c', { type: 'casino' });
  await until('four answers', () => p.sent.length === 4);
  assert.deepEqual(p.sent.map((s) => s.msg.type), ['casino', 'casino-round', 'casino-round', 'casino'], 'in order');
  assert.deepEqual([p.sent[0].msg.next, p.sent[3].msg.next], [1, 2]);
  if (!p.sent[2].msg.done) p.floor.sweep(Date.now() + CASINO.waitMs + 1_000);
  await until('its end', () => book.pastRound(id, 1));
  assert.equal(written(), was);
  fair(id);
});

test('the disk hangs in the middle of a bet: nobody here waits', async (t) => {
  const id = await guest();
  const p = threaded(t);
  p.sit(id, 'c', 'drop');
  p.say(id, 'c', { type: 'casino' });
  await until('the thread', () => p.sent.length === 1);
  const other = new Database(databasePath);
  other.exec('BEGIN IMMEDIATE'); // like a write that does not come back
  p.say(id, 'c', drop(1));
  let longest = 0;
  for (let i = 0, at = performance.now(); i < 60; i++, at = performance.now()) { await pause(5); longest = Math.max(longest, performance.now() - at); }
  assert.equal(p.sent.length, 1);
  other.exec('COMMIT');
  other.close();
  await until('its answer', () => p.sent.length === 2);
  assert.ok(longest < 250, `${longest} ms`); // on a busy machine; waiting for the other one would be all of the 300 and more
  fair(id);
});

test('the thread dies, again and again: each bet has one answer, is played once, and the game goes on', async (t) => {
  const id = await guest();
  sqlite.prepare('UPDATE instagib_stats SET credits = 100000 WHERE player_id = ?').run(id);
  const p = threaded(t);
  p.sit(id, 'c', 'drop');
  let [sent, next, died] = [0, 1, 0];
  for (let round = 0; round < 8; round++) {
    p.table.lostAt = -Infinity;
    const { line } = p.table;
    // In its start, before it reads them, in between, and when all is done.
    for (let i = 0; i < 6; i++) p.floor.take({ id: 'c', playerId: id, guest: false }, drop(next + i), Date.now() + round * 60_000);
    sent += 6;
    if (round % 4) await until('it has begun', () => p.sent.length >= sent - 6 + (round % 4));
    const { worker } = (line ?? p.table.line)!;
    await worker.terminate();
    died += 1;
    await until('all answers', () => p.sent.length === sent);
    const now = book.accountOf(id).n;
    assert.equal(now, next + 6, 'all of them were played');
    next = now;
  }
  assert.equal(died, 8);
  assert.ok(p.sent.every(({ msg }) => msg.type === 'casino-round' || msg.why === 'old'), JSON.stringify(p.sent.find(({ msg }) => msg.type !== 'casino-round' && msg.why !== 'old')));
  assert.equal(sqlite.prepare('SELECT COUNT(*) FROM instagib_casino_rounds WHERE player_id = ?').pluck().get(id), 48);
  assert.equal(coins(id) * 100 + book.accountOf(id).change, 100_000 * 100 + (sqlite.prepare('SELECT SUM(won - staked * 100) FROM instagib_casino_rounds WHERE player_id = ?').pluck().get(id) as number));
});

test('the server stops: what has come in is played, and its answers still go out', async (t) => {
  const id = await guest();
  const p = threaded(t);
  p.sit(id, 'c', 'drop');
  p.say(id, 'c', { type: 'casino' });
  await until('the thread', () => p.sent.length === 1);
  for (let n = 1; n <= 5; n++) p.say(id, 'c', drop(n));
  p.floor.stop();
  assert.deepEqual(p.sent.slice(1).map((s) => s.msg.n), [1, 2, 3, 4, 5], 'before stop() is back');
  assert.equal(book.accountOf(id).n, 6);
  fair(id);
});

test('they get up while a bet waits: it is refused and nothing taken, on the thread, when it dies, and without it', async (t) => {
  const p = threaded(t);
  const drops = async (after: () => unknown): Promise<void> => {
    const id = await guest();
    p.sit(id, id, 'drop');
    p.say(id, id, { type: 'casino' });
    await until('the machine', () => p.sent.some((s) => s.conn === id));
    Atomics.store(walFlag, 0, 1); // the log is at the disk: they wait
    for (const n of [1, 2]) p.say(id, id, drop(n));
    p.up(id, id);
    await after();
    await until('two answers', () => p.sent.filter((s) => s.conn === id).length === 3);
    Atomics.store(walFlag, 0, 0);
    await pause(60);
    assert.deepEqual(p.sent.filter((s) => s.conn === id).map((s) => s.msg.why), [undefined, 'seat', 'seat']);
    assert.deepEqual([coins(id), book.accountOf(id).n], [1_000, 1]);
  };
  t.after(() => Atomics.store(walFlag, 0, 0));
  await drops(() => {});
  await drops(() => p.table.line!.worker.terminate());
  assert.equal(p.table.line, null);
  await drops(() => {});
  assert.equal(p.table.line, null, 'played here');
});

test('the server stops while somebody else holds the database: soon, and the thread writes nothing afterwards', async (t) => {
  const id = await guest();
  const p = threaded(t);
  p.sit(id, 'c', 'drop');
  p.say(id, 'c', { type: 'casino' });
  await until('the thread', () => p.sent.length === 1);
  const other = new Database(databasePath);
  other.exec('BEGIN IMMEDIATE');
  p.say(id, 'c', drop(1));
  await pause(100); // it is at it
  const from = performance.now();
  p.floor.stop();
  const took = performance.now() - from;
  other.exec('ROLLBACK');
  other.close();
  assert.ok(took < 2_000, `${took} ms`);
  assert.deepEqual(p.sent.slice(1).map((s) => s.msg.why), ['error']);
  await pause(500);
  assert.deepEqual([coins(id), book.accountOf(id).n], [1_000, 1]);
});

test('an account deleted while its bet waits: nothing of it is left behind', async (t) => {
  const id = await guest();
  const p = threaded(t);
  p.sit(id, 'c', 'drop');
  sqlite.transaction(() => {
    p.say(id, 'c', drop(1));
    p.say(id, 'c', { type: 'casino-move', n: 1, step: 0, move: 'back' });
    p.say(id, 'c', { type: 'casino' });
    for (const [table, col] of [['instagib_users', 'id'], ['instagib_stats', 'player_id']]) sqlite.prepare(`DELETE FROM ${table} WHERE ${col} = ?`).run(id);
  })();
  await until('their answers', () => p.sent.length === 3);
  assert.deepEqual(p.sent.map((s) => s.msg.why), ['seat', 'seat', 'seat']);
  for (const table of ['instagib_stats', 'instagib_casino_accounts', 'instagib_casino_open', 'instagib_casino_rounds']) assert.equal(sqlite.prepare(`SELECT COUNT(*) FROM ${table} WHERE player_id = ?`).pluck().get(id), 0, table);
});

test('the corner closes while a bet waits: nothing is taken; open again, it is played', async (t) => {
  const id = await guest();
  const p = threaded(t);
  p.sit(id, 'c', 'mines');
  p.say(id, 'c', { type: 'casino-bet', n: 1, game: 'mines', bet: 100, mines: 3 });
  await until('an open round', () => p.sent.length === 1);
  p.sent.length = 0;
  sqlite.transaction(() => {
    p.say(id, 'c', { type: 'casino-bet', n: 2, game: 'mines', bet: 100, mines: 3 });
    p.floor.setOpen(false);
  })();
  await until('all told', () => p.sent.length === 3);
  const of = (type: string) => p.sent.find((s) => s.msg.type === type)?.msg;
  assert.deepEqual([of('casino-no').why, of('casino-round').by, of('casino').open], ['closed', 'closed', false]);
  assert.deepEqual([coins(id), book.accountOf(id).n], [1_000, 2]);
  p.floor.setOpen(true);
  p.say(id, 'c', { type: 'casino-bet', n: 2, game: 'mines', bet: 100, mines: 3 });
  await until('it plays', () => p.sent.some((s) => s.msg.n === 2 && s.msg.type === 'casino-round'));
  assert.equal(coins(id), 900);
});
