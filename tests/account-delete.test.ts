// "Delete my account": everything of the player goes, everything of everybody else
// stays. Runs on a database written by the game that was live before v2. The list of
// tables comes from the database, so a table added later fails here until
// server/account-delete.ts (or WIPE in server/guests.ts) says what happens to it.
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import Database from 'better-sqlite3';
import cookieParser from 'cookie-parser';
import express from 'express';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { WebSocket } from 'ws';
import { account, createRoom, ORIGIN, pause, rawClient, startServer, testEnv, until, type TestServer } from './helpers/server';

const dir = testEnv('account-delete');
process.env.WAVEDASH_GAME_CLOUD_IDS = 'our-game';
process.env.TRUST_PROXY_HOPS = '1'; // every request from an address of its own: the limit per address isn't the subject here
process.env.TRUST_PROXY_HEADER = 'x-forwarded-for';
let address = 0;
const old = new Database(join(dir, 'instagib.sqlite'));
old.pragma('secure_delete = ON'); // as the game does, or leftovers of making this file would look like ours
old.exec(readFileSync(new URL('./fixtures/production-accounts.sql', import.meta.url), 'utf8'));
old.prepare(`UPDATE instagib_trades SET created_at = ? WHERE state = 'pending'`).run(Date.now() - 1000);
old.close();

const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');
const { authRouter } = await import('../server/auth');
const del = await import('../server/account-delete');
const { TOKEN_ACTOR, GONE, GONE_NAME, holdName, nameTaken, NAME_HOLD_MS } = await import('../server/gone');
const { createGuest, WIPE } = await import('../server/guests');
const market = await import('../server/market');
const trades = await import('../server/trades');
const friends = await import('../server/friends');
const economy = await import('../server/economy');
const rewards = await import('../server/rewards');
const letters = await import('../server/letters');
const metrics = await import('../server/admin-metrics');
const { flushWrites } = await import('../server/write-buffer');
const { getLeaderboard, getRankedLeaderboard } = db;

let server: TestServer;
let auth: { url: string; close: () => void }; // the same routes in this process, to stand in for Wavedash
const realFetch = globalThis.fetch;
const keys = await generateKeyPair('RS256');
before(async () => {
  server = await startServer({ RANKED_NO_SHOW_MS: '60000' });
  const jwk = { ...(await exportJWK(keys.publicKey)), alg: 'RS256', use: 'sig', kid: 'test' };
  globalThis.fetch = ((input: any, init: any) => String(input?.url ?? input).includes('auth.wavedash.com')
    ? Promise.resolve(new Response(JSON.stringify({ keys: [jwk] }), { headers: { 'Content-Type': 'application/json' } })) : realFetch(input, init)) as typeof fetch;
  const app = express().use(cookieParser(), express.json()).use('/api', authRouter);
  const listening = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => listening.once('listening', resolve));
  auth = { url: `http://127.0.0.1:${(listening.address() as { port: number }).port}`, close: () => { listening.close(); listening.closeAllConnections(); } };
});
after(async () => { globalThis.fetch = realFetch; auth?.close(); await server?.stop(); });

type Column = { name: string; type: string; pk: number };
type Row = Record<string, unknown>;
const tables = () => sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").pluck().all() as string[];
const columns = (table: string) => sqlite.prepare(`PRAGMA table_info(${table})`).all() as Column[];
const rows = (table: string) => sqlite.prepare(`SELECT * FROM ${table} ORDER BY 1`).all() as Row[];
const text = (row: Row) => JSON.stringify(Object.values(row).map((v) => (Buffer.isBuffer(v) ? v.toString('latin1') : v)));
const one = (sql: string, ...a: unknown[]) => sqlite.prepare(sql).pluck().get(...a);

const PASSWORD = 'correct horse';
function setPassword(id: string, password = PASSWORD): void {
  sqlite.prepare("UPDATE instagib_users SET pw_salt = 'salt', pw_hash = ? WHERE id = ?").run(scryptSync(password, 'salt', 64).toString('hex'), id);
}
function session(id: string): string {
  const token = randomBytes(32).toString('base64url');
  db.createSession(token, id, Date.now());
  return token;
}
async function call(path: string, body: object | undefined, cookie = '', base = server.http): Promise<{ status: number; body: any; cookie: string }> {
  const r = await realFetch(`${base}/api${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Forwarded-For': `203.0.113.${++address % 250}`, ...(cookie ? { Cookie: `igsession=${cookie}` } : {}) },
    ...(body && { body: JSON.stringify(body) }),
  });
  return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get('set-cookie') ?? '' };
}
const erase = (cookie: string, body: object = { password: PASSWORD }, base?: string) => call('/auth/delete', body, cookie, base);

// Columns that say who: an ID, a name, an address.
const WHO = /^(player|user|owner|actor|target|from|to|seller|buyer|sender|account|guest|author|friend|partner|rival|winner|loser|blocked|reporter|holder)(_id)?$/;
const NAME = /^(user|player|actor|guest|owner)_?name$/;
const isPersonal = (c: Column) => WHO.test(c.name) || NAME.test(c.name) || /(^|_)(ip|email|user_agent|agent)$/.test(c.name) || c.name.endsWith('_by');
const withoutRule = () => tables().filter((t) => !(t in del.SHARED) && !WIPE[t] && !del.NOBODYS.includes(t));

type Person = { id: string; name: string; email: string; ip: string; mark: string };
// One row, everything in it theirs.
function fill(table: string, p: Person): void {
  const row: Row = {};
  const cols = columns(table);
  for (const c of cols) {
    if (WHO.test(c.name) || c.name.endsWith('_by')) row[c.name] = p.id;
    else if (NAME.test(c.name)) row[c.name] = p.name;
    else if (c.name === 'ip') row[c.name] = p.ip;
    else if (c.name === 'email') row[c.name] = p.email;
    else if (c.type === 'BLOB') row[c.name] = Buffer.from(p.mark);
    else if (c.type === 'TEXT') row[c.name] = p.mark;
    else if (!c.pk || cols.filter((k) => k.pk).length > 1) row[c.name] = 1; // a key of its own counts by itself
  }
  if (table === 'instagib_codes') Object.assign(row, { code: 'XMAS', reward: '{}', note: '' });
  if (table === 'instagib_reopen') Object.assign(row, { id: 'ROOM1', room: JSON.stringify({ id: 'ROOM1', name: `${p.name}'s Lobby`, pair: [p.id, 'old_mid'] }) });
  if (table === 'instagib_trades') Object.assign(row, { give: '[]', get: '[]', to_id: 'old_mid', state: 'expired' });
  const names = Object.keys(row);
  sqlite.prepare(`INSERT OR IGNORE INTO ${table} (${names.join(', ')}) VALUES (${names.map((n) => `@${n}`).join(', ')})`).run(row);
  assert.ok(rows(table).some((r) => text(r).includes(p.id)), `${table} not filled`);
}
// Where something of theirs still stands.
function traces(p: Person): string[] {
  const seek = [p.id, p.name, p.email, p.ip, p.mark].map((s) => s.toLowerCase());
  return tables().flatMap((t) => rows(t).filter((r) => seek.some((s) => text(r).toLowerCase().includes(s))).map((r) => `${t}: ${text(r)}`));
}

test('every table has a rule, and one added without a rule is noticed', () => {
  assert.deepEqual(withoutRule(), [], 'say in server/account-delete.ts what happens to these tables');
  const now = tables();
  assert.deepEqual([...Object.keys(del.SHARED), ...del.NOBODYS].filter((t) => !now.includes(t)), [], 'a rule for a table that is gone');
  assert.deepEqual(del.NOBODYS.flatMap((t) => columns(t).filter(isPersonal).map((c) => `${t}.${c.name}`)), [], 'said to be nobody\'s');
  sqlite.exec('CREATE TABLE instagib_new_idea (player_id TEXT, x TEXT)');
  try { assert.deepEqual(withoutRule(), ['instagib_new_idea']); } finally { sqlite.exec('DROP TABLE instagib_new_idea'); }
});

test('nothing of the player is left in any table, and everything of the others is', async () => {
  const vet: Person = { id: 'old_vet', name: 'OldVet', email: 'vet@example.test', ip: '198.51.100.9', mark: 'mark-of-the-vet' };
  const max: Person = { id: 'old_max', name: 'OldMax', email: 'max@example.test', ip: '198.51.100.7', mark: 'mark-of-max' };
  setPassword(vet.id);
  sqlite.prepare('UPDATE instagib_users SET email = ? WHERE id = ?').run(vet.email, vet.id);
  sqlite.prepare('UPDATE instagib_users SET email = ?, is_admin = 1 WHERE id = ?').run(max.email, max.id);
  const [phone, desk] = [session(vet.id), session(vet.id)];
  // What the two did together, on top of what production's code had written.
  const sale = market.buyListing('old_max', 3);
  assert.ok(sale.ok, JSON.stringify(sale));
  const swap = trades.createOffer('old_max', { to: 'OldVet', giveItems: [], giveCredits: 10, getItems: [], getCredits: 0, note: 'thanks, oldvet!' });
  assert.ok(swap.ok);
  db.logEvent({ event: 'admin.verify', actorId: max.id, actorName: max.name, targetId: vet.id, detail: { username: vet.name, reason: 'OldVet asked' }, ip: max.ip });
  db.logEvent({ event: 'admin.verify', actorId: vet.id, actorName: vet.name, targetId: max.id, detail: { username: max.name }, ip: vet.ip });
  db.logEvent({ event: 'match', actorId: vet.id, actorName: 'WasCalledThis', detail: { mode: 'ffa', kills: 3 }, ip: vet.ip });
  sqlite.prepare(`INSERT OR REPLACE INTO instagib_ach_stats (player_id, data, updated_at) VALUES ('old_max', ?, 1)`).run(JSON.stringify({ s: { frags: 7 }, maps: {}, won: {}, met: { old_vet: 6, old_mid: 2 }, duel: { day: 1, n: { old_vet: 2 } } }));
  const guest = createGuest('oldvet'); // took the name before it was registered
  sqlite.prepare('INSERT OR REPLACE INTO instagib_friends VALUES (?, ?, ?, 1), (?, ?, ?, 1), (?, ?, ?, 1)').run('old_vet', 'old_max', 'friend', 'old_max', 'old_vet', 'friend', 'old_mid', 'old_vet', 'blocked');
  for (const table of tables().filter((t) => columns(t).some(isPersonal) || t in del.SHARED)) if (table !== 'instagib_users') fill(table, vet);
  assert.ok(traces(vet).length > 200);

  const mine = (t: string) => rows(t).filter((r) => !/old_?vet|mark-of-the-vet/i.test(text(r)));
  const others = new Map(tables().map((t) => [t, mine(t)]));
  const theirs = {
    credits: one('SELECT credits FROM instagib_stats WHERE player_id = ?', max.id),
    items: sqlite.prepare("SELECT uid, def, state FROM instagib_items WHERE owner_id = ? ORDER BY uid").all(max.id),
    ranked: sqlite.prepare('SELECT * FROM instagib_ranked WHERE player_id = ?').get(max.id),
    sales: market.myListings(max.id).recentSales, trades: trades.listTrades(max.id).history,
    prices: market.priceHistory('hat.samurai').sales,
  };
  assert.equal(theirs.sales[0].buyer, 'OldVet');

  assert.equal((await erase(phone, { password: 'wrong horse' })).status, 403);
  const done = await erase(phone);
  assert.deepEqual([done.status, done.body], [200, { ok: true }]);
  assert.match(done.cookie, /igsession=;/);

  assert.deepEqual(traces(vet), []);
  assert.deepEqual(rows('instagib_audit').filter((r) => text(r).includes('WasCalledThis')), []);
  for (const t of tables()) {
    const left = new Map(rows(t).map((r) => [text(r), r]));
    assert.deepEqual(others.get(t)!.filter((r) => !left.has(text(r))), [], `${t}: something of somebody else's changed`);
  }
  // Signed out on every device.
  for (const cookie of [phone, desk]) assert.equal((await call('/auth/me', undefined, cookie)).body.user, null);
  assert.equal((await call('/auth/login', { username: 'OldVet', password: PASSWORD })).status, 401);
  assert.equal((await erase(desk)).status, 401);

  // The others' books are whole, without the name.
  assert.equal(one('SELECT credits FROM instagib_stats WHERE player_id = ?', max.id), theirs.credits);
  assert.deepEqual(sqlite.prepare("SELECT uid, def, state FROM instagib_items WHERE owner_id = ? ORDER BY uid").all(max.id), theirs.items);
  assert.deepEqual(sqlite.prepare('SELECT * FROM instagib_ranked WHERE player_id = ?').get(max.id), theirs.ranked);
  assert.deepEqual(market.priceHistory('hat.samurai').sales, theirs.prices);
  assert.deepEqual(market.myListings(max.id).recentSales, theirs.sales.map((s) => ({ ...s, buyer: s.buyer === 'OldVet' ? GONE_NAME : s.buyer })));
  const now = trades.listTrades(max.id);
  assert.equal(now.outgoing.length, 0);
  assert.deepEqual([now.history.find((t) => t.id === 2)?.state, now.history.find((t) => t.id === swap.trade.id)?.state], ['cancelled', 'cancelled']);
  assert.equal(now.history.find((t) => t.id === swap.trade.id)?.note, `thanks, ${GONE_NAME}!`);
  assert.deepEqual(trades.acceptTrade(max.id, 2), { ok: false, error: 'not_pending' });
  for (const t of theirs.trades) {
    const kept = now.history.find((x) => x.id === t.id)!;
    const pick = (x: typeof t) => [x.state, x.give.credits, x.get.credits, ...[...x.give.items, ...x.get.items].map((i) => `${i.uid} ${i.def} ${i.mint}`)];
    assert.deepEqual(pick(kept), pick(t));
    if (t.from === 'OldVet' || t.to === 'OldVet') assert.ok([kept.from, kept.to].includes(GONE_NAME));
  }
  assert.equal(one("SELECT COUNT(*) FROM instagib_market WHERE state = 'active' AND seller_id = ?", GONE), 0);
  assert.ok(market.browse({}).listings.every((l) => l.seller !== GONE_NAME));
  // The item they had sold is still the buyer's, and its history says how it got there.
  const history = economy.itemHistory(String(one('SELECT uid FROM instagib_market WHERE id = 3')))!;
  assert.equal(history.owner, 'OldMax');
  assert.ok(history.events.some((e) => e.kind === 'sale' && e.from === GONE_NAME && e.to === 'OldMax'));
  // The log keeps what other people did, and counts still add up.
  const log = (sql: string) => sqlite.prepare(`SELECT actor_id, actor_name, target_id, detail, ip FROM instagib_audit WHERE ${sql}`).get();
  assert.deepEqual(log("event = 'admin.verify' AND actor_id = 'old_max'"), { actor_id: 'old_max', actor_name: 'OldMax', target_id: GONE, detail: JSON.stringify({ username: GONE_NAME, reason: `${GONE_NAME} asked` }), ip: max.ip });
  assert.deepEqual(log("event = 'admin.verify' AND target_id = 'old_max'"), { actor_id: GONE, actor_name: GONE_NAME, target_id: 'old_max', detail: '{"username":"OldMax"}', ip: '' });
  assert.equal(one("SELECT COUNT(*) FROM instagib_audit WHERE event = 'ranked.match'"), 2);
  const met = JSON.parse(String(one("SELECT data FROM instagib_ach_stats WHERE player_id = 'old_max'")));
  assert.deepEqual([Object.values(met.met).sort(), Object.values(met.duel.n), met.met.old_mid, met.s.frags], [[2, 6], [2], 2, 7]);
  assert.equal(db.findUserById(guest)?.username, 'Guest');
  assert.equal(one("SELECT COUNT(*) FROM instagib_friends WHERE player_id = 'old_max'"), 0);
  assert.equal(friends.friendAction('old_max', 'add', 'OldVet').ok, false);
  // Boards.
  assert.ok(![...getLeaderboard({ sort: 'kills', limit: 50 }), ...getRankedLeaderboard(50)].some((r) => r.id === vet.id || r.userName === vet.name));
  assert.equal(sqlite.pragma('integrity_check', { simple: true }), 'ok');
  // Nor is it lying around in the file, where SQLite leaves what it has deleted.
  sqlite.pragma('wal_checkpoint(TRUNCATE)');
  const file = readFileSync(join(dir, 'instagib.sqlite')).toString('latin1');
  for (const what of [vet.id, vet.name, vet.email, vet.ip, vet.mark]) assert.ok(!file.includes(what), `${what} is still in the file`);
});

test('the name is held for 30 days, for everybody', async () => {
  assert.deepEqual((await call('/auth/name', { username: 'oldVET' })).body, { name: 'taken' });
  assert.equal((await call('/auth/register', { username: 'OldVet', password: PASSWORD })).body.error, 'taken');
  assert.equal((await call('/auth/guest', { username: 'OldVet' })).body.error, 'taken');
  assert.equal(nameTaken('oldvet', Date.now() + NAME_HOLD_MS - 60_000), true);
  assert.equal(nameTaken('oldvet', Date.now() + NAME_HOLD_MS + 60_000), false);
  assert.equal(rows('instagib_held_names').length, 1);
  holdName('somebody', Date.now() + NAME_HOLD_MS + 60_000); // the next one clears what has run out
  assert.deepEqual(rows('instagib_held_names').length, 1);
  assert.equal(nameTaken('oldvet'), false);
});

test('only the owner, with the password again, and not too often', async () => {
  const cookie = await account('nova', 'NovaDel');
  setPassword('nova');
  const guest = createGuest('Moth');
  assert.equal((await erase('')).status, 401);
  assert.equal((await erase(session(guest))).status, 401);
  assert.equal((await erase('x'.repeat(43))).status, 401);
  assert.equal((await call('/auth/me', undefined, cookie)).body.user.hasPassword, true);
  for (const body of [{}, { password: '' }, { password: 7 }, { token: 'x' }]) assert.deepEqual([(await erase(cookie, body, auth.url)).status, !!db.findUserById('nova')], [403, true]);
  assert.equal((await erase(cookie, { password: 'wrong' }, auth.url)).body.error, 'wrong_password');
  assert.deepEqual([(await erase(cookie, { password: PASSWORD }, auth.url)).status, !!db.findUserById('nova')], [429, true]); // the sixth, though it is right
  assert.ok(db.findUserById(guest));
});

test('while it is being deleted nobody gets in, and nothing is left waiting', async () => {
  const cookie = await account('acct_mid', 'MidWay');
  setPassword('acct_mid');
  db.logEventLater({ event: 'aim.outlier', actorId: 'acct_mid', actorName: 'MidWay', detail: { shots: 9 }, ip: '198.51.100.3' }); // still in memory
  let login: ReturnType<typeof call> | undefined;
  del.onLeaving((id) => {
    if (id !== 'acct_mid') return;
    assert.equal(db.userIdFromSession(cookie), '');
    // The password is right and the account is still there when they start; it isn't when the hash is done.
    login = call('/auth/login', { username: 'MidWay', password: PASSWORD }, '', auth.url);
    // An item of theirs changes hands after other people's rows were searched.
    setImmediate(() => economy.itemEvent('late-item', 'sale', 'acct_mid', 'old_max', { price: 5 }));
  });
  assert.equal((await erase(cookie, undefined, auth.url)).status, 200);
  assert.equal((await login!).status, 401);
  flushWrites();
  assert.deepEqual(traces({ id: 'acct_mid', name: 'MidWay', email: 'acct_mid', ip: '198.51.100.3', mark: 'acct_mid' }), []);
});

test('a Wavedash account asks for its own fresh Wavedash token', async () => {
  const token = (sub: string, exp = '5m') => new SignJWT({ gcid: 'our-game', scope: 'gameplay' }).setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .setIssuer('https://auth.wavedash.com').setAudience('gameplay.wavedash.com').setSubject(sub).setIssuedAt(Date.now() / 1000 - 7200 | 0).setExpirationTime(exp).sign(keys.privateKey);
  const signIn = async (sub: string, username: string) => {
    const r = await call('/auth/wavedash', { token: await token(sub), username }, '', auth.url);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return { cookie: /igsession=([^;]+)/.exec(r.cookie)![1], user: r.body.user };
  };
  const [wren, finch] = [await signIn('wd-wren', 'WrenWave'), await signIn('wd-finch', 'FinchWave')];
  assert.deepEqual([wren.user.username, wren.user.hasPassword], ['WrenWave', false]);
  assert.ok(finch.user);
  const id = db.findUserByName('wrenwave')!.id;
  assert.equal((await erase(wren.cookie, { password: '' }, auth.url)).body.error, 'invalid_wavedash');
  assert.equal((await erase(wren.cookie, { token: await token('wd-finch') }, auth.url)).body.error, 'invalid_wavedash'); // a real token, somebody else's
  assert.equal((await erase(wren.cookie, { token: await token('wd-wren', '-1m') }, auth.url)).body.error, 'invalid_wavedash'); // used up
  assert.ok(db.findUserById(id));
  // Linked to an account that has a password: the token alone won't do.
  const linked = await account('acct_linked', 'LinkedOne');
  assert.equal((await call('/auth/wavedash', { token: await token('wd-linked'), link: true }, linked, auth.url)).status, 200);
  assert.equal((await erase(linked, { token: await token('wd-linked') }, auth.url)).body.error, 'wrong_password');
  assert.ok(db.findUserById('acct_linked'));

  assert.equal((await erase(wren.cookie, { token: await token('wd-wren') }, auth.url)).status, 200);
  assert.deepEqual([db.findUserById(id), one('SELECT COUNT(*) FROM instagib_wavedash_accounts WHERE wavedash_id = ?', 'wd-wren')], [undefined, 0]);
  // Starting the game on Wavedash again makes a new, empty account; the old name isn't free.
  const again = await signIn('wd-wren', 'WrenWave');
  assert.match(again.user.username, /^Wavedash_/);
  assert.equal(one('SELECT COUNT(*) FROM instagib_audit WHERE actor_id = ? AND event = ?', id, 'login'), 0);
});

test('the only admin stays, a second one may go', async () => {
  sqlite.prepare('UPDATE instagib_users SET is_admin = 0').run();
  for (const id of ['ada', 'bea']) { await account(id, `${id}_admin`); setPassword(id); db.setAdmin(id, true); }
  db.logEvent({ event: 'admin.code_create', actorId: 'bea', actorName: 'bea_admin', targetId: 'XMAS', detail: { note: 'by bea_admin' }, ip: '198.51.100.1' });
  // Both at the same time: neither is the only one when they ask, but one has to stay.
  let second: Promise<string> | undefined;
  del.onLeaving((id) => { if (id === 'ada') second = del.deleteAccount('bea'); });
  const ada = session('ada');
  const first = await erase(ada, undefined, auth.url);
  assert.deepEqual([first.body, await second], [{ error: 'last_admin' }, 'ok']);
  assert.equal((await call('/auth/me', undefined, ada, auth.url)).body.user.isAdmin, true); // let in again
  assert.deepEqual([(await erase(ada)).status, one('SELECT COUNT(*) FROM instagib_users WHERE is_admin = 1')], [409, 1]);
  // What an admin did as staff stays in the log, without them.
  assert.deepEqual(sqlite.prepare("SELECT actor_id, actor_name, detail, ip FROM instagib_audit WHERE target_id = 'XMAS'").get(), { actor_id: GONE, actor_name: GONE_NAME, detail: `{"note":"by ${GONE_NAME}"}`, ip: '' });
});

test('a player named like one of the game\'s own words takes only the name along', async () => {
  const cookie = await account('acct_epic', 'Epic');
  setPassword('acct_epic');
  const detail = { quality: ['epic'], note: 'Epic, epic_fan and hat.epic', by: 'acct_epic', like: 'acct_epic2' };
  db.logEvent({ event: 'admin.mint', actorId: 'old_mid', actorName: 'OldMid', targetId: 'acct_epic', detail });
  assert.equal((await erase(cookie)).status, 200);
  assert.deepEqual(JSON.parse(String(one("SELECT detail FROM instagib_audit WHERE event = 'admin.mint'"))),
    { quality: ['epic'], note: `${GONE_NAME}, epic_fan and hat.epic`, by: GONE, like: 'acct_epic2' });
});

test('every list that names a player says "Deleted player", never the ID, on admin pages too', async () => {
  const [id, name] = ['acct_gina', 'GinaGone'];
  const cookie = await account(id, name);
  setPassword(id);
  db.setAdmin(id, true);
  for (const who of [id, 'old_max']) {
    economy.ensureOnboarded(who);
    sqlite.prepare('UPDATE instagib_stats SET total_xp = 1000000, total_games = 1000, credits = 9000 WHERE player_id = ?').run(who);
  }
  const make = (owner: string, by = id) => { const r = economy.adminMint(by, { player: owner, def: 'hat.samurai' } as never); assert.ok(r.ok, JSON.stringify(r)); return r.items[0].uid; };
  // A sale and a trade, both ways, a gift from them and one to them, a code of theirs and one they used.
  const [sold, bought, given, got, open] = [make(id), make('old_max'), make(id), make('old_max'), make(id)];
  const sell = (from: string, to: string, uid: string) => {
    const l = market.listItem(from, uid, 1500);
    assert.ok(l.ok, JSON.stringify(l));
    if (to) assert.equal(market.buyListing(to, l.listing.id).ok, true);
  };
  sell(id, 'old_max', sold); sell('old_max', id, bought); sell(id, '', open);
  const swap = trades.createOffer(id, { to: 'OldMax', giveItems: [given], getItems: [got], giveCredits: 0, getCredits: 0 });
  assert.ok(swap.ok && trades.acceptTrade('old_max', swap.trade.id).ok);
  const gift = (from: string, to: string) => {
    assert.equal(letters.sendLetter(from, { to: 'one', playerId: to, title: 'A hat', reward: { items: [{ def: 'hat.samurai' }] } }).ok, true);
    const r = rewards.claimMessage(to, rewards.inboxOf(to).messages[0].id);
    assert.ok(r.ok, JSON.stringify(r));
    return r.granted.items[0].uid;
  };
  const hat = gift(id, 'old_max'), theirs = gift('ada', id);
  assert.ok(rewards.adminCreateCode(id, { code: 'GINAS', maxUses: 5, reward: { credits: 5 } }).ok && rewards.adminCreateCode(TOKEN_ACTOR, { code: 'ROBOTS', maxUses: 5, reward: { credits: 5 } }).ok);
  for (const [who, code] of [[id, 'ROBOTS'], ['old_max', 'GINAS']]) assert.equal(rewards.redeemCode(who, code, who).ok, true);
  assert.equal(economy.adminRevoke(id, hat, 'test').ok, true);
  assert.equal(friends.friendAction('old_max', 'add', name).ok, true);

  const uids = [sold, bought, given, got, open, hat, theirs];
  const codes = () => rewards.adminListCodes().map((c) => c.code);
  const everywhere = () => ({
    market: [market.browse({}), market.myListings('old_max')], trades: trades.listTrades('old_max'), inbox: rewards.inboxOf('old_max'),
    history: Object.fromEntries(uids.map((uid) => [uid, economy.itemHistory(uid)])),
    codes: rewards.adminListCodes(), used: Object.fromEntries(codes().map((c) => [c, rewards.adminCodeRedemptions(c)])),
    friends: friends.friendsList('old_max'), boards: [getLeaderboard({ sort: 'kills', limit: 50 }), getRankedLeaderboard(50)],
    log: db.getAuditLog(500), matches: db.getRecentMatches(100), players: [metrics.searchPlayers('', 50), metrics.searchPlayers(name, 50)],
  });
  const before = JSON.stringify(everywhere());
  assert.ok(before.includes(name));
  assert.equal((await erase(cookie, undefined, auth.url)).status, 200);

  let now = everywhere();
  assert.doesNotMatch(JSON.stringify(now), new RegExp(`${id}|${name}`, 'i'));
  assert.equal(now.market[1].recentSales.find((s) => s.price === 1500)?.buyer, GONE_NAME);
  assert.equal(now.trades.history.find((t) => t.id === swap.trade.id)?.from, GONE_NAME);
  const events = (uid: string) => now.history[uid]!.events.map((e) => `${e.kind}: ${e.from} > ${e.to}`);
  assert.ok(events(sold).includes(`sale: ${GONE_NAME} > OldMax`) && events(bought).includes(`sale: OldMax > ${GONE_NAME}`));
  assert.ok(events(given).includes(`trade: ${GONE_NAME} > OldMax`) && events(got).includes(`trade: OldMax > ${GONE_NAME}`));
  assert.equal(now.history[bought]!.owner, GONE_NAME);
  assert.equal((now.history[hat]!.events.at(-1)!.meta as Row).actor, GONE_NAME);
  assert.equal((now.history[sold]!.events[0].meta as Row).admin, GONE_NAME);
  assert.equal(now.history[theirs], null); // only ever theirs
  assert.deepEqual([now.codes.find((c) => c.code === 'GINAS')?.createdBy, now.codes.find((c) => c.code === 'ROBOTS')?.createdBy], [GONE_NAME, TOKEN_ACTOR]);
  assert.deepEqual(now.used.GINAS.map((r) => r.player), ['OldMax']);

  // Rows that still say who, of an account that went another way than this.
  const lost = 'lost_7f3a';
  sqlite.prepare("UPDATE instagib_market SET buyer_id = ? WHERE buyer_id = ?").run(lost, GONE);
  sqlite.prepare("UPDATE instagib_trades SET from_id = ? WHERE id = ?").run(lost, swap.trade.id);
  sqlite.prepare("UPDATE instagib_codes SET created_by = ? WHERE code = 'GINAS'").run(lost);
  sqlite.prepare("INSERT INTO instagib_code_redemptions (code, player_id, at) VALUES ('ROBOTS', ?, 1)").run(lost);
  sqlite.prepare("UPDATE instagib_items SET owner_id = ? WHERE uid = ?").run(lost, bought);
  economy.itemEvent(sold, 'revoke', lost, lost, { reason: 'test', actor: lost, admin: lost });
  now = everywhere();
  const shown = JSON.stringify({ ...now, log: null }, (key, v) => (/Id$/.test(key) ? undefined : v)); // the trade's own fields for the client
  assert.doesNotMatch(shown, new RegExp(lost));
  assert.deepEqual(now.used.ROBOTS.map((r) => r.player), [GONE_NAME]);
});

test('a menu open elsewhere doesn’t take the deleting for too many new matches', { timeout: 30_000 }, async () => {
  const { LobbyClient } = await import('../src/game/net');
  const cookie = await account('live_tab', 'LiveTabby');
  setPassword('live_tab');
  let [refused, up, cut] = [0, false, false];
  (globalThis as any).WebSocket = class extends WebSocket {
    constructor(url: string) { super(url, { origin: ORIGIN, headers: { Cookie: `igsession=${cookie}` } }); this.once('close', () => { cut = true; }); }
  };
  const lobby = new LobbyClient(server.ws, 'x');
  lobby.onRefused = () => { refused++; };
  lobby.onStatus = (s) => { up = s === 'open'; };
  try {
    lobby.connect();
    await until('the menu', () => up);
    for (let i = 0; i < 30 && !refused; i++) { lobby.createRoom({ mapId: 'causeway', isPublic: false, capacity: 2, mode: 'duel' }); await pause(20); }
    assert.equal(refused, 1, 'too many: it says so');
    await pause(300);
    refused = 0;
    assert.equal((await erase(cookie)).status, 200);
    await until('the line to be cut', () => cut);
    assert.equal(refused, 0);
  } finally { lobby.dispose(); }
});

test('in the middle of a match: out at once, the others play on, nothing is written later', async () => {
  const ids = ['live_a', 'live_b'];
  const [a, b] = [await account(ids[0], 'LiveAnna'), await account(ids[1], 'LiveBert')];
  setPassword(ids[0]);
  const me: Person = { id: ids[0], name: 'LiveAnna', email: 'none@example.test', ip: '-', mark: 'no such mark' };
  me.ip = me.mark;
  sqlite.prepare('INSERT INTO instagib_friends VALUES (?, ?, ?, 1), (?, ?, ?, 1)').run(ids[0], ids[1], 'friend', ids[1], ids[0], 'friend');
  const menu = await rawClient(server, b); // the friend, looking at the menu
  menu.send({ type: 'list' });
  const other = await rawClient(server, a); // a second device
  other.send({ type: 'list' });
  other.send({ type: 'chat', text: 'hello from me' });
  await menu.wait('chat');
  // A ranked match against somebody else.
  const c = await account('live_c', 'LiveCora');
  const queue = [await rawClient(server, a), await rawClient(server, c)];
  for (const q of queue) q.send({ type: 'ranked-queue' });
  const { roomId } = await queue[0].wait('matched');
  for (const q of queue) q.send({ type: 'join', roomId });
  for (const q of queue) await q.wait('joined');
  queue[1].messages.length = 0;
  menu.messages.length = 0;
  // A slot held for a comeback, in another room.
  const lobby = await createRoom(server, { isPublic: true }, a);
  const dropped = await rawClient(server, a);
  dropped.send({ type: 'join', roomId: lobby });
  await dropped.wait('joined');
  dropped.ws.terminate();
  await pause(100);

  const closed = Promise.all([queue[0], other].map((x) => new Promise((resolve) => x.ws.once('close', resolve))));
  const logins = [1, 2, 3].map(() => call('/auth/login', { username: 'LiveAnna', password: PASSWORD })); // hashing while the account goes
  const [done] = await Promise.all([erase(a), ...logins]);
  assert.equal(done.status, 200);
  await closed;
  assert.equal(queue[0].last('join-failed')?.reason, 'deleted');
  const result = await queue[1].wait('ranked-result');
  assert.deepEqual([result.forfeit, result.winnerId], [true, queue[1].id]);
  assert.ok(result.rating.winner.delta > 0);
  await menu.wait('friends');
  assert.deepEqual(friends.friendsList(ids[1]).friends, []);
  // The menu's chat and room list have forgotten them too.
  const fresh = await rawClient(server, b);
  fresh.send({ type: 'list' });
  await fresh.wait('presence');
  assert.ok(!JSON.stringify(fresh.messages).includes('LiveAnna'), JSON.stringify(fresh.messages));
  await pause(1_500); // whatever was still on its way
  assert.deepEqual(traces(me), []);
  assert.equal(one('SELECT COUNT(*) FROM instagib_sessions s WHERE NOT EXISTS (SELECT 1 FROM instagib_users u WHERE u.id = s.user_id)'), 0);
  assert.equal(one("SELECT rating > 1000 FROM instagib_ranked WHERE player_id = 'live_c'"), 1);
  // Matched, but gone before they sat down, or while the other one was away.
  const pairUp = async (id: string, name: string, foe: string, foeName: string) => {
    const [x, y] = [await account(id, name), await account(foe, foeName)];
    setPassword(id);
    const menus = [await rawClient(server, x), await rawClient(server, y)];
    for (const q of menus) q.send({ type: 'ranked-queue' });
    return { x, y, roomId: (await menus[1].wait('matched')).roomId as string };
  };
  const sit = async (cookie: string, room: string, type = 'join') => { const s = await rawClient(server, cookie); s.send({ type, roomId: room }); await until('an answer', () => s.last('joined') ?? s.last('join-failed')); return s; };
  const early = await pairUp('live_d', 'LiveDora', 'live_e', 'LiveEmil');
  await sit(early.y, early.roomId);
  assert.equal((await erase(early.x)).status, 200);
  const away = await pairUp('live_f', 'LiveFinn', 'live_g', 'LiveGret');
  const [f, g] = [await sit(away.x, away.roomId), await sit(away.y, away.roomId)];
  g.ws.terminate();
  await pause(100);
  f.send({ type: 'leave' });
  await pause(100);
  assert.equal((await erase(away.x)).status, 200);
  assert.equal((await sit(away.y, away.roomId, 'resume')).last('join-failed')?.reason, 'gone');
  assert.equal(one("SELECT COUNT(*) FROM instagib_ranked WHERE player_id IN ('', 'live_d', 'live_e', 'live_f', 'live_g')"), 0);
  // The server stops and writes its rooms down: not the match that has its result.
  const exit = new Promise((resolve) => server.child.once('exit', resolve));
  server.child.kill('SIGTERM');
  await exit;
  const saved = rows('instagib_reopen').map((r) => String(r.room)).join('\n');
  assert.ok(saved.includes('live_e') && !/live_[abcdfg]/.test(saved), saved);
  assert.deepEqual(traces(me), []);
});
