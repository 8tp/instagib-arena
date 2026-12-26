// The games corner on the staff page: the table and the switch, and who may touch them.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { account, ORIGIN, pause, startServer, testEnv, type TestServer } from './helpers/server';
import { browser, type Browser } from './helpers/mail';

const KEY = 'read-only-key-for-the-numbers';
testEnv('casino-staff');
const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');
const book = await import('../server/casino-book');
const { placeBet } = await import('../server/casino');
const { CASINO } = await import('../src/game/economy-numbers');

let server: TestServer;
let staff: Browser;
let kim: Browser;
before(async () => {
  const at = async (id: string, name: string): Promise<Browser> => { const b = browser(() => server); b.cookie = await account(id, name); return b; };
  staff = await at('ada', 'AdaStaff');
  db.setAdmin('ada', true);
  kim = await at('kim', 'Kimbo');
  sqlite.prepare("UPDATE instagib_stats SET credits = 1000, econ_v3 = 1 WHERE player_id = 'kim'").run();
  server = await startServer({ ADMIN_API_TOKEN: KEY });
});
after(() => server.stop());
const table = async (): Promise<any> => { const r = await staff.get('/admin/metrics/casino?days=7'); assert.equal(r.status, 200); return r.body; };

test('what was bet and paid, the large wins and the jackpots', async () => {
  const now = Date.now();
  const row = { at: now, bet: 50, staked: 50, choice: '', moves: '', by: '' };
  book.accountOf('kim');
  book.enter('kim', { ...row, n: 1, game: 'overcharge', won: 200_000, jackpot: 0 });
  book.enter('kim', { ...row, n: 2, game: 'popcorn', won: 0, jackpot: 412 });
  book.enter('kim', { ...row, n: 3, game: 'popcorn', won: 25_000, jackpot: 0 });
  sqlite.prepare('INSERT INTO instagib_casino_days (day, game, rounds, bet, won, jackpots, falls) VALUES (?, ?, ?, ?, ?, ?, ?)').run(book.dayOf(now), 'popcorn', 2, 100, 25_000, 412, 1);
  const t = await table();
  assert.deepEqual([t.isOpen, t.off, t.days], [true, false, 7]);
  assert.deepEqual(t.games.find((g: any) => g.game === 'popcorn'), { game: 'popcorn', rounds: 2, bet: 100, paid: 662, falls: 1, pot: CASINO.pots.popcorn.base });
  assert.deepEqual(t.wins.map((w: any) => [w.name, w.game, w.won, w.jackpot]), [['Kimbo', 'overcharge', 2_000, false], ['Kimbo', 'popcorn', 412, true]]);
});

test('the switch: for staff alone, not with the key for reading; open rounds are paid', async () => {
  assert.ok([401, 403, 404].includes((await kim.get('/admin/metrics/casino')).status));
  assert.ok([401, 403, 404].includes((await kim.post('/admin/casino', { open: false })).status));
  const headers = { Authorization: `Bearer ${KEY}`, Origin: ORIGIN, 'Content-Type': 'application/json' };
  assert.equal((await fetch(`${server.http}/api/admin/metrics/casino`, { headers })).status, 200, 'the key reads');
  assert.equal((await fetch(`${server.http}/api/admin/casino`, { method: 'POST', headers, body: '{"open":false}' })).status, 404, 'and nothing else');
  for (const open of ['false', 0, null, undefined]) assert.equal((await staff.post('/admin/casino', { open })).status, 400);
  assert.equal((await table()).isOpen, true);
  sqlite.prepare("UPDATE instagib_casino_accounts SET n = 4 WHERE player_id = 'kim'").run();
  sqlite.transaction(() => placeBet('kim', { n: 4, game: 'mines', bet: 100, mines: 3 }, Date.now()))();
  assert.equal((await table()).open, 1);
  assert.equal((await staff.post('/admin/casino', { open: false })).status, 200);
  assert.equal((await table()).isOpen, false);
  for (const end = Date.now() + 10_000; Date.now() < end && (await table()).open > 0;) await pause(50); // its thread has to start first
  assert.equal((await table()).open, 0);
  assert.equal(sqlite.prepare("SELECT credits FROM instagib_stats WHERE player_id = 'kim'").pluck().get(), 1_000);
  assert.equal((await staff.post('/admin/casino', { open: true })).status, 200);
  assert.equal((await table()).isOpen, true);
  assert.deepEqual(sqlite.prepare("SELECT event, actor_id FROM instagib_audit WHERE event LIKE 'admin.casino%' ORDER BY ts, rowid").all(), [{ event: 'admin.casino_close', actor_id: 'ada' }, { event: 'admin.casino_open', actor_id: 'ada' }]);
});
