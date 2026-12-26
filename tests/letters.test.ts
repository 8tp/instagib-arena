// Mail from us: one row per letter, a player's own copy when they next look, and the
// letter of 2.0 that everybody who played before gets once. Runs on a database that
// production wrote (no letters in it), with the real server beside.
//   node --import tsx --test tests/letters.test.ts
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, test } from 'node:test';
import Database from 'better-sqlite3';
import type { InboxMessageWire } from '../src/game/items/types';
import { LETTER_LIMITS } from '../src/game/letters';
import { account, createRoom, ORIGIN, pause, rawClient, startServer, testEnv, until, type RawClient, type TestServer } from './helpers/server';

const dir = testEnv('letters');
const old = new Database(join(dir, 'instagib.sqlite'));
old.exec(readFileSync(new URL('./fixtures/production-accounts.sql', import.meta.url), 'utf8'));
assert.equal(old.prepare(`SELECT COUNT(*) FROM sqlite_master WHERE name = 'instagib_letters'`).pluck().get(), 0, 'production has none yet');
const OLD = old.prepare('SELECT id FROM instagib_users ORDER BY id').pluck().all() as string[];
old.close();

const db = await import('../server/db');
const { sqlite } = await import('../server/sqlite');
const letters = await import('../server/letters');
const rewards = await import('../server/rewards');
const economy = await import('../server/economy');
const { createGuest } = await import('../server/guests');
const { deleteAccount } = await import('../server/account-delete');

const DAY = 86_400_000;
const inbox = (id: string) => rewards.inboxOf(id).messages;
const titles = (id: string) => inbox(id).map((m) => m.title);
const copies = (id: string) => sqlite.prepare('SELECT letter FROM instagib_inbox WHERE player_id = ? AND letter IS NOT NULL ORDER BY letter').pluck().all(id) as number[];
const release = (id: string) => inbox(id).find((m) => m.title === letters.RELEASE_LETTER.title);
const send = (to: object, letter: object = {}, now?: number) => {
  const r = letters.sendLetter('old_staff', { to: 'all', title: `Letter ${Math.random()}`, ...letter, ...to }, now);
  assert.ok(r.ok, JSON.stringify(r));
  return r;
};
const about = (id: number) => letters.sentLetters().find((l) => l.id === id)!;

let server: TestServer;
const cookies: Record<string, string> = {};
const ask = async (who: string, path: string, body?: object) => {
  const r = await fetch(`${server.http}/api${path}`, {
    method: body ? 'POST' : 'GET', headers: { Origin: ORIGIN, Cookie: `igsession=${cookies[who] ?? ''}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body),
  });
  return { status: r.status, body: await r.json() as any };
};
before(async () => {
  server = await startServer(); // the second start on this database
  for (const id of OLD) {
    cookies[id] = randomBytes(32).toString('base64url');
    db.createSession(cookies[id], id, Date.now());
  }
  cookies.newbie = await account('newbie', 'NewBie');
  sqlite.prepare('UPDATE instagib_users SET created_at = ? WHERE id = ?').run(Date.now(), 'newbie');
});

// ── The letter of 2.0 ────────────────────────────────────────────────────────
test('everybody from before 2.0 has one letter waiting, after two starts, and nobody else', () => {
  assert.equal(sqlite.prepare('SELECT COUNT(*) FROM instagib_letters').pluck().get(), 1);
  assert.equal(letters.sendReleaseLetter(), false);
  assert.equal(sqlite.prepare('SELECT COUNT(*) FROM instagib_letters').pluck().get(), 1);
  assert.deepEqual(copies(OLD[0]), [], 'sending writes no copies');
  for (const id of OLD) {
    const m = release(id)!;
    assert.deepEqual([m.body, m.pic, m.go, m.reward, m.expiresAt, m.readAt, m.claimedAt], [letters.RELEASE_LETTER.body, 'robots', 'news', { rolls: 2, items: [{ def: 'title.firstwave', bound: true }] }, 0, 0, 0]);
    assert.equal(inbox(id).filter((x) => x.title === m.title).length, 1);
  }
  assert.deepEqual(titles('newbie'), []);
  assert.deepEqual([about(1).to, about(1).delivered, about(1).read, about(1).collected], ['all', OLD.length, 0, 0]);
});

test('a new game sends none, and none later either', () => {
  const empty = mkdtempSync(join(tmpdir(), 'instagib-letters-new-'));
  const run = () => execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `
    const db = await import('./server/db.ts'); const { sqlite } = await import('./server/sqlite.ts');
    if (!sqlite.prepare('SELECT 1 FROM instagib_users').get()) db.createUser({ id: 'first', username: 'First', usernameLower: 'first', pwHash: '00', pwSalt: 'x', email: null, createdAt: 1 });
    console.log('LETTERS ' + sqlite.prepare('SELECT COUNT(*) FROM instagib_letters').pluck().get()); process.exit(0)`], { env: { ...process.env, DATA_DIR: empty }, encoding: 'utf8', stdio: 'pipe' });
  try {
    assert.match(run(), /LETTERS 0/);
    assert.match(run(), /LETTERS 0/); // now there is a player
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});

test('collected twice at once it gives once: two cases and a title that stays theirs', async () => {
  const { id } = release('old_vet')!;
  const { freeRolls } = economy.econState('old_vet');
  const got = await Promise.all(Array.from({ length: 6 }, () => ask('old_vet', `/inbox/${id}/claim`, {})));
  assert.deepEqual(got.map((r) => r.body.ok).sort(), [false, false, false, false, false, true]);
  assert.ok(got.filter((r) => !r.body.ok).every((r) => r.body.error === 'claimed'));
  assert.equal(economy.econState('old_vet').freeRolls, freeRolls + 2);
  const mine = economy.inventoryOf('old_vet').filter((i) => i.def === 'title.firstwave');
  assert.deepEqual(mine.map((i) => [i.tradable, i.state]), [[false, 'owned']]);
  assert.equal((await ask('old_vet', '/market/list', { uid: mine[0].uid, price: 500 })).body.ok, false);
  assert.equal((await ask('newbie', `/inbox/${id}/claim`, {})).body.error, 'not_found');
  assert.equal(about(1).collected, 1);
});

test('First Wave comes from nowhere else', () => {
  const reward = { items: [{ def: 'title.firstwave' }] };
  assert.equal(letters.sendLetter('old_staff', { to: 'one', playerId: 'newbie', title: 'A title', reward }).ok, false);
  assert.equal(rewards.adminCreateCode('old_staff', { code: 'WAVES', maxUses: 5, reward }).ok, false);
  assert.equal(economy.adminMint('old_staff', { player: 'newbie', def: 'title.firstwave' } as never).ok, false);
  assert.equal(economy.entitlementsFor('newbie').has('title.firstwave'), false);
  assert.equal(economy.entitlementsFor('old_staff').has('title.firstwave'), false, 'staff collect it like everybody');
});

// ── Who gets a letter ────────────────────────────────────────────────────────
test('asked for many times at once there is one copy each', async () => {
  const { id, players } = send({ to: 'all' }, { title: 'Hello everybody' });
  assert.equal(players, OLD.length + 1);
  const asked = Array.from({ length: 12 }, (_, i) => ask('old_mid', i % 2 ? '/inbox' : '/inbox?summary=1'));
  for (let i = 0; i < 40; i++) { letters.takeLetters('old_mid'); await pause(2); }
  assert.ok((await Promise.all(asked)).every((r) => r.status === 200 && r.body.waiting >= 2));
  assert.deepEqual(copies('old_mid').filter((x) => x === id), [id]);
  assert.throws(() => sqlite.prepare(`INSERT INTO instagib_inbox (player_id, kind, title, created_at, letter) VALUES ('old_mid', 'gift', 'x', 1, ?)`).run(id), /UNIQUE/);
});

test('an account made later never sees an older letter', async () => {
  send({ to: 'all' }, {}, Date.now() - 1000);
  cookies.late = await account('late', 'LateOne');
  sqlite.prepare('UPDATE instagib_users SET created_at = ? WHERE id = ?').run(Date.now(), 'late');
  assert.deepEqual((await ask('late', '/inbox')).body.messages, []);
  const { id } = send({ to: 'all' }, {}, Date.now() + 5);
  assert.deepEqual(copies('late'), []);
  assert.deepEqual(titles('late'), [about(id).title]);
});

test('played lately: who had played or signed up in those days, however late they look', () => {
  const now = Date.now();
  const played = (id: string, ago: number) => sqlite.prepare(`INSERT OR IGNORE INTO instagib_period_stats (player_id, period_key, user_name, updated_at) VALUES (?, ?, ?, ?)`)
    .run(id, `d:${new Date(now - ago * DAY).toISOString().slice(0, 10).replaceAll('-', '')}`, id, now);
  sqlite.prepare('DELETE FROM instagib_period_stats').run();
  played('old_one', 3); played('old_mid', 30);
  const { id, players } = send({ to: 'active', days: 7 });
  const has = (who: string) => { inbox(who); return copies(who).includes(id); };
  assert.equal(players, 3, 'one played, two are new');
  assert.deepEqual([has('old_one'), has('old_mid'), has('newbie'), has('late'), has('old_max')], [true, false, true, true, false]);
  played('old_max', 0); // too late: it was sent before (another day than that letter's)
  sqlite.prepare('UPDATE instagib_letters SET sent_at = sent_at - ? WHERE id = ?').run(2 * DAY, id);
  assert.equal(has('old_max'), false);
});

test('one player means one player, and guests have no mail', () => {
  const { id, players } = send({ to: 'one', playerId: 'old_fresh' });
  assert.equal(players, 1);
  for (const who of [...OLD, 'newbie']) { inbox(who); assert.equal(copies(who).includes(id), who === 'old_fresh', who); }
  const guest = createGuest('Moth', Date.now() - DAY);
  send({ to: 'all' });
  assert.deepEqual(inbox(guest), []);
  assert.deepEqual(rewards.inboxOf(''), { messages: [], unread: 0, unclaimed: 0, waiting: 0, newest: 0 });
  for (const to of [{ to: 'one', playerId: 'nobody' }, { to: 'one' }]) assert.deepEqual(letters.sendLetter('old_staff', { ...to, title: 'Hi' }), { ok: false, error: 'no_player' });
});

test('after its last day a letter reaches nobody new, and what is in it is gone', () => {
  const now = Date.now();
  const { id } = send({ to: 'all' }, { reward: { credits: 40 }, expiresAt: now + DAY }, now);
  letters.takeLetters('old_one', now + 1);
  const mine = inbox('old_one').find((m) => m.reward.credits === 40)!;
  assert.equal(mine.expiresAt, now + DAY);
  letters.takeLetters('old_max', now + DAY + 1);
  assert.equal(copies('old_max').includes(id), false);
  assert.deepEqual(rewards.claimMessage('old_one', mine.id, now + DAY + 1), { ok: false, error: 'expired' });
  assert.ok(rewards.claimMessage('old_one', mine.id, now + DAY - 1).ok);
});

test('Stop: no further copies, and who has theirs keeps it', () => {
  const { id } = send({ to: 'all' }, { reward: { credits: 7 } });
  const mine = inbox('old_one').find((m) => m.reward.credits === 7)!;
  assert.equal(letters.stopLetter('old_staff', id).ok, true);
  assert.deepEqual(letters.stopLetter('old_staff', id), { ok: false, error: 'not_found' });
  assert.equal(inbox('old_fresh').some((m) => m.reward.credits === 7), false);
  assert.ok(rewards.claimMessage('old_one', mine.id).ok);
  assert.ok(about(id).stoppedAt > 0 && about(id).delivered === 1);
});

// ── What can be in it ────────────────────────────────────────────────────────
test('a letter is words of ours, a picture and a button from the lists, and nothing else', () => {
  const no = (letter: object) => { const r = letters.sendLetter('old_staff', { to: 'one', playerId: 'old_one', title: 'Hi', ...letter }); return r.ok ? '' : r.error; };
  assert.deepEqual([
    no({ title: ' ' }), no({ title: 'x'.repeat(LETTER_LIMITS.title + 1) }), no({ body: 'x'.repeat(LETTER_LIMITS.text + 1) }), no({ pic: 'https://example.com/a.png' }), no({ pic: 'constructor' }), no({ go: '/admin' }),
    no({ expiresAt: Date.now() - 1 }), no({ expiresAt: 'soon' }), no({ reward: { credits: -5 } }) !== '', no({ reward: { items: [{ def: 'hat.nope' }] } }) !== '',
  ], ['no_title', 'too_long', 'too_long', 'bad_picture', 'bad_picture', 'bad_button', 'bad_expiry', 'bad_expiry', true, true]);
  for (const days of [0, 366, 1.5, 'x']) assert.deepEqual(letters.sendLetter('old_staff', { to: 'active', days, title: 'Hi' }), { ok: false, error: 'bad_days' });
  // Kept as it was written: the page shows it as text (see also Letter.tsx, no HTML in there).
  send({ to: 'one', playerId: 'old_one' }, { title: '<b>Hi</b>', body: '<img src=x onerror=alert(1)>' });
  assert.deepEqual([inbox('old_one')[0].title, inbox('old_one')[0].body], ['<b>Hi</b>', '<img src=x onerror=alert(1)>']);
  assert.doesNotMatch(readFileSync('src/screens/live/Letter.tsx', 'utf8'), /dangerously|href/);
});

test('the same letter to many people twice within a minute is one letter', () => {
  const now = Date.now() - 300_000;
  const letter = { to: 'all', title: 'Twice', body: 'pressed twice' };
  assert.equal(letters.sendLetter('old_staff', letter, now).ok, true);
  assert.deepEqual(letters.sendLetter('old_staff', letter, now + 900), { ok: false, error: 'just_sent' });
  assert.equal(letters.sendLetter('old_staff', letter, now + 61_000).ok, true);
});

// ── While they are here ──────────────────────────────────────────────────────
const menu = async (who: string): Promise<RawClient> => {
  const c = await rawClient(server, cookies[who]);
  c.send({ type: 'list' });
  await c.wait(who ? 'friends' : 'presence');
  return c;
};
const admin = (path: string, body?: object) => ask('old_staff', `/admin${path}`, body);

test('open menus hear of a letter at once; matches, guests and others hear nothing', { timeout: 30_000 }, async () => {
  const mid = await menu('old_mid'), second = await menu('old_mid'), max = await menu('old_max'), guest = await menu('');
  const inMatch = await menu('old_vet');
  inMatch.send({ type: 'join', roomId: await createRoom(server) });
  await inMatch.wait('joined');
  const n = (c: RawClient) => c.messages.filter((m) => m.type === 'mail').length;
  const r = await admin('/letters', { to: 'one', player: 'OldMid', title: 'For you', body: 'Hi' });
  assert.deepEqual([r.status, r.body.ok, r.body.players], [200, true, 1]);
  await until('both tabs', () => n(mid) === 1 && n(second) === 1);
  const summary = (await ask('old_mid', '/inbox?summary=1')).body;
  assert.deepEqual(mid.last('mail'), { type: 'mail', waiting: summary.waiting, newest: summary.newest });
  await admin('/letters', { to: 'all', title: 'For everybody', body: 'Hi' });
  await until('everybody', () => n(mid) === 2 && n(max) === 1);
  await pause(200);
  assert.deepEqual([n(guest), n(inMatch)], [0, 0]);
  assert.ok((await ask('old_vet', '/inbox?summary=1')).body.newest > 0, 'it is there after the match');
  for (const c of [mid, second, max, guest, inMatch]) c.ws.close();
});

test('the line for right now reaches every page, and those who come later, for ten minutes at most', { timeout: 30_000 }, async () => {
  const guest = await menu(''), playing = await rawClient(server, cookies.old_max);
  assert.equal((await admin('/now', { text: 'Update in 5 minutes', minutes: 5 })).body.ok, true);
  for (const c of [guest, playing, await rawClient(server)]) {
    const m = await c.wait('now');
    assert.ok(m.text === 'Update in 5 minutes' && m.left > 290_000 && m.left <= 300_000);
  }
  for (const [body, error] of [[{ text: 'Hi', minutes: 11 }, 'bad_minutes'], [{ text: 'Hi', minutes: 0 }, 'bad_minutes'], [{ text: 'x'.repeat(81) }, 'too_long']] as const) assert.deepEqual((await admin('/now', body)).body, { ok: false, error });
  await admin('/now', { text: '' });
  await until('it is taken back', () => guest.last('now').text === '');
  const after = await rawClient(server);
  await pause(150);
  assert.equal(after.last('now'), undefined);
});

// ── /admin ───────────────────────────────────────────────────────────────────
test('only staff write letters, to themselves first, and all of it is in the log', async () => {
  for (const [path, body] of [['/letters', undefined], ['/letters', { to: 'all', title: 'Hi' }], ['/letters/count', { to: 'all' }], ['/letters/1/stop', {}], ['/now', { text: 'Hi' }]] as const) {
    for (const who of ['old_one', 'nobody']) assert.ok([401, 403, 404].includes((await ask(who, `/admin${path}`, body)).status), `${who} ${path}`);
  }
  const before = letters.sentLetters().length;
  assert.equal((await admin('/letters/count', { to: 'all' })).body.players, letters.countPlayers({ to: 'all', playerId: '', days: 0 }));
  assert.equal(letters.sentLetters().length, before, 'counting sends nothing');
  const own = (await admin('/letters', { to: 'me', title: 'A try', body: 'Only for me', pic: 'hill', go: 'play' })).body;
  assert.equal(own.players, 1);
  assert.deepEqual([(await ask('old_staff', '/inbox')).body.messages[0]].map((m: InboxMessageWire) => [m.title, m.pic, m.go]), [['A try', 'hill', 'play']]);
  assert.equal((await admin(`/letters/${own.id}/stop`, {})).body.ok, true);
  assert.equal((await admin('/letters/9999/stop', {})).status, 404);
  const { letters: list } = (await admin('/letters')).body;
  assert.deepEqual([list[0].title, list[0].player, list[0].by, list[0].delivered], ['A try', 'OldStaff', 'OldStaff', 1]);
  const events = () => new Set(db.getAuditLog(200).map((e) => e.event));
  await until('the log', () => ['letter.release', 'admin.letter', 'admin.letter_stop', 'admin.now'].every((e) => events().has(e)));
});

// ── Gone ─────────────────────────────────────────────────────────────────────
test('an account that is deleted takes its copies and the letters to it alone along', async () => {
  const { id } = send({ to: 'one', playerId: 'late' }, { title: 'Dear LateOne' });
  assert.ok(titles('late').includes('Dear LateOne') && copies('late').length > 1);
  const before = sqlite.prepare('SELECT COUNT(*) FROM instagib_letters').pluck().get() as number;
  assert.equal(await deleteAccount('late'), 'ok');
  assert.deepEqual(sqlite.prepare(`SELECT COUNT(*) FROM instagib_inbox WHERE player_id = 'late'`).pluck().get(), 0);
  assert.equal(about(id), undefined);
  assert.equal(sqlite.prepare('SELECT COUNT(*) FROM instagib_letters').pluck().get(), before - 1, 'the others stay');
});
