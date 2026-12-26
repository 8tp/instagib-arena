// The floor of the games corner (server/casino-floor.ts) with a corner made of paper: what
// happens around a round, when something goes wrong or somebody has moved on meanwhile.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { pause, testEnv, until } from './helpers/server';

testEnv('casino-floor');
await import('../server/db');
const { databasePath, sqlite } = await import('../server/sqlite');
const book = await import('../server/casino-book');
const { placeBet } = await import('../server/casino');
const { CASINO } = await import('../src/game/economy-numbers');
const { coins, guest, paper } = await import('./helpers/casino');
const mines = (id: string, bet: number, at: number) => sqlite.transaction(() => placeBet(id, { n: book.accountOf(id).n, game: 'mines', bet, mines: 3 }, at))();

test('nobody can be told of a round that was closed: it is paid once all the same', async (t) => {
  const id = await guest();
  let dead = false;
  const p = paper(t, { send: () => { if (dead) throw new Error('the line is dead'); } });
  p.sit(id, 'c', 'mines');
  p.say(id, 'c', { type: 'casino' });
  mines(id, 100, Date.now() - CASINO.waitMs - 1);
  assert.equal(coins(id), 900);
  dead = true;
  p.floor.sweep(Date.now());
  assert.equal(book.openAt(id, 'mines'), undefined);
  assert.equal(coins(id), 1_000, 'the bet comes back, and not twice');
});

test('the database fails for a moment: a round waits for the next time, its bet does not go back', async (t) => {
  const id = await guest();
  const p = paper(t);
  const r = mines(id, 100, Date.now() - CASINO.waitMs - 1);
  assert.equal(r.msg.type, 'casino-round');
  sqlite.exec("CREATE TEMP TRIGGER no_book BEFORE INSERT ON main.instagib_casino_rounds BEGIN SELECT RAISE(ABORT, 'disk full'); END");
  p.floor.sweep(Date.now());
  assert.deepEqual([coins(id), !!book.openAt(id, 'mines')], [900, true]);
  sqlite.exec('DROP TRIGGER no_book');
  p.floor.sweep(Date.now());
  assert.deepEqual([coins(id), !!book.openAt(id, 'mines')], [1_000, false]);
  assert.equal(book.pastRound(id, 1)!.by, 'time', 'played to its end, not given back');
  // Only a round that can't be played any more is given back.
  mines(id, 100, Date.now() - CASINO.waitMs - 1);
  sqlite.prepare("UPDATE instagib_casino_open SET moves = 'open:99' WHERE player_id = ?").run(id);
  p.floor.sweep(Date.now());
  assert.deepEqual([coins(id), !!book.openAt(id, 'mines'), book.pastRound(id, 2)], [1_000, false, null]);
});

test('nor of a bet: the others behind it are played, and nobody has paid for nothing', async (t) => {
  const [a, b] = [await guest(), await guest()];
  let broken = 1;
  const p = paper(t);
  const { corner } = (p.floor as unknown as { host: { corner: { tell: (...x: unknown[]) => void } } }).host;
  const tell = corner.tell;
  corner.tell = (...x) => { if (broken-- > 0) throw new Error('no such seat'); tell(...x); };
  for (const [id, conn] of [[a, 'ca'], [b, 'cb']]) p.sit(id, conn, 'drop');
  for (const [id, conn] of [[a, 'ca'], [b, 'cb']]) p.say(id, conn, { type: 'casino-bet', n: 1, game: 'drop', bet: 5, risk: 'low', rows: 8 });
  await until('both', () => p.sent.length === 2);
  assert.deepEqual(p.sent.map((s) => s.msg.type), ['casino-round', 'casino-round']);
  p.say(a, 'ca', { type: 'casino-bet', n: 2, game: 'drop', bet: 5, risk: 'low', rows: 8 });
  await until('and it goes on', () => p.sent.length === 3);
  for (const id of [a, b]) assert.equal(coins(id) * 100 + book.accountOf(id).change, 100_000 + book.pastRounds(id, 99).reduce((n, r) => n + r.won - r.staked * 100, 0));
});

test('a bet that waits when its window gets up is not played, and nothing is taken', async (t) => {
  const id = await guest();
  const p = paper(t);
  p.sit(id, 'old', 'drop');
  p.say(id, 'old', { type: 'casino-bet', n: 1, game: 'drop', bet: 100, risk: 'low', rows: 8 });
  p.up(id, 'old');
  p.sit(id, 'new', 'drop');
  p.say(id, 'old', { type: 'casino-bet', n: 1, game: 'drop', bet: 100, risk: 'low', rows: 8 });
  p.say(id, 'new', { type: 'casino' });
  await until('both answers', () => p.sent.length === 3);
  assert.deepEqual(p.sent.map((s) => [s.conn, s.msg.why ?? s.msg.type]), [['old', 'seat'], ['old', 'seat'], ['new', 'casino']]);
  assert.deepEqual([p.sent[2].msg.next, p.sent[2].msg.coins, coins(id)], [1, 1_000, 1_000]);
});

test('a failure that takes the whole batch with it: nothing of it is taken, and what waits behind it is played in the next', async (t) => {
  const [a, b, c] = await Promise.all([guest(), guest(), guest()]);
  const p = paper(t);
  for (const id of [a, b, c]) p.sit(id, id, 'drop');
  sqlite.exec(`CREATE TEMP TRIGGER gone BEFORE INSERT ON instagib_casino_rounds WHEN NEW.player_id = '${b}' BEGIN SELECT RAISE(ROLLBACK, 'gone'); END`);
  const now = performance.now();
  const clock = t.mock.method(performance, 'now', () => now); // all three in one batch, however slow this machine is
  try {
    for (const id of [a, b, c]) p.say(id, id, { type: 'casino-bet', n: 1, game: 'drop', bet: 5, risk: 'low', rows: 8 });
    await until('three answers', () => p.sent.length === 3);
  } finally {
    clock.mock.restore();
    sqlite.exec('DROP TRIGGER gone');
  }
  assert.deepEqual(p.sent.map((s) => [s.conn, s.msg.why ?? s.msg.type]), [[a, 'error'], [b, 'error'], [c, 'casino-round']]);
  assert.deepEqual([a, b, c].map((id) => [coins(id) * 100 + book.accountOf(id).change, book.accountOf(id).n]), [[100_000, 1], [100_000, 1], [100_000 + p.sent[2].msg.won - 500, 2]]);
});

test('the server stops while somebody else holds the database: a second and a half at most, and nothing is taken', async (t) => {
  const id = await guest();
  const p = paper(t);
  p.sit(id, 'c', 'drop');
  const other = new Database(databasePath);
  other.exec('BEGIN IMMEDIATE');
  p.say(id, 'c', { type: 'casino-bet', n: 1, game: 'drop', bet: 100, risk: 'low', rows: 8 });
  const from = performance.now();
  p.floor.stop();
  const took = performance.now() - from;
  other.exec('ROLLBACK');
  other.close();
  assert.ok(took > 1_000 && took < 2_500, `${took} ms`);
  assert.deepEqual(p.sent.map((s) => s.msg.why), ['error']);
  await pause(100);
  assert.deepEqual([coins(id), book.accountOf(id).n, sqlite.pragma('busy_timeout', { simple: true })], [1_000, 1, 5_000]);
});

test('more rounds than one batch holds: one sweep, and the rest goes on at once', async (t) => {
  const p = paper(t);
  const people = await Promise.all(Array.from({ length: 45 }, guest));
  for (const id of people) mines(id, 10, Date.now() - CASINO.waitMs - 1);
  p.floor.sweep(Date.now());
  await until('all of them', () => people.every((id) => !book.openAt(id, 'mines')), 3_000); // the next sweep would come after 5 s
  assert.ok(people.every((id) => coins(id) === 1_000));
});

test('who only asks how things stand changes nothing; old rounds go after a hundred new ones', async (t) => {
  const id = await guest();
  const long = Date.now() - 40 * 86_400_000;
  book.accountOf(id);
  for (let n = 1; n <= 150; n++) book.enter(id, { n, at: long, game: 'drop', bet: 5, staked: 5, won: 0, jackpot: 0, choice: '{"risk":"low","rows":8}', moves: '', by: '' });
  sqlite.prepare('UPDATE instagib_casino_accounts SET n = 199 WHERE player_id = ?').run(id);
  const kept = () => sqlite.prepare('SELECT COUNT(*) FROM instagib_casino_rounds WHERE player_id = ?').pluck().get(id);
  const p = paper(t);
  p.sit(id, 'c', 'drop');
  p.say(id, 'c', { type: 'casino' });
  await pause(400);
  assert.equal(kept(), 150);
  for (const n of [199, 200]) p.say(id, 'c', { type: 'casino-bet', n, game: 'drop', bet: 5, risk: 'low', rows: 8 });
  await until('the old ones gone', () => kept() === 2);
});

test('while the disk is busy nothing is written; two seconds at most', async (t) => {
  const id = await guest();
  let busy = true;
  const p = paper(t, { waits: () => busy });
  p.sit(id, 'c', 'drop');
  mines(id, 10, Date.now() - CASINO.waitMs - 1);
  p.say(id, 'c', { type: 'casino-bet', n: 2, game: 'drop', bet: 5, risk: 'low', rows: 8 });
  p.floor.sweep(Date.now());
  await pause(300);
  assert.equal(p.sent.length, 0);
  assert.ok(book.openAt(id, 'mines'));
  busy = false;
  await until('both', () => p.sent.length === 1 && !book.openAt(id, 'mines'));
  busy = true;
  const from = Date.now();
  p.say(id, 'c', { type: 'casino-bet', n: 3, game: 'drop', bet: 5, risk: 'low', rows: 8 });
  await until('played anyway', () => p.sent.length === 2, 4_000);
  assert.ok(Date.now() - from >= 1_900);
});
