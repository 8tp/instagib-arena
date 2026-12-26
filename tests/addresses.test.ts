// IP addresses go after 90 days, the rows stay. Runs on a database written by the
// game that was live before v2, with offers on its market.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mock, test } from 'node:test';
import Database from 'better-sqlite3';
import { testEnv } from './helpers/server';

const DAY = 86_400_000, NOW = Date.now(), OLD = NOW - 91 * DAY, YOUNG = NOW - 89 * DAY;
const HERE = '203.0.113.7';
const before = createHash('sha256').update(`instagib-net:${HERE}`).digest('hex').slice(0, 24); // what the old game stored
const dir = testEnv('addresses');
const old = new Database(join(dir, 'instagib.sqlite'));
old.pragma('secure_delete = ON');
old.exec(readFileSync(new URL('./fixtures/production-accounts.sql', import.meta.url), 'utf8'));
old.prepare('UPDATE instagib_market SET seller_net = ?').run(before);
old.close();

const { sqlite } = await import('../server/sqlite');
const { ADDRESS_DAYS, CLEAR, clearOldAddresses, netHash, startPrivacyClearing } = await import('../server/addresses');
const db = await import('../server/db');
const economy = await import('../server/economy');
const market = await import('../server/market');
const writes = await import('../server/write-buffer');
const { ITEM_DEFS } = await import('../src/game/items/catalog');

type Row = Record<string, any>;
const rows = (table: string) => sqlite.prepare(`SELECT * FROM ${table} ORDER BY id`).all() as Row[];
const quiet = async (work: () => Promise<void> | void): Promise<string[]> => {
  const lines: string[] = [];
  const log = mock.method(console, 'log', (...a: unknown[]) => { lines.push(a.join(' ')); });
  try { await work(); } finally { log.mock.restore(); }
  return lines;
};

test('running offers keep the same-address check under the secret key, ended ones keep nothing', () => {
  const offers = rows('instagib_market');
  assert.ok(offers.some((o) => o.state === 'active') && offers.some((o) => o.state !== 'active'), 'the old database has both');
  for (const o of offers) assert.equal(o.seller_net, o.state === 'active' ? netHash(HERE) : '');
  assert.notEqual(netHash(HERE), before);
  assert.equal(netHash(''), '');
  const file = statSync(join(dir, 'instagib-net.key'));
  assert.deepEqual([file.size, file.mode & 0o777], [32, 0o600]);
  assert.ok(!sqlite.prepare("SELECT 1 FROM sqlite_master WHERE sql LIKE '%key%' AND name LIKE '%net%'").get(), 'the key is not in the database');
});

test('an offer forgets the address the moment it ends', () => {
  for (const id of ['seller', 'buyer']) {
    db.createUser({ id, username: id, usernameLower: id, pwHash: 'x', pwSalt: 'x', email: null, createdAt: NOW - 30 * DAY });
    sqlite.prepare('INSERT OR REPLACE INTO instagib_stats (player_id, user_name, total_xp, total_games, created_at, updated_at) VALUES (?, ?, 1000000, 1000, ?, ?)').run(id, id, NOW, NOW);
    economy.ensureOnboarded(id);
    economy.addCredits(id, 5000);
  }
  const def = ITEM_DEFS.find((d) => d.tradable && !d.default && d.tier === 'common')!;
  const offer = () => {
    const { uid } = economy.mintItem({ owner: 'seller', def: def.id, origin: 'admin' });
    const r = market.listItem('seller', uid, 100, netHash(HERE));
    assert.ok(r.ok, JSON.stringify(r));
    const id = r.listing.id;
    const net = () => sqlite.prepare('SELECT seller_net FROM instagib_market WHERE id = ?').pluck().get(id);
    assert.equal(net(), netHash(HERE));
    return { id, uid, net };
  };
  const sold = offer(), taken = offer(), revoked = offer();
  assert.deepEqual(market.buyListing('buyer', sold.id, netHash(HERE)), { ok: false, error: 'same_network' });
  assert.equal(market.buyListing('buyer', sold.id, netHash('203.0.113.8')).ok, true);
  assert.equal(market.unlistItem('seller', taken.id).ok, true);
  economy.adminRevoke('admin', revoked.uid, 'test');
  assert.deepEqual([sold.net(), taken.net(), revoked.net()], ['', '', '']);
});

const log = (ts: number, r: { event?: string; id?: string; name?: string; ip?: string }) => sqlite.prepare(
  'INSERT INTO instagib_audit (ts, event, actor_id, actor_name, target_id, detail, ip) VALUES (?, ?, ?, ?, ?, ?, ?)',
).run(ts, r.event ?? 'match', r.id ?? '', r.name ?? '', 'somebody', '{"kills":3}', r.ip ?? HERE);
const feedback = (ts: number, id: string) => sqlite.prepare(
  "INSERT INTO instagib_feedback (ts, player_id, player_name, type, title, body, status, ip, user_agent, updated_at) VALUES (?, ?, 'Typed', 'bug', 'Title', 'What happened', 'open', ?, 'Browser/1', ?)",
).run(ts, id, HERE, ts);

test('after 90 days only the address goes, and the typed name where nobody is behind the row', async () => {
  const guest = (await import('../server/guests')).createGuest('Visitor');
  for (const ts of [OLD, YOUNG]) {
    log(ts, { event: 'login', id: 'buyer', name: 'buyer' });
    log(ts, { id: guest, name: 'Visitor' });
    log(ts, { name: 'Typed' });
    log(ts, { name: 'Typed', ip: '' });
    log(ts, { event: 'funnel' });
    for (const id of ['buyer', guest, '']) feedback(ts, id);
  }
  const at = sqlite.prepare("UPDATE instagib_market SET created_at = ? WHERE id = (SELECT MIN(id) FROM instagib_market WHERE state = 'active' AND created_at <> ?)");
  const active = rows('instagib_market').filter((o) => o.state === 'active');
  for (const [i, ts] of [OLD, YOUNG].entries()) {
    if (!active[i]) sqlite.prepare("INSERT INTO instagib_market (uid, seller_id, price, created_at, seller_net) VALUES ('x', 'seller', 5, ?, ?)").run(ts, netHash(HERE));
    else at.run(ts, OLD);
  }
  sqlite.prepare("UPDATE instagib_market SET created_at = ? WHERE state = 'active' AND created_at NOT IN (?, ?)").run(YOUNG, OLD, YOUNG);

  const was = { log: rows('instagib_audit'), feedback: rows('instagib_feedback'), market: rows('instagib_market') };
  const edge = NOW - ADDRESS_DAYS * DAY;
  assert.ok(was.market.some((o) => o.created_at < edge && o.seller_net) && was.market.some((o) => o.created_at >= edge && o.seller_net), 'an old and a young offer');
  await quiet(() => clearOldAddresses(NOW));
  assert.deepEqual(rows('instagib_audit'), was.log.map((r) => (r.ts >= edge ? r : { ...r, ip: '', actor_name: r.actor_id ? r.actor_name : '' })));
  assert.deepEqual(rows('instagib_feedback'), was.feedback.map((r) => (r.ts >= edge ? r : { ...r, ip: '', ...(!r.player_id && { player_name: '', user_agent: '' }) })));
  assert.deepEqual(rows('instagib_market'), was.market.map((o) => (o.created_at >= edge ? o : { ...o, seller_net: '' })));
  assert.equal(was.log.filter((r) => r.ts === OLD).length, 5);
  assert.ok(rows('instagib_audit').some((r) => r.ts === YOUNG && r.ip === HERE && r.actor_name === 'Typed'), 'at 89 days all is there');
});

test('small steps with a pause, smaller ones during a match, one line without an address', async () => {
  const left = sqlite.prepare("SELECT COUNT(*) FROM instagib_audit WHERE ip <> '' AND ts < ?").pluck();
  const steps = async (n: number, playing: boolean): Promise<{ biggest: number; lines: string[] }> => {
    sqlite.transaction(() => { for (let i = 0; i < n; i++) log(OLD, { name: 'Typed' }); })();
    writes.startWriteBuffer(() => playing);
    let last = n, biggest = 0;
    const look = () => { const now = left.get(NOW - 90 * DAY) as number; biggest = Math.max(biggest, last - now); last = now; };
    const clock = setInterval(look, 5);
    const lines = await quiet(() => clearOldAddresses(NOW));
    look();
    clearInterval(clock);
    assert.equal(last, 0);
    return { biggest, lines };
  };
  const idle = await steps(450, false), match = await steps(60, true);
  assert.deepEqual([idle.biggest, match.biggest], [200, 25]);
  assert.deepEqual(idle.lines, ['[privacy] addresses older than 90 days cleared: 450 log rows, 0 feedback, 0 offers, 0 reports']);
});

test('finding old rows never reads the whole log', () => {
  for (const [what, sql] of Object.entries(CLEAR)) {
    const plan = (sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all({ before: 0, limit: 1 }) as { detail: string }[]).map((r) => r.detail).join('\n');
    assert.match(plan, /USING (COVERING )?INDEX idx_\w+_address \((ts|created_at|at)<\?\)/, `${what}: ${plan}`);
    assert.doesNotMatch(plan, /^SCAN|TEMP B-TREE/m, `${what}: ${plan}`);
  }
});

test('a copy made before a migration goes after 14 days, any other file stays', async () => {
  const { copyBefore, dropOldCopies } = await import('../server/copies');
  const file = copyBefore(sqlite, 'test', NOW);
  const copies = readdirSync(dir).filter((f) => f.startsWith('instagib-before-'));
  assert.equal(copies.length, 2); // the release copy and this one
  assert.equal(statSync(file).mode & 0o777, 0o600);
  const copy = new Database(file, { readonly: true });
  assert.ok(copy.prepare("SELECT 1 FROM instagib_users WHERE id = 'buyer'").get());
  copy.close();
  // Made by older code or by hand: whoever made them decides.
  const others = ['instagib-pre-econ-v3-1.sqlite', 'instagib-20200101T000000Z.sqlite', 'notes-until-2020-01-01.sqlite'];
  for (const name of others) writeFileSync(join(dir, name), '');
  await quiet(() => dropOldCopies(sqlite.name, NOW + 14 * DAY));
  assert.ok(existsSync(file));
  assert.equal((await quiet(() => dropOldCopies(sqlite.name, NOW + 15 * DAY))).length, copies.length);
  assert.ok(!existsSync(file));
  assert.ok([...others, 'instagib.sqlite', 'instagib-net.key'].every((name) => existsSync(join(dir, name))));
  assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith('instagib-before-')), []);
});

test('the server writes no copy without an end date', () => {
  const folder = new URL('../server/', import.meta.url);
  const writers = readdirSync(folder, { recursive: true }).map(String).filter((f) => f.endsWith('.ts') && /VACUUM\s+INTO|\.backup\(|\.serialize\(|copyFile/i.test(readFileSync(new URL(f, folder), 'utf8')));
  assert.deepEqual(writers, ['copies.ts'], 'use copyBefore (server/copies.ts)');
});

test('five minutes after the start, then once a day', async () => {
  const left = join(dir, 'instagib-before-something-until-2020-01-01.sqlite');
  const has = () => !!sqlite.prepare("SELECT 1 FROM instagib_audit WHERE ip <> '' AND ts = 1").get();
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  try {
    await quiet(() => {
      log(1, {});
      writeFileSync(left, '');
      startPrivacyClearing();
      mock.timers.tick(5 * 60_000 - 1);
      assert.ok(has());
      mock.timers.tick(1);
      assert.ok(!has() && !existsSync(left));
    });
    await quiet(() => {
      log(1, {});
      mock.timers.tick(DAY - 1);
      assert.ok(has());
      mock.timers.tick(1);
      assert.ok(!has());
    });
  } finally { mock.timers.reset(); }
});

test('no other column holds an address', () => {
  const found: string[] = [];
  for (const table of sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all() as string[]) {
    for (const c of sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]) if (/(^|_)(ip|net|addr|address|agent|browser)(_|$)/i.test(c.name)) found.push(`${table}.${c.name}`);
  }
  assert.deepEqual(found.sort(), ['instagib_audit.ip', 'instagib_feedback.ip', 'instagib_feedback.user_agent', 'instagib_market.seller_net', 'instagib_reports.reporter_net', 'instagib_reports.target_net'], 'a new one needs its line in CLEAR (server/addresses.ts)');
});
