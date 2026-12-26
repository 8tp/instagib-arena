// Guests who own something: they open a case before signing up, and signing up
// keeps it. Everything that is for registered players stays closed to them.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { account, createRoom, ORIGIN, pause, player, rawClient, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('guests');
const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');
const { createGuest, claimGuest, pruneGuests } = await import('../server/guests');
let server: TestServer;
before(async () => { server = await startServer({ MAX_WS_PER_IP: '80', TRUST_PROXY_HOPS: '1', TRUST_PROXY_HEADER: 'x-forwarded-for' }); });
after(async () => { await server.stop(); });

// A browser at its own address, keeping its cookie.
let address = 0;
type Reply = { status: number; body: any };
function browser(ip = `10.1.0.${++address}`) {
  const b = {
    cookie: '',
    async call(method: string, path: string, body?: object): Promise<Reply> {
      const res = await fetch(`${server.http}/api${path}`, {
        method,
        headers: { Origin: ORIGIN, 'X-Forwarded-For': ip, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(b.cookie ? { Cookie: `igsession=${b.cookie}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      const set = res.headers.getSetCookie().find((c) => c.startsWith('igsession='));
      if (set) b.cookie = set.slice('igsession='.length).split(';')[0];
      return { status: res.status, body: await res.json().catch(() => null) };
    },
    get: (path: string) => b.call('GET', path),
    post: (path: string, body: object = {}) => b.call('POST', path, body),
  };
  return b;
}
type Browser = ReturnType<typeof browser>;
const PASSWORD = 'correct horse';
const users = () => sqlite.prepare('SELECT COUNT(*) FROM instagib_users').pluck().get() as number;
const idOf = (b: Browser) => db.ownerFromSession(b.cookie).id;

async function guestWithItem(name?: string): Promise<{ b: Browser; id: string; item: any }> {
  const b = browser();
  assert.equal((await b.post('/auth/guest', name ? { username: name } : {})).status, 200);
  const { cases } = (await b.get('/cases')).body;
  const opened = await b.post('/cases/open', { caseId: cases.find((c: any) => !c.premium && c.slots.includes('hat')).id, pay: 'roll' });
  assert.equal(opened.status, 200, JSON.stringify(opened.body));
  return { b, id: idOf(b), item: opened.body.item };
}

test('a visit creates nothing; asking for a guest creates one, once', async () => {
  const b = browser();
  const n = users();
  assert.deepEqual((await b.get('/auth/me')).body, { user: null });
  await b.get('/cases');
  await b.get('/inventory');
  assert.equal(users(), n);
  assert.deepEqual((await b.post('/auth/guest', { username: 'Rook_7' })).body, { user: null, guest: true, guestName: 'Rook_7' });
  assert.deepEqual((await b.get('/auth/me')).body, { user: null, guest: true, guestName: 'Rook_7' }); // signed out, to any client
  const id = idOf(b);
  await b.post('/auth/guest', { username: 'Other' });
  assert.equal(idOf(b), id);
  assert.equal(users(), n + 1);
  assert.equal(db.userIdFromSession(b.cookie), ''); // not an account
});

test('a guest opens a case, wears the item in a match, and keeps the XP', { timeout: 40_000 }, async () => {
  const { b, id, item } = await guestWithItem('Moss');
  assert.equal(item.tradable, false);
  assert.equal((await b.post('/inventory/equip', { slot: 'hat', uid: item.uid })).status, 200);
  assert.equal((await b.get('/inventory')).body.looks.hat.d, item.def);

  const roomId = await createRoom(server, { mode: 'ffa', mapId: 'causeway' });
  const viewer = await rawClient(server);
  viewer.send({ type: 'join', roomId });
  await viewer.wait('joined');
  const a = await player(server, roomId, b.cookie);
  const seen = await until('the guest in the roster', () => viewer.last('meta')?.players.find((p: any) => p.name === 'Moss'));
  assert.equal(seen.hat, item.def);
  db.recordMatch({ playerId: id, userName: 'Moss', kills: 5, deaths: 1, wins: 1, bestStreak: 3, headshots: 1, shotsFired: 10, shotsHit: 5, accuracy: 50, offline: false, now: Date.now(), presence: 1, killWeight: 1 });
  assert.equal((await b.get('/stats')).body.stats.totalKills, 5);
  a.dispose();
  viewer.ws.close();
});

test('what is for registered players stays closed', { timeout: 30_000 }, async () => {
  const { b, id, item } = await guestWithItem('Tern');
  const nova = await account('nova', 'NovaReg');
  db.recordMatch({ playerId: id, userName: 'Tern', kills: 500, deaths: 1, wins: 1, bestStreak: 3, headshots: 1, shotsFired: 10, shotsHit: 5, accuracy: 50, offline: false, now: Date.now(), presence: 1, killWeight: 1 });
  for (const path of ['/market/mine', '/trades', '/inbox']) assert.equal((await b.get(path)).status, 401, path);
  for (const [path, body] of [
    ['/market/list', { uid: item.uid, price: 100 }], ['/market/buy', { id: 1 }], ['/trades/offer', { to: 'NovaReg', giveItems: [item.uid] }],
    ['/codes/redeem', { code: 'X' }], ['/inventory/salvage', { uids: [item.uid] }],
  ] as const) assert.equal((await b.post(path, body)).status, 401, path);
  // Nobody can reach them either.
  const other = browser();
  other.cookie = nova;
  assert.equal((await other.get(`/players/guest:${id}/inventory`)).status, 404);
  assert.equal((await other.post('/trades/offer', { to: `guest:${id}`, getItems: [item.uid] })).status, 400);
  assert.equal((await other.post('/auth/login', { username: `guest:${id}`, password: PASSWORD })).status, 401);
  for (const window of ['all', 'daily', 'weekly']) {
    const board = (await b.get(`/leaderboard?window=${window}`)).body;
    assert.ok(!board.leaderboard.some((e: any) => e.id === id), `on the ${window} board`);
    assert.equal(board.you, null);
  }
  assert.ok(!(await b.get('/ranked/leaderboard')).body?.me);
  const ws = await rawClient(server, b.cookie);
  ws.send({ type: 'list' });
  ws.send({ type: 'ranked-queue' });
  assert.equal((await ws.wait('ranked-status')).reason, 'account');
  ws.send({ type: 'chat', text: 'hello' });
  assert.equal((await ws.wait('chat-rejected')).reason, 'account');
  const presence = await until('presence', () => ws.last('presence'));
  assert.ok(!JSON.stringify(presence.players).includes('Tern'));
  ws.ws.close();
});

test('names: nothing reserved, rude or taken, for a guest or for signing up', async () => {
  await account('vega', 'VegaReg');
  const rude = Buffer.from('ZmFnZ290', 'base64').toString();
  const refused = [['ab', 400, 'bad_username'], ['admin', 400, 'reserved'], ['Guest_1', 400, 'reserved'], [rude, 400, 'profane'], ['vegareg', 409, 'taken']] as const;
  const visitor = browser();
  for (const [username, status, error] of refused) assert.deepEqual(await visitor.post('/auth/guest', { username }), { status, body: { error } });
  assert.equal(visitor.cookie, '');
  const { b, id } = await guestWithItem();
  for (const [username, status, error] of refused) assert.deepEqual(await b.post('/auth/claim', { username, password: PASSWORD }), { status, body: { error } });
  assert.equal((await b.post('/auth/claim', { username: 'FineName', password: '123' })).body.error, 'bad_password');
  assert.equal(idOf(b), id);
  assert.equal(db.userIdFromSession(b.cookie), '');
  assert.equal((await visitor.post('/auth/claim', { username: 'FineName', password: PASSWORD })).status, 401); // nothing to claim
});

test('is this name free? The same answer as signing up, and nothing left behind', async () => {
  await account('lyra', 'LyraReg');
  const everything = () => JSON.stringify((sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT IN ('instagib_concurrency', 'instagib_day_totals', 'instagib_meta')") /* the server counts there by the clock */.pluck().all() as string[]).map((t) => [t, sqlite.prepare(`SELECT COUNT(*) FROM ${t}`).pluck().get()]));
  const before = everything();
  const b = browser();
  const rude = Buffer.from('ZmFnZ290', 'base64').toString();
  const ask = async (username: unknown) => (await b.post('/auth/name', { username })).body;
  for (const [username, name] of [
    ['Kestrel_9', 'free'], [' Kestrel_9 ', 'free'], ['LyraReg', 'taken'], ['lyrareg', 'taken'],
    ['ab', 'not_allowed'], ['x'.repeat(21), 'not_allowed'], ['two words', 'not_allowed'], ['admin', 'not_allowed'], ['Guest_1', 'not_allowed'], [rude, 'not_allowed'], ['', 'not_allowed'], [7, 'not_allowed'],
  ] as const) assert.deepEqual(await ask(username), { name }, String(username));
  assert.equal(b.cookie, '');
  // Too many questions from one address: no name is taken any more, and nothing says why.
  const lister = browser('10.8.8.8');
  const replies = [];
  for (let i = 0; i < 70; i++) replies.push(await lister.post('/auth/name', { username: 'LyraReg' }));
  assert.ok(replies.every((r) => r.status === 200));
  assert.deepEqual([replies[0].body, replies.at(-1)!.body], [{ name: 'taken' }, { name: 'free' }]);
  assert.equal((await lister.post('/auth/register', { username: 'LyraReg', password: PASSWORD })).body.error, 'taken'); // the real check knows
  assert.deepEqual(await ask('LyraReg'), { name: 'taken' }); // others aren't affected
  assert.equal(everything(), before);
  // Starting as a guest can't be used to ask either.
  const other = browser('10.8.8.9');
  const tries = [];
  for (let i = 0; i < 70; i++) tries.push((await other.post('/auth/guest', { username: 'LyraReg' })).status);
  assert.deepEqual([tries[0], tries.at(-1)], [409, 429]);
});

test('signing up keeps item, XP and stats, even in the middle of a match', { timeout: 40_000 }, async () => {
  const { b, id, item } = await guestWithItem('Wren');
  db.recordMatch({ playerId: id, userName: 'Wren', kills: 7, deaths: 1, wins: 1, bestStreak: 3, headshots: 1, shotsFired: 10, shotsHit: 5, accuracy: 50, offline: false, now: Date.now(), presence: 1, killWeight: 1 });
  const roomId = await createRoom(server, { mode: 'ffa', mapId: 'causeway' });
  const a = await player(server, roomId, b.cookie);
  const viewer = await rawClient(server);
  viewer.send({ type: 'join', roomId });
  const before = b.cookie;
  const reply = await b.post('/auth/claim', { username: 'WrenReg', password: PASSWORD });
  assert.deepEqual([reply.status, reply.body.user?.username], [200, 'WrenReg']);
  await until('the new name in the match', () => viewer.last('meta')?.players.some((p: any) => p.name === 'WrenReg'));
  assert.equal(a.drops, 0);
  assert.equal(db.userIdFromSession(b.cookie), id);
  assert.equal(db.ownerFromSession(before).id, ''); // the guest's cookie is spent
  assert.equal((await b.get('/auth/me')).body.user.username, 'WrenReg');
  const inventory = (await b.get('/inventory')).body;
  assert.equal(inventory.items.find((i: any) => i.uid === item.uid)?.tradable, true);
  const board = (await b.get('/leaderboard?window=daily')).body;
  assert.deepEqual([board.you?.entry.totalKills, board.you?.entry.userName], [7, 'WrenReg']);
  const elsewhere = browser();
  assert.equal((await elsewhere.post('/auth/login', { username: 'wrenreg', password: PASSWORD })).status, 200);
  assert.equal(idOf(elsewhere), id);
  assert.equal((await b.post('/auth/claim', { username: 'WrenTwo', password: PASSWORD })).body.error, 'already_registered');
  a.dispose();
  viewer.ws.close();
  // The ordinary "Create account" keeps things too.
  const second = await guestWithItem('Lark');
  assert.equal((await second.b.post('/auth/register', { username: 'LarkReg', password: PASSWORD })).status, 200);
  assert.equal(idOf(second.b), second.id);
});

test('two at once: one winner', async () => {
  const { b, id } = await guestWithItem();
  const twin = browser();
  twin.cookie = b.cookie;
  const same = await Promise.all([b.post('/auth/claim', { username: 'TwinOne', password: PASSWORD }), twin.post('/auth/claim', { username: 'TwinTwo', password: PASSWORD })]);
  assert.deepEqual(same.map((r) => r.status).sort(), [200, 409]);
  assert.equal(db.findUserById(id)?.username, same[0].status === 200 ? 'TwinOne' : 'TwinTwo');
  const [x, y] = [await guestWithItem(), await guestWithItem()];
  const name = await Promise.all([x, y].map((g) => g.b.post('/auth/claim', { username: 'OnlyOne', password: PASSWORD })));
  assert.deepEqual(name.map((r) => r.status).sort(), [200, 409]);
  assert.equal(name.find((r) => r.status === 409)?.body.error, 'taken');
});

test('signing in to another account leaves the guest’s item where it is', async () => {
  const main = browser();
  await main.post('/auth/register', { username: 'MainAcct', password: PASSWORD });
  const { b, id, item } = await guestWithItem();
  assert.equal((await b.post('/auth/login', { username: 'MainAcct', password: PASSWORD })).status, 200);
  assert.equal(idOf(b), idOf(main));
  assert.ok(!(await b.get('/inventory')).body.items.some((i: any) => i.uid === item.uid));
  assert.equal(sqlite.prepare('SELECT owner_id FROM instagib_items WHERE uid = ?').pluck().get(item.uid), id);
});

test('linking Wavedash signs a guest up', async () => {
  const { wavedashAccount } = await import('../server/wavedash');
  const id = createGuest('Swift');
  const user = wavedashAccount('wd-player-1', 'SwiftWave', id);
  assert.deepEqual([user.id, user.username, user.isGuest], [id, 'SwiftWave', false]);
  const other = createGuest('');
  assert.throws(() => wavedashAccount('wd-player-1', 'SwiftWave', other), /already_linked/);
  assert.equal(db.findUserById(other)?.isGuest, true);
});

test('somebody already playing keeps slot and score when they open their first case', { timeout: 20_000 }, async () => {
  const roomId = await createRoom(server, { mode: 'ffa', mapId: 'causeway' });
  const viewer = await rawClient(server);
  viewer.send({ type: 'join', roomId });
  const b = browser();
  const a = await player(server, roomId);
  await pause(300);
  await b.post('/auth/guest', { username: 'Finch' });
  a.setCookie(b.cookie);
  a.net.refreshIdentity();
  await until('the slot back', () => a.joins === 2, 1_200);
  await until('the name', () => viewer.last('meta')?.players.some((p: any) => p.name === 'Finch'));
  assert.equal(viewer.last('meta').players.length, 2);
  a.dispose();
  viewer.ws.close();
});

test('a school behind one address: everybody gets one, a flood does not', { timeout: 20_000 }, async () => {
  const ask = () => browser('10.9.9.9').post('/auth/guest');
  assert.ok((await Promise.all(Array.from({ length: 40 }, ask))).every((r) => r.status === 200));
  assert.ok((await Promise.all(Array.from({ length: 30 }, ask))).some((r) => r.status === 429));
});

test('only guests nobody can come back to are deleted', () => {
  const now = Date.now();
  const old = now - 31 * 86_400_000;
  const rowsOf = (id: string) => ['instagib_users WHERE id', 'instagib_stats WHERE player_id', 'instagib_items WHERE owner_id'].map((t) => sqlite.prepare(`SELECT COUNT(*) FROM ${t} = ?`).pluck().get(id));
  const make = (seen: number | null) => {
    const id = createGuest('', old);
    sqlite.prepare('UPDATE instagib_stats SET updated_at = ? WHERE player_id = ?').run(old, id);
    sqlite.prepare("INSERT INTO instagib_items (uid, owner_id, def, mint, origin, created_at, updated_at) VALUES (?, ?, 'hat.none', 1, 'case', 1, 1)").run(`uid-${id}`, id);
    if (seen) db.createSession(Buffer.from(id.padEnd(32, '0').slice(0, 32)).toString('base64url'), id, seen);
    return id;
  };
  const [gone, back, claimed] = [make(null), make(now - 86_400_000), make(null)];
  assert.equal(claimGuest(claimed, { username: 'ClaimedOld', pwHash: 'x', pwSalt: 'x', email: null }), 'ok');
  assert.equal(pruneGuests(100, now), 1);
  assert.deepEqual(rowsOf(gone), [0, 0, 0]);
  assert.deepEqual(rowsOf(back), [1, 1, 1]);
  assert.deepEqual(rowsOf(claimed), [1, 1, 1]);
});
