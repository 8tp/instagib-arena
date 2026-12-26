// The friends list: the rules, and what each side gets to know.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { FRIEND_ACTIONS, FRIEND_LIMITS, type FriendAction, type FriendsList } from '../src/game/friends';
import { account, ORIGIN, startServer, testEnv, type TestServer } from './helpers/server';

testEnv('friends');
const { sqlite } = await import('../server/sqlite');
const { createGuest } = await import('../server/guests');
const { createSession } = await import('../server/db');
const { equipSlot, looksFor } = await import('../server/economy');
const F = await import('../server/friends');
let server: TestServer;
const cookies: Record<string, string> = {};
before(async () => {
  server = await startServer();
  for (const n of ['ann', 'bob', 'cat', 'dan']) cookies[n] = await account(n, n[0].toUpperCase() + n.slice(1) + 'Reg');
});
after(async () => { await server.stop(); });
beforeEach(() => { sqlite.exec('DELETE FROM instagib_friends; DELETE FROM instagib_friend_settings'); });

const nameOf = (id: string) => sqlite.prepare('SELECT username FROM instagib_users WHERE id = ?').pluck().get(id) as string;
const act = (who: string, action: FriendAction, whom: string) => F.friendAction(who, action, nameOf(whom));
const short = (id: string) => {
  const l = F.friendsList(id);
  const names = (rows: { name: string }[]) => rows.map((r) => r.name).join(' ');
  return { friends: names(l.friends), in: names(l.incoming), out: names(l.outgoing), blocked: names(l.blocked) };
};
const NOBODY = { friends: '', in: '', out: '', blocked: '' };
const result = (r: ReturnType<typeof act>) => (r.ok ? r.result ?? 'ok' : r.error);
const http = async (cookie: string, path = '', body?: unknown) => {
  const res = await fetch(`${server.http}/api/friends${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...(cookie && { Cookie: `igsession=${cookie}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};
const crowd = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => {
  const id = `${prefix}${i}`;
  sqlite.prepare("INSERT OR IGNORE INTO instagib_users (id, username, username_lower, pw_hash, pw_salt, created_at) VALUES (?, ?, ?, '', '', 0)").run(id, id, id);
  return id;
});
const row = sqlite.prepare("INSERT INTO instagib_friends VALUES (?, ?, ?, 0)");

test('ask, accept, decline, take back, remove', () => {
  assert.equal(result(F.friendAction('ann', 'add', '  bobREG ')), 'sent'); // any case, stray spaces
  assert.deepEqual([short('ann'), short('bob')], [{ ...NOBODY, out: 'BobReg' }, { ...NOBODY, in: 'AnnReg' }]);
  assert.equal(result(act('ann', 'add', 'bob')), 'sent');
  assert.equal(result(act('ann', 'accept', 'bob')), 'no_request'); // not hers to accept
  assert.equal(result(act('bob', 'accept', 'ann')), 'friends');
  assert.deepEqual([short('ann'), short('bob')], [{ ...NOBODY, friends: 'BobReg' }, { ...NOBODY, friends: 'AnnReg' }]);
  assert.equal(result(act('ann', 'add', 'bob')), 'friends');
  assert.equal(result(act('ann', 'remove', 'bob')), 'ok');
  assert.deepEqual([short('ann'), short('bob')], [NOBODY, NOBODY]);

  act('ann', 'add', 'bob');
  assert.equal(result(act('ann', 'cancel', 'bob')), 'ok');
  assert.equal(result(act('bob', 'accept', 'ann')), 'no_request');
  assert.deepEqual([short('ann'), short('bob')], [NOBODY, NOBODY]);

  act('ann', 'add', 'bob');
  assert.equal(result(act('bob', 'decline', 'ann')), 'ok');
  assert.deepEqual([short('ann'), short('bob')], [{ ...NOBODY, out: 'BobReg' }, NOBODY]); // she isn't told
  assert.equal(result(act('ann', 'add', 'bob')), 'sent');
  assert.deepEqual(short('bob'), NOBODY); // and can't ask again and again
  assert.equal(result(act('bob', 'add', 'ann')), 'friends'); // he changed his mind
});

test('wrong names', () => {
  for (const name of ['Nobody_1', `guest:${createGuest('Wisp')}`, 'Wisp']) assert.equal(result(F.friendAction('ann', 'add', name)), 'not_found', name);
  assert.equal(result(act('ann', 'add', 'ann')), 'self');
  for (const name of [undefined, null, 7, '', '  ', {}, ['BobReg'], 'x'.repeat(41)]) assert.equal(result(F.friendAction('ann', 'add', name)), 'bad_request');
  // Nothing to do is not an error, and does nothing.
  for (const action of ['decline', 'cancel', 'remove', 'unblock'] as const) assert.equal(result(act('ann', action, 'bob')), 'ok');
  assert.equal(sqlite.prepare('SELECT COUNT(*) FROM instagib_friends').pluck().get(), 0);
});

test('blocking ends everything between two people', () => {
  act('ann', 'add', 'bob'); act('bob', 'accept', 'ann');
  assert.equal(result(act('ann', 'block', 'bob')), 'ok');
  assert.deepEqual([short('ann'), short('bob')], [{ ...NOBODY, blocked: 'BobReg' }, NOBODY]);
  assert.equal(result(act('ann', 'add', 'bob')), 'you_blocked');
  act('cat', 'add', 'ann'); act('ann', 'block', 'cat'); // with a request waiting
  act('ann', 'add', 'dan'); act('ann', 'block', 'dan'); // with a request sent
  assert.deepEqual([short('cat'), short('dan')], [{ ...NOBODY, out: 'AnnReg' }, NOBODY]);
  assert.equal(result(act('dan', 'accept', 'ann')), 'no_request');
  assert.equal(short('ann').in, '');

  assert.equal(result(act('bob', 'add', 'ann')), 'sent');
  assert.deepEqual([short('ann').in, short('bob')], ['', { ...NOBODY, out: 'AnnReg' }]);
  // Both ways at once, and out of it again.
  act('bob', 'block', 'ann');
  assert.deepEqual(short('bob'), { ...NOBODY, blocked: 'AnnReg' });
  act('ann', 'unblock', 'bob');
  assert.equal(result(act('ann', 'add', 'bob')), 'sent');
  assert.equal(short('bob').in, '');
  act('bob', 'unblock', 'ann');
  assert.equal(short('bob').in, ''); // what came during the block stays away
  assert.equal(result(act('bob', 'add', 'ann')), 'friends');
});

test('somebody blocked can not find out', () => {
  // Bob is blocked by Ann. Cat isn't, and is ignored. Whatever they do, whatever Ann's
  // settings: the same answers, to the letter.
  const looksLike = (who: string) => FRIEND_ACTIONS.flatMap((action) => {
    const r = act(who, action, 'ann');
    act(who, 'unblock', 'ann');
    return [action, JSON.stringify(r)];
  });
  const compare = (what: string) => {
    sqlite.exec('DELETE FROM instagib_friends');
    act('ann', 'block', 'bob');
    for (const f of inbox) row.run(f, 'ann', 'asked');
    const bob = looksLike('bob'), cat = looksLike('cat');
    assert.deepEqual(bob, cat, what);
    act('bob', 'add', 'ann'); act('cat', 'add', 'ann'); act('ann', 'decline', 'cat');
    assert.deepEqual({ ...F.friendsList('bob') }, { ...F.friendsList('cat') }, what);
    return bob[1];
  };
  let inbox: string[] = [];
  assert.match(compare('usual'), /"sent"/);
  F.setFriendSettings('ann', { refuseRequests: true });
  assert.match(compare('takes no requests'), /"refuses"/);
  F.setFriendSettings('ann', { refuseRequests: false });
  inbox = crowd('full', FRIEND_LIMITS.received);
  assert.match(compare('full'), /"their_inbox_full"/);
});

test('both add each other at the same moment', async () => {
  const both = await Promise.all([http(cookies.ann, '/add', { name: 'BobReg' }), http(cookies.bob, '/add', { name: 'AnnReg' })]);
  assert.deepEqual(both.map((r) => r.body.result).sort(), ['friends', 'sent']);
  assert.deepEqual([short('ann'), short('bob')], [{ ...NOBODY, friends: 'BobReg' }, { ...NOBODY, friends: 'AnnReg' }]);
  assert.equal(sqlite.prepare('SELECT COUNT(*) FROM instagib_friends').pluck().get(), 2);
});

test('guests and people who are signed out are refused, Wavedash accounts are not', async () => {
  const guest = createGuest('Wisp');
  createSession('guest-token', guest, Date.now());
  for (const cookie of ['', 'guest-token', 'nonsense']) {
    assert.deepEqual(await http(cookie), { status: 401, body: { ok: false, error: 'guest' } });
    for (const action of [...FRIEND_ACTIONS, 'settings']) assert.deepEqual(await http(cookie, `/${action}`, { name: 'BobReg' }), { status: 401, body: { ok: false, error: 'guest' } }, action);
  }
  assert.equal(sqlite.prepare('SELECT COUNT(*) FROM instagib_friends').pluck().get(), 0);
  sqlite.prepare('INSERT INTO instagib_wavedash_accounts VALUES (?, ?, 0)').run('wd-1', 'dan');
  assert.equal((await http(cookies.dan, '/add', { name: 'AnnReg' })).body.result, 'sent');
  assert.equal((await http(cookies.ann)).body.incoming[0].name, 'DanReg');
});

test('limits', async () => {
  const many = crowd('many', FRIEND_LIMITS.blocked);
  const fill = (n: number, state: string, from?: string) => { for (const id of many.slice(0, n)) { if (from) row.run(from, id, state); else row.run(id, 'bob', state); } };
  const clear = () => sqlite.exec('DELETE FROM instagib_friends');
  fill(FRIEND_LIMITS.sent - 1, 'asked', 'ann');
  row.run('ann', many[FRIEND_LIMITS.sent], 'ignored'); // counts too, or she would learn of it
  assert.equal(result(act('ann', 'add', 'bob')), 'too_many_requests');
  act('ann', 'cancel', many[0]);
  assert.equal(result(act('ann', 'add', 'bob')), 'sent');
  clear(); fill(FRIEND_LIMITS.received, 'asked');
  assert.equal(result(act('ann', 'add', 'bob')), 'their_inbox_full');
  assert.equal(result(act('bob', 'add', many[0])), 'friends'); // saying yes always works
  clear(); fill(FRIEND_LIMITS.friends, 'friend', 'ann');
  row.run('bob', 'ann', 'asked');
  assert.deepEqual([result(act('ann', 'add', 'cat')), result(act('ann', 'accept', 'bob'))], ['friends_full', 'friends_full']);
  row.run('ann', 'cat', 'asked');
  assert.equal(result(act('cat', 'accept', 'ann')), 'their_list_full');
  assert.deepEqual(short('cat'), { ...NOBODY, in: 'AnnReg' }); // still there for later
  clear(); fill(FRIEND_LIMITS.blocked, 'blocked', 'ann');
  assert.equal(result(act('ann', 'block', 'bob')), 'blocked_full');
  clear();
  const asks = [];
  for (let i = 0; i <= FRIEND_LIMITS.asksPerMinute; i++) asks.push((await http(cookies.cat, '/add', { name: many[i] })).status);
  assert.deepEqual(asks, [...Array(FRIEND_LIMITS.asksPerMinute).fill(200), 429]);
  assert.equal((await http(cookies.cat, '/cancel', { name: many[0] })).status, 200);
});

test('settings', async () => {
  assert.deepEqual(F.friendsList('ann').settings, { refuseRequests: false, appearOffline: false });
  const r = await http(cookies.ann, '/settings', { refuseRequests: true });
  assert.deepEqual(r.body.list.settings, { refuseRequests: true, appearOffline: false });
  assert.deepEqual((await http(cookies.ann, '/settings', { appearOffline: true })).body.list.settings, { refuseRequests: true, appearOffline: true });
  assert.equal(result(act('bob', 'add', 'ann')), 'refuses');
  act('ann', 'add', 'bob');
  assert.equal(result(act('bob', 'add', 'ann')), 'friends'); // she asked herself
  for (const bad of ['yes', 1, null]) assert.equal((await http(cookies.ann, '/settings', { refuseRequests: bad })).body.error, 'bad_request');
  await http(cookies.ann, '/settings', { refuseRequests: false, appearOffline: false });
});

test('a list has names and looks, and nothing private', async () => {
  assert.ok(equipSlot('bob', 'dye', 'def:skin.jade').ok);
  sqlite.prepare("UPDATE instagib_users SET email = 'bob@example.test', is_verified = 1 WHERE id = 'bob'").run();
  act('ann', 'add', 'bob'); act('bob', 'accept', 'ann'); act('cat', 'add', 'ann'); act('ann', 'add', 'dan');
  const { body } = await http(cookies.ann) as { body: FriendsList };
  assert.deepEqual(body, {
    ok: true,
    friends: [{ name: 'BobReg', looks: looksFor('bob'), admin: false, verified: true, online: false, inMatch: false, join: null }],
    incoming: [{ name: 'CatReg', looks: {}, admin: false, verified: false }],
    outgoing: [{ name: 'DanReg', looks: {}, admin: false, verified: false }],
    blocked: [],
    settings: { refuseRequests: false, appearOffline: false },
  });
});

test('a deleted account leaves no row', () => {
  const [gone] = crowd('gone', 1);
  act('ann', 'add', gone); act(gone, 'accept', 'ann'); act(gone, 'add', 'bob'); act('cat', 'add', gone); act('dan', 'block', gone);
  F.setFriendSettings(gone, { refuseRequests: true });
  act('ann', 'add', 'bob');
  sqlite.prepare('DELETE FROM instagib_users WHERE id = ?').run(gone);
  assert.deepEqual(sqlite.prepare('SELECT player_id, target_id FROM instagib_friends').raw().all(), [['ann', 'bob']]);
  assert.equal(sqlite.prepare('SELECT COUNT(*) FROM instagib_friend_settings').pluck().get(), 0);
  for (const id of ['ann', 'bob', 'cat', 'dan']) assert.ok(!JSON.stringify(F.friendsList(id)).includes(gone));
});

test('a database from before gets the tables, and keeps the rest as it was', () => {
  const others = () => (sqlite.prepare("SELECT name, sql FROM sqlite_master WHERE name NOT LIKE '%friend%' ORDER BY name").raw().all() as [string, string][]);
  const users = () => sqlite.prepare('SELECT * FROM instagib_users ORDER BY id').all();
  const before = [others(), users()];
  sqlite.exec('DROP TRIGGER trg_friends_gone; DROP TABLE instagib_friends; DROP TABLE instagib_friend_settings');
  F.ensureFriendsSchema();
  F.ensureFriendsSchema(); // every start
  assert.deepEqual([others(), users()], before);
  assert.equal(result(act('ann', 'add', 'bob')), 'sent');
});
