// "We delete them 30 days after your last visit": everything, wherever it is.
// The list of tables comes from the database, so a table added later fails here
// until server/guests.ts says what happens to it.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { account, ORIGIN, startServer, testEnv, type TestServer } from './helpers/server';

testEnv('guest-wipe');
const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');
const { createGuest, pruneGuests, WIPE } = await import('../server/guests');
let server: TestServer;
before(async () => { server = await startServer(); }); // the whole server, so every module has made its tables
after(async () => { await server.stop(); });

type Column = { name: string; type: string; pk: number };
type Row = Record<string, unknown>;
const tables = () => sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").pluck().all() as string[];
const columns = (table: string) => sqlite.prepare(`PRAGMA table_info(${table})`).all() as Column[];
const rows = (table: string) => sqlite.prepare(`SELECT * FROM ${table} ORDER BY 1`).all() as Row[];
const text = (row: Row) => JSON.stringify(Object.values(row).map((v) => (Buffer.isBuffer(v) ? v.toString('latin1') : v)));

// Columns that say who: an ID, a name, an address.
const WHO = /^(player|user|owner|actor|target|from|to|seller|buyer|sender|account|guest|author|friend|partner|rival|winner|loser|blocked|reporter)(_id)?$/;
const NAME = /^(user|player|actor|guest|owner)_?name$/;
const PERSONAL = /(^|_)(ip|email|user_agent|agent)$/;
const isPersonal = (c: Column) => WHO.test(c.name) || NAME.test(c.name) || PERSONAL.test(c.name) || c.name.endsWith('_by');
// Personal, but never a guest's: only staff make reward codes.
const STAFF = new Set(['instagib_codes.created_by']);

type Person = { id: string; name: string; ip: string; mark: string };
// One row, everything in it theirs. Rows they already have are left as they are.
function fill(table: string, p: Person): void {
  const cols = columns(table);
  const row: Row = {};
  for (const c of cols) {
    if (WHO.test(c.name)) row[c.name] = p.id;
    else if (NAME.test(c.name)) row[c.name] = p.name;
    else if (c.name === 'ip') row[c.name] = p.ip;
    else if (c.type === 'BLOB') row[c.name] = Buffer.from(p.mark);
    else if (c.type === 'TEXT') row[c.name] = p.mark;
    else if (!c.pk || cols.filter((k) => k.pk).length > 1) row[c.name] = 1; // a key of its own counts by itself
  }
  if (table === 'instagib_audit') Object.assign(row, { event: 'test', detail: JSON.stringify({ username: p.name, title: `${p.mark} "says"`, n: 1 }) });
  const names = Object.keys(row);
  sqlite.prepare(`INSERT OR IGNORE INTO ${table} (${names.join(', ')}) VALUES (${names.map((n) => `@${n}`).join(', ')})`).run(row);
  assert.ok(rows(table).some((r) => text(r).includes(p.id)), `${table} not filled`);
}

test('every table has a rule', () => {
  const now = tables();
  assert.deepEqual(now.filter((t) => !(t in WIPE)), [], 'no rule in WIPE (server/guests.ts)');
  assert.deepEqual(Object.keys(WIPE).filter((t) => !now.includes(t)), [], 'a rule for a table that is gone');
  const wrong = now.filter((t) => WIPE[t] === null && t !== 'instagib_audit').flatMap((t) => columns(t).filter(isPersonal).map((c) => `${t}.${c.name}`));
  assert.deepEqual(wrong.filter((c) => !STAFF.has(c)), [], 'said to hold nothing of a player');
});

test('a deleted guest leaves nothing behind, and nobody else notices', async () => {
  const old = Date.now() - 31 * 86_400_000;
  const guest: Person = { id: createGuest('Wisp_9', old), name: 'Wisp_9', ip: '198.51.100.9', mark: 'mark-of-the-guest' };
  const nova: Person = { id: 'nova', name: 'NovaReg', ip: '198.51.100.7', mark: 'mark-of-nova' };
  await account(nova.id, nova.name);
  const mine = tables().filter((t) => columns(t).some((c) => isPersonal(c) && !STAFF.has(`${t}.${c.name}`)) || WIPE[t]);
  assert.ok(mine.length > 18);
  for (const table of mine) for (const p of [guest, nova]) if (table !== 'instagib_users') fill(table, p);
  sqlite.prepare('UPDATE instagib_stats SET updated_at = ? WHERE player_id = ?').run(old, guest.id);
  sqlite.prepare('UPDATE instagib_sessions SET created_at = ? WHERE user_id = ?').run(old, guest.id);
  // Log rows with both of them, one still waiting in memory.
  db.logEvent({ event: 'admin.verify', actorId: nova.id, actorName: nova.name, targetId: guest.id, detail: { username: guest.name }, ip: nova.ip });
  db.logEvent({ event: 'match', actorId: guest.id, actorName: 'ffa', detail: { mode: 'ffa', kills: 3 }, ip: guest.ip });
  db.logEvent({ event: 'match', actorId: guest.id, actorName: guest.name, detail: `{"title":"${guest.mark} cut o`, ip: guest.ip });
  db.logEventLater({ event: 'aim.outlier', actorId: guest.id, actorName: guest.name, detail: { shots: 9 }, ip: guest.ip });

  const own = (t: string) => rows(t).filter((r) => !text(r).includes(guest.id));
  const others = new Map(tables().map((t) => [t, own(t)]));
  const count = (sqlite.prepare('SELECT COUNT(*) FROM instagib_audit').pluck().get() as number) + 1;
  assert.equal(pruneGuests(100), 1);

  for (const t of tables()) {
    const left = rows(t);
    for (const r of left) {
      const s = text(r);
      for (const [what, value] of Object.entries({ name: guest.name, ip: guest.ip, mark: guest.mark })) assert.ok(!s.toLowerCase().includes(value.toLowerCase()), `the guest's ${what} is still in ${t}: ${s}`);
      if (t !== 'instagib_audit') assert.ok(!s.includes(guest.id), `the guest's ID is still in ${t}: ${s}`);
    }
    assert.deepEqual(own(t), others.get(t), `${t}: something of somebody else's changed`);
  }
  assert.equal(rows('instagib_audit').length, count); // what happened stays counted
  const verify = rows('instagib_audit').find((r) => r.event === 'admin.verify')!;
  assert.deepEqual([verify.actor_name, verify.ip, verify.detail], [nova.name, nova.ip, '{"username":""}']);
  assert.equal(rows('instagib_audit').find((r) => r.actor_id === guest.id && r.event === 'match')!.detail, '{"mode":"ffa","kills":3}');
});

test('feedback and visits of a guest are filed under the guest, so they go too', async () => {
  const id = createGuest('Moth');
  const token = Buffer.from(id.padEnd(32, '0').slice(0, 32)).toString('base64url');
  db.createSession(token, id, Date.now());
  const post = (path: string, body: object) => fetch(`${server.http}/api${path}`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Cookie: `igsession=${token}` }, body: JSON.stringify(body) });
  assert.equal((await post('/feedback', { type: 'bug', title: 'A small thing', body: 'It is a very small thing.', name: 'Moth' })).status, 200);
  assert.equal((await post('/telemetry', { step: 'menu' })).status, 204);
  assert.equal(rows('instagib_feedback').filter((r) => r.player_id === id).length, 1);
  assert.equal(db.listFeedback({}).find((f) => f.title === 'A small thing')?.playerId, ''); // staff still see "guest"
  // Not visited for a month.
  assert.equal(pruneGuests(100, Date.now() + 31 * 86_400_000), 1);
  assert.equal(rows('instagib_feedback').filter((r) => r.title === 'A small thing').length, 0);
});
