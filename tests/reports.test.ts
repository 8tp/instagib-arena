// Reporting a player, and what staff do about it: who may, what is written down, who
// hears what, that it takes effect where the game is played, and that it goes again.
// Everybody in here is made up.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { account, createRoom, ORIGIN, pause, player, rawClient, startServer, testEnv, until, type RawClient, type TestServer } from './helpers/server';
import { browser, person as signedUp, type Browser } from './helpers/mail';

testEnv('reports');
process.env.ADMIN_API_TOKEN = 'metrics-token-for-the-test-0123456789';
const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');
const reports = await import('../server/reports');
const moderation = await import('../server/moderation');
const { dropOldReports, REPORT_DAYS } = await import('../server/moderation-tables');
const { ADDRESS_DAYS, clearOldAddresses } = await import('../server/addresses');
const { createGuest } = await import('../server/guests');
const { deleteAccount } = await import('../server/account-delete');
const rewards = await import('../server/rewards');
const { GONE, GONE_NAME } = await import('../server/gone');
const DAY = 86_400_000;

let server: TestServer;
const cookies: Record<string, string> = {};
let staff: Browser;
before(async () => {
  server = await startServer({ TRUST_PROXY_HOPS: '1', RANKED_NO_SHOW_MS: '60000' });
  for (const [id, name] of [['ada', 'AdaStaff'], ['bix', 'BixFair'], ['cho', 'ChoFair'], ['vex', 'VexBad'], ['zed', 'ZedBad']]) cookies[id] = await account(id, name);
  db.setAdmin('ada', true);
  staff = as('ada');
});
after(async () => { await server?.stop(); });

const as = (id: string): Browser => { const b = browser(() => server); b.cookie = cookies[id] ?? ''; return b; };
type Row = Record<string, any>;
const all = (sql: string, ...a: unknown[]) => sqlite.prepare(sql).all(...a) as Row[];
const letters = (id: string) => rewards.inboxOf(id).messages.map((m) => m.title);
const act = async (ask: object) => { const r = await staff.post('/admin/act', ask); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body as { id: number; until: number; name: string; closed: number }; };
const undo = async (id: number) => { const r = await staff.post('/admin/undo', { id }); assert.equal(r.status, 200, JSON.stringify(r.body)); };
async function match(...ids: string[]): Promise<{ room: string; clients: RawClient[] }> {
  const room = await createRoom(server, { bots: false });
  const clients: RawClient[] = [];
  for (const id of ids) {
    const c = await rawClient(server, cookies[id] ?? '');
    c.send({ type: 'join', roomId: room });
    await c.wait('joined');
    clients.push(c);
  }
  return { room, clients };
}
const clean = () => { for (const t of ['instagib_reports', 'instagib_inbox']) sqlite.exec(`DELETE FROM ${t}`); };

test('a report from a match: the server adds the facts, and only a chat report has the lines', async () => {
  const { clients: [bix, vex] } = await match('bix', 'vex');
  for (let i = 1; i <= 12; i++) { vex.send({ type: 'chat', text: `line ${i}` }); if (i === 6) await pause(10_100); } // six in ten seconds
  bix.send({ type: 'chat', text: 'not mine to keep' });
  await until('all lines', () => bix.messages.filter((m) => m.type === 'chat').length === 13);

  const me = as('bix');
  assert.deepEqual((await me.post('/report', { reason: 'chat', id: vex.id })).body, { ok: true });
  assert.deepEqual((await as('cho').post('/report', { reason: 'cheating', id: vex.id })).body, { ok: true });
  const [chat, cheating] = all('SELECT * FROM instagib_reports ORDER BY id');
  assert.deepEqual([chat.reporter_id, chat.target_id, chat.target_name, chat.reason, chat.weight], ['bix', 'vex', 'VexBad', 'chat', 1]);
  const facts = JSON.parse(chat.facts);
  assert.deepEqual(facts.chat.map((l: Row) => l.text), Array.from({ length: 10 }, (_, i) => `line ${i + 3}`));
  assert.deepEqual([facts.match.mode, facts.match.map, facts.match.ranked, facts.match.left], ['ffa', 'causeway', false, '']);
  assert.deepEqual(Object.keys(facts.career).sort(), ['accuracy', 'deaths', 'games', 'headshots', 'kills', 'level', 'since']);
  assert.equal(JSON.parse(cheating.facts).chat, undefined);
  assert.doesNotMatch(chat.facts + cheating.facts, /127\.0\.0\.1|not mine/);
  // The same again is "Thanks" again, and nothing new.
  assert.deepEqual((await me.post('/report', { reason: 'name', id: vex.id })).body, { ok: true });
  assert.equal(all('SELECT 1 FROM instagib_reports').length, 2);
  assert.ok(!vex.messages.some((m) => /report/i.test(JSON.stringify(m)))); // the reported player hears nothing
  assert.deepEqual(letters('vex'), []);
  for (const c of [bix, vex]) c.ws.close();
  clean();
});

test('somebody who left, or came back under a new connection, can still be reported', async () => {
  const { room, clients: [bix, zed] } = await match('bix', 'zed');
  const token = (await zed.wait('welcome')).resumeToken as string;
  zed.ws.close();
  const back = await rawClient(server, cookies.zed);
  back.send({ type: 'resume', roomId: room, token });
  await back.wait('joined');
  assert.equal((await as('bix').post('/report', { reason: 'leaving', id: zed.id })).status, 200); // the ID they had before
  assert.equal(all('SELECT target_id FROM instagib_reports')[0].target_id, 'zed');
  back.send({ type: 'leave' });
  await until('gone from the match', () => bix.messages.find((m) => m.type === 'peer-left' && m.clientId === back.id));
  assert.equal((await as('cho').post('/report', { reason: 'leaving', id: back.id })).status, 200);
  const facts = JSON.parse(all("SELECT facts FROM instagib_reports WHERE reporter_id = 'cho'")[0].facts);
  assert.equal(facts.match.left, 'quit');
  assert.equal((await as('cho').post('/report', { reason: 'leaving', id: 'nobody12' })).status, 404);
  for (const c of [bix, back]) c.ws.close();
  clean();
});

test('not yourself, not a bot, not without a reason, and not too often', async () => {
  const room = await createRoom(server, { bots: true });
  const bix = await rawClient(server, cookies.bix);
  bix.send({ type: 'join', roomId: room });
  const bot = await until('a bot', () => (bix.last('meta')?.players as Row[] | undefined)?.find((p) => p.bot));
  const me = as('bix');
  const say = async (body: object, who = me) => { const r = await who.post('/report', body); return [r.status, r.body.error ?? 'ok']; };
  assert.deepEqual(await say({ reason: 'cheating', id: bot.id }), [400, 'bot']);
  assert.deepEqual(await say({ reason: 'cheating', id: bix.id }), [400, 'self']);
  assert.deepEqual(await say({ reason: 'cheating', name: 'bixfair' }), [400, 'self']);
  assert.deepEqual(await say({ reason: 'because', name: 'VexBad' }), [400, 'bad_request']);
  assert.deepEqual(await say({ reason: 'cheating' }), [400, 'bad_request']);
  assert.deepEqual(await say({ reason: 'cheating', name: 'NobodyHere' }), [404, 'gone']);
  bix.ws.close();
  // From a card or the friends list there is no match, so only the career.
  for (let i = 0; i < reports.REPORTS_A_DAY; i++) {
    await account(`t${i}`, `Target_${i}`);
    assert.deepEqual(await say({ reason: 'name', name: `target_${i}` }), [200, 'ok']);
  }
  assert.deepEqual(Object.keys(JSON.parse(all('SELECT facts FROM instagib_reports')[0].facts)), ['career']);
  assert.deepEqual(await say({ reason: 'name', name: 'VexBad' }), [429, 'limit']);
  // Guests: half the weight, fewer a day, by address as long as they own nothing.
  const [guest, sameHouse] = [browser(() => server), browser(() => server)];
  sameHouse.ip = guest.ip;
  for (let i = 0; i < reports.REPORTS_A_DAY_GUEST; i++) assert.deepEqual(await say({ reason: 'name', name: `Target_${i}` }, guest), [200, 'ok']);
  assert.deepEqual(await say({ reason: 'name', name: 'VexBad' }, sameHouse), [429, 'limit']);
  assert.deepEqual(all(`SELECT DISTINCT weight FROM instagib_reports WHERE reporter_id = ''`), [{ weight: 0.5 }]);
  // From another site: no.
  const foreign = await fetch(`${server.http}/api/report`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.test', Cookie: `igsession=${cookies.cho}` }, body: '{"reason":"name","name":"VexBad"}' });
  assert.equal(foreign.status, 403);
  clean();
});

test('for everybody but an admin the staff routes are not there', async () => {
  const nothing = await as('bix').get('/admin/there-is-no-such-thing');
  assert.deepEqual([nothing.status, nothing.body], [404, { error: 'not_found' }]);
  const GET = ['/admin/reports', '/admin/people/vex', '/admin/audit', '/admin/players/search?q=x', '/admin/codes', '/admin/metrics/overview', '/admin/today', '/admin/queue', '/admin/players', '/admin/find?q=x', '/admin/log', '/admin/reports/1/said'];
  const POST = ['/admin/act', '/admin/undo', '/admin/reports/close', '/admin/reports/reopen', '/admin/verify', '/admin/letters', '/admin/now', '/admin/names/fine', '/admin/mail/seen', '/admin/exported'];
  for (const who of [as('bix'), browser(() => server)]) {
    for (const path of GET) { const r = await who.get(path); assert.deepEqual([r.status, r.body], [404, { error: 'not_found' }], path); }
    for (const path of POST) { const r = await who.post(path, { player: 'vex', kind: 'mute', reason: 'chat', length: 'day' }); assert.deepEqual([r.status, r.body], [404, { error: 'not_found' }], path); }
  }
  // The key for reading numbers opens none of them, and a page from elsewhere can't use the session.
  const post = (headers: Record<string, string>) => fetch(`${server.http}/api/admin/act`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{"player":"vex","kind":"mute","reason":"chat","length":"day"}' });
  assert.equal((await post({ Origin: ORIGIN, Authorization: `Bearer ${process.env.ADMIN_API_TOKEN}` })).status, 404);
  assert.equal((await fetch(`${server.http}/api/admin/reports`, { headers: { Authorization: `Bearer ${process.env.ADMIN_API_TOKEN}` } })).status, 404);
  assert.equal((await post({ Origin: 'https://evil.test', Cookie: `igsession=${cookies.ada}` })).status, 403);
  assert.equal(all('SELECT 1 FROM instagib_staff_actions').length, 0);
  assert.equal((await staff.get('/admin/reports')).status, 200);
});

test('the queue: one case a player, the most said first; closing thanks everybody once', async () => {
  const [bix, cho, guest] = [as('bix'), as('cho'), browser(() => server)];
  await bix.post('/report', { reason: 'name', name: 'ZedBad' });
  await bix.post('/report', { reason: 'cheating', name: 'VexBad' });
  await cho.post('/report', { reason: 'chat', name: 'VexBad' });
  await guest.post('/report', { reason: 'cheating', name: 'VexBad' });
  const queue = (await staff.get('/admin/reports')).body;
  assert.equal(queue.open, 4);
  assert.deepEqual(queue.cases.map((c: Row) => [c.player.name, c.score, c.reports.length]), [['VexBad', 2.5, 3], ['ZedBad', 1, 1]]);
  assert.deepEqual(queue.cases[0].reports.map((r: Row) => r.by.name).sort(), ['A guest', 'BixFair', 'ChoFair']);

  const ids = queue.cases[0].reports.map((r: Row) => r.id);
  const done = await act({ player: 'vex', kind: 'mute', reason: 'chat', length: 'day', reports: ids });
  assert.equal(done.closed, 3);
  assert.deepEqual([letters('bix'), letters('cho')], [['Thanks for your report'], ['Thanks for your report']]);
  assert.equal(rewards.inboxOf('bix').messages[0].body, 'We looked at your report. Thank you.'); // not what came of it, nor about whom
  assert.deepEqual(letters('vex'), ['You are muted for a day']);
  assert.doesNotMatch(JSON.stringify(rewards.inboxOf('vex')), /BixFair|ChoFair|AdaStaff|report/i);
  assert.deepEqual((await staff.get('/admin/reports')).body.cases.map((c: Row) => c.player.name), ['ZedBad']);
  const closed = (await staff.get('/admin/reports?state=closed')).body.cases;
  assert.deepEqual([closed[0].player.name, closed[0].reports.length, closed[0].reports[0].outcome, closed[0].reports[0].closedBy], ['VexBad', 3, 'acted', 'AdaStaff']);
  // A slip: open again, and the thanks nobody has read yet are gone.
  assert.equal((await staff.post('/admin/reports/reopen', { reports: ids })).body.opened, 3);
  assert.deepEqual(letters('cho'), []);
  assert.equal((await staff.post('/admin/reports/close', { reports: ids, outcome: 'nothing' })).body.closed, 3);
  assert.equal((await staff.post('/admin/reports/close', { reports: ids, outcome: 'nothing' })).body.closed, 0);
  assert.deepEqual(letters('cho'), ['Thanks for your report']);
  assert.deepEqual((await staff.get('/admin/people/bix')).body.made, { all: 2, useful: 0 });
  const log = all(`SELECT event, actor_name, target_id FROM instagib_audit WHERE event LIKE 'admin.%' AND event <> 'admin.look' ORDER BY id`);
  assert.deepEqual(log.map((r) => r.event), ['admin.mute', 'admin.report_close', 'admin.report_reopen', 'admin.report_close']);
  assert.ok(log.every((r) => r.actor_name === 'AdaStaff' && r.target_id === 'vex'));
  await undo(done.id);
  clean();
});

test('muted: no chat anywhere, until it is over or taken back', async () => {
  const { clients: [bix, vex] } = await match('bix', 'vex');
  const mute = await act({ player: 'vex', kind: 'mute', reason: 'chat', length: 'hour' });
  assert.ok(Math.abs(mute.until - Date.now() - 3_600_000) < 5_000);
  vex.send({ type: 'chat', text: 'can you hear me' });
  const no = await vex.wait('chat-rejected');
  assert.deepEqual([no.reason, no.why, no.until], ['muted', 'chat', mute.until]);
  assert.deepEqual((await as('vex').get('/auth/me')).body.standing, { muted: { until: mute.until, reason: 'chat' }, suspended: null });
  assert.equal((await as('bix').get('/auth/me')).body.standing, undefined);
  await undo(mute.id);
  assert.deepEqual(letters('vex'), ['You can chat again']); // the first letter wasn't read yet
  vex.send({ type: 'chat', text: 'and now' });
  await until('the line', () => bix.messages.find((m) => m.type === 'chat' && m.text === 'and now'));
  assert.ok(!bix.messages.some((m) => m.text === 'can you hear me'));
  assert.equal((await staff.post('/admin/undo', { id: mute.id })).status, 409);
  for (const c of [bix, vex]) c.ws.close();
  // Time runs out by itself.
  const now = Date.now();
  const by = { id: 'ada', name: 'AdaStaff' };
  assert.ok(moderation.act(by, 'zed', { kind: 'mute', reason: 'chat', length: 'day' }, now).ok);
  assert.deepEqual([!!moderation.muted('zed', now + DAY - 1), !!moderation.muted('zed', now + DAY)], [true, false]);
  // Two at once: taking the newer one back doesn't bring the older one to life.
  const week = moderation.act(by, 'zed', { kind: 'mute', reason: 'chat', length: 'week' }, now + 1);
  assert.ok(week.ok && moderation.undo(by, week.id, now + 2).ok);
  assert.equal(moderation.muted('zed', now + 3), null);
  clean();
});

test('suspended: out of the match, every way in is shut, the line stays open, practice does too', async () => {
  const { room, clients: [bix, vex] } = await match('bix', 'vex');
  const stop = await act({ player: 'vex', kind: 'suspend', reason: 'cheating', length: 'week' });
  const told = await vex.wait('join-failed');
  assert.deepEqual([told.reason, told.why, told.until], ['suspended', 'cheating', stop.until]);
  await until('out of the match', () => bix.messages.find((m) => m.type === 'peer-left' && m.clientId === vex.id));
  const asks = [{ type: 'join', roomId: room }, { type: 'resume', roomId: room, token: (await vex.wait('welcome')).resumeToken }, { type: 'quickmatch', mode: 'any' }, { type: 'create', mode: 'ffa', isPublic: true }, { type: 'ranked-queue', ready: true }, { type: 'duel-ask', name: 'BixFair' }];
  for (const ask of asks) {
    const before = vex.messages.length;
    vex.send(ask);
    await until(`an answer to ${ask.type}`, () => vex.messages.slice(before).find((m) => m.type === 'join-failed' && m.reason === 'suspended'));
  }
  assert.ok(!vex.messages.some((m) => ['matched', 'created'].includes(m.type)));
  assert.equal(vex.last('ranked-status').state, 'idle');
  assert.equal(vex.ws.readyState, vex.ws.OPEN); // nothing to come back from
  vex.send({ type: 'spectate', roomId: room });
  await vex.wait('spectating');
  vex.send({ type: 'chat', text: 'from the side' });
  assert.equal((await vex.wait('chat-rejected')).reason, 'muted');
  assert.deepEqual((await as('vex').get('/auth/me')).body.standing.suspended, { until: stop.until, reason: 'cheating' });
  await undo(stop.id);
  vex.send({ type: 'join', roomId: room });
  await until('in again', () => vex.messages.filter((m) => m.type === 'joined').length === 2);
  for (const c of [bix, vex]) c.ws.close();
  clean();
});

test('signing in says at once that somebody is muted or suspended', async () => {
  const id = await signedUp('Stopped', 'correct horse', null);
  const signIn = async () => (await browser(() => server).post('/auth/login', { username: 'Stopped', password: 'correct horse' })).body;
  assert.equal((await signIn()).standing, undefined);
  const quiet = await act({ player: id, kind: 'mute', reason: 'chat', length: 'good' });
  const out = await act({ player: id, kind: 'suspend', reason: 'cheating', length: 'day' });
  assert.deepEqual((await signIn()).standing, { muted: { until: 0, reason: 'chat' }, suspended: { until: out.until, reason: 'cheating' } });
  await undo(quiet.id);
  await undo(out.id);
});

test('suspended while the line is down: the held seat is gone, and coming back is refused', async () => {
  const { room, clients: [bix, zed] } = await match('bix', 'zed');
  const token = (await zed.wait('welcome')).resumeToken as string;
  zed.ws.close();
  await pause(100);
  const stop = await act({ player: 'zed', kind: 'suspend', reason: 'other', length: 'good' });
  assert.equal(stop.until, 0);
  await until('the seat free', () => bix.messages.find((m) => m.type === 'peer-left' && m.clientId === zed.id));
  const back = await rawClient(server, cookies.zed);
  back.send({ type: 'resume', roomId: room, token });
  assert.deepEqual([(await back.wait('join-failed')).reason, back.last('join-failed').until], ['suspended', 0]);
  await undo(stop.id);
  for (const c of [bix, back]) c.ws.close();
  clean();
});

// The real client of today, and what it makes of it.
test('the game\'s own client is told once and does not come back by itself', async () => {
  const room = await createRoom(server, { bots: false });
  const p = await player(server, room, cookies.vex);
  const stop = await act({ player: 'vex', kind: 'suspend', reason: 'cheating', length: 'day' });
  await until('told', () => p.fails.includes('suspended'));
  await pause(1_500);
  assert.deepEqual([p.fails, p.drops, p.joins], [['suspended'], 0, 1]);
  p.dispose();
  await undo(stop.id);
  clean();
});

test('a new name: everywhere at once, the old one still signs in, and back again', async () => {
  const id = await signedUp('RudeWord', 'correct horse', null);
  const me = browser(() => server);
  assert.equal((await me.post('/auth/login', { username: 'RudeWord', password: 'correct horse' })).status, 200);
  cookies[id] = me.cookie;
  const now = Date.now();
  sqlite.prepare('UPDATE instagib_stats SET total_games = 9, total_kills = 99999 WHERE player_id = ?').run(id);
  sqlite.prepare('INSERT INTO instagib_ranked (player_id, user_name, rating, games, created_at, updated_at) VALUES (?, ?, 1500, 9, ?, ?)').run(id, 'RudeWord', now, now);
  const { clients: [bix, rude] } = await match('bix', id);
  for (const [name, error] of [['no spaces', 'bad_name'], ['admin', 'bad_name'], ['VexBad', 'taken'], ['RudeWord', 'taken']]) {
    assert.equal((await staff.post('/admin/act', { player: id, kind: 'name', reason: 'name', name })).body.error, error, name);
  }
  const done = await act({ player: id, kind: 'name', reason: 'name', name: 'KindWord' });
  await until('the new name in the match', () => (bix.last('meta').players as Row[]).some((p) => p.id === rude.id && p.name === 'KindWord'));
  const board = (await me.get('/leaderboard')).body.leaderboard;
  assert.equal(board[0].userName, 'KindWord');
  assert.ok((await me.get('/ranked/leaderboard')).body.entries.some((e: Row) => e.userName === 'KindWord'));
  assert.deepEqual(rewards.inboxOf(id).messages.map((m) => m.title), ['You are KindWord now']);
  const phone = browser(() => server);
  assert.equal((await phone.post('/auth/login', { username: 'rudeword', password: 'correct horse' })).body.user?.username, 'KindWord');
  assert.equal((await phone.post('/auth/login', { username: 'KindWord', password: 'correct horse' })).status, 200);
  assert.equal((await phone.post('/auth/login', { username: 'rudeword', password: 'wrong horse' })).status, 401);
  assert.equal((await phone.post('/auth/name', { username: 'RudeWord' })).body.name, 'taken'); // held, for everybody
  await undo(done.id);
  assert.equal((await phone.post('/auth/login', { username: 'RudeWord', password: 'correct horse' })).body.user?.username, 'RudeWord');
  assert.equal((await phone.post('/auth/login', { username: 'KindWord', password: 'correct horse' })).status, 401);
  // Nobody has to think of one.
  assert.match((await act({ player: id, kind: 'name', reason: 'name' })).name, /^Player\d{5}$/);
  // A guest goes back to having none.
  const guest = createGuest('RudeGuest');
  assert.equal((await act({ player: guest, kind: 'name', reason: 'name' })).name, 'Guest');
  for (const c of [bix, rude]) c.ws.close();
  sqlite.prepare('DELETE FROM instagib_ranked').run();
  clean();
});

test('off the leaderboards: no list has them, nobody else moves for it, and back again', async () => {
  const now = Date.now();
  const week = (await import('../src/game/training/weekly')).weekOf(now);
  for (const [i, id] of ['vex', 'bix', 'cho'].entries()) {
    sqlite.prepare('UPDATE instagib_stats SET total_games = 9, total_kills = ?, total_wins = ?, best_accuracy = ? WHERE player_id = ?').run(9_000_000 - i, 9_000 - i, 99 - i, id);
    sqlite.prepare('INSERT INTO instagib_ranked (player_id, user_name, rating, games, created_at, updated_at) VALUES (?, ?, ?, 9, ?, ?)').run(id, id, 2000 - i, now, now);
    sqlite.prepare('INSERT INTO instagib_weekly_runs (player_id, week, points, score, medal, at, ticks, rules) VALUES (?, ?, ?, 1, 0, ?, 1, 1)').run(id, week, 100 - i, now);
  }
  const lists = async () => ({
    kills: (await as('bix').get('/leaderboard')).body, accuracy: (await as('bix').get('/leaderboard?sort=accuracy')).body,
    ranked: (await as('bix').get('/ranked/leaderboard')).body, weekly: (await as('bix').get('/weekly')).body,
    page: await (await fetch(`${server.http}/leaderboard`)).text(),
  });
  const had = await lists();
  assert.deepEqual([had.kills.leaderboard[0].id, had.kills.you.rank, had.ranked.me.rank, had.weekly.me.place], ['vex', 2, 2, 2]);
  const off = await act({ player: 'vex', kind: 'boards', reason: 'cheating' });
  const has = await lists();
  for (const [what, list] of Object.entries({ kills: has.kills.leaderboard, accuracy: has.accuracy.leaderboard, ranked: has.ranked.entries, weekly: has.weekly.board })) {
    assert.deepEqual((list as Row[]).map((r) => r.id).filter((id) => ['vex', 'bix', 'cho'].includes(id)), ['bix', 'cho'], what);
  }
  assert.doesNotMatch(has.page, /VexBad/);
  assert.deepEqual([has.kills.you.rank, has.ranked.me.rank, has.weekly.me.place], [1, 1, 1]);
  const own = as('vex');
  assert.deepEqual([(await own.get('/leaderboard')).body.you.rank, (await own.get('/ranked/me')).body.profile.rank], [0, 0]);
  assert.equal((await staff.post('/admin/act', { player: 'vex', kind: 'boards', reason: 'cheating' })).body.error, 'already');
  await undo(off.id);
  assert.equal((await lists()).kills.leaderboard[0].id, 'vex');
  clean();
});

test('a new rating, and the old one back with what came since', async () => {
  const of = (id: string) => all('SELECT rating, peak, games, wins, losses FROM instagib_ranked WHERE player_id = ?', id)[0];
  sqlite.prepare(`UPDATE instagib_ranked SET rating = 1700, peak = 1800, games = 30, wins = 20, losses = 10 WHERE player_id = 'vex'`).run();
  assert.equal((await staff.post('/admin/act', { player: 'zed', kind: 'rating', reason: 'matches' })).body.error, 'unranked');
  const reset = await act({ player: 'vex', kind: 'rating', reason: 'matches' });
  assert.deepEqual(of('vex'), { rating: 1000, peak: 1000, games: 0, wins: 0, losses: 0 });
  sqlite.prepare(`UPDATE instagib_ranked SET rating = 1080, peak = 1080, games = 2, wins = 1, losses = 1 WHERE player_id = 'vex'`).run();
  await undo(reset.id);
  assert.deepEqual(of('vex'), { rating: 1780, peak: 1800, games: 32, wins: 21, losses: 11 });
  clean();
});

test('a warning, a note, and staff themselves', async () => {
  const warned = await act({ player: 'vex', kind: 'warn', reason: 'leaving' });
  assert.match(rewards.inboxOf('vex').messages[0].body, /leaving or stalling matches.*support@instagib\.win/);
  await undo(warned.id);
  assert.deepEqual(letters('vex'), []); // never read, so it never was
  const again = await act({ player: 'vex', kind: 'warn', reason: 'leaving' });
  rewards.markRead('vex', 'all');
  await undo(again.id);
  assert.deepEqual(letters('vex'), ['We took our warning back', 'A warning']); // they had read it
  await act({ player: 'vex', kind: 'note', note: 'Plays from the same room as ZedBad' });
  assert.equal(letters('vex').length, 2); // nobody hears of a note
  const vex = (await staff.get('/admin/people/VEXBAD')).body;
  assert.deepEqual([vex.id, vex.actions[0].kind, vex.actions[0].note, vex.actions[0].by], ['vex', 'note', 'Plays from the same room as ZedBad', 'AdaStaff']);
  assert.equal(vex.actions.find((a: Row) => a.id === again.id).undoneBy, 'AdaStaff');
  const no = async (ask: object) => (await staff.post('/admin/act', ask)).body.error;
  assert.equal(await no({ player: 'ada', kind: 'suspend', reason: 'other', length: 'good' }), 'staff');
  assert.equal(await no({ player: 'vex', kind: 'suspend', reason: 'other', length: 'hour' }), 'bad_request');
  assert.equal(await no({ player: 'vex', kind: 'mute', reason: 'other' }), 'bad_request');
  assert.equal(await no({ player: 'vex', kind: 'mute', length: 'day' }), 'bad_request');
  assert.equal(await no({ player: 'vex', kind: 'note' }), 'bad_request');
  assert.equal(await no({ player: 'who', kind: 'warn', reason: 'chat' }), 'not_found');
  clean();
});

test('maybe the same person: shown to staff, with how many are behind the address, and it blocks nobody', async () => {
  const [home, school] = ['192.0.2.20', '192.0.2.30'];
  const log = (id: string, ip: string) => db.logEvent({ event: 'login', actorId: id, actorName: id, ip });
  for (const id of ['vex', 'zed']) log(id, home);
  for (const id of ['vex', 'bix', 'cho', 't1', 't2', 't3']) log(id, school);
  const { maybe } = (await staff.get('/admin/people/vex')).body as { maybe: Row[] };
  assert.deepEqual([maybe[0].name, maybe[0].behind, maybe[0].shared, maybe[0].suspended], ['ZedBad', 2, 1, false]);
  assert.deepEqual(maybe.slice(1).map((m) => m.behind), [6, 6, 6, 6, 6]);
  assert.ok(!JSON.stringify(maybe).includes('192.0.2'));
});

test('a warning and a thank-you land on the envelope of an open menu at once', async () => {
  clean();
  const [bix, zed] = await Promise.all(['bix', 'zed'].map(async (id) => { const c = await rawClient(server, cookies[id]); c.send({ type: 'list' }); return c; }));
  assert.deepEqual((await as('bix').post('/report', { reason: 'name', name: 'ZedBad' })).body, { ok: true });
  const { id } = await act({ player: 'zed', kind: 'warn', reason: 'chat', reports: all('SELECT id FROM instagib_reports').map((r) => r.id) });
  await until('both', () => zed.last('mail')?.waiting === 1 && bix.last('mail')?.waiting === 1);
  await undo(id);
  await until('and gone, unread as it was', () => zed.last('mail')?.waiting === 0);
  for (const c of [bix, zed]) c.ws.close();
  clean();
});

test('a report goes 180 days after it was closed, an open one stays, addresses go after 90', async () => {
  const now = Date.now();
  const put = (at: number, closed: number) => Number(sqlite.prepare(`INSERT INTO instagib_reports (at, reporter_id, reporter_net, target_id, target_net, reason, weight, closed_at) VALUES (?, 'bix', 'n1', 'vex', 'n2', 'chat', 1, ?)`).run(at, closed).lastInsertRowid);
  const [old, young, open] = [put(now - 200 * DAY, now - (REPORT_DAYS + 1) * DAY), put(now - 200 * DAY, now - (REPORT_DAYS - 1) * DAY), put(now - 300 * DAY, 0)];
  const fresh = put(now - (ADDRESS_DAYS - 1) * DAY, 0);
  assert.equal(dropOldReports(now), 1);
  assert.deepEqual(all('SELECT id FROM instagib_reports ORDER BY id').map((r) => r.id), [young, open, fresh]);
  assert.ok(old);
  await clearOldAddresses(now);
  assert.deepEqual(all('SELECT reporter_net AS a, target_net AS b FROM instagib_reports ORDER BY id'), [{ a: '', b: '' }, { a: '', b: '' }, { a: 'n1', b: 'n2' }]);
  clean();
});

test('an account is deleted: reports about them go, theirs about others stay without them', async () => {
  for (const [id, name] of [['mo', 'MoLeaves'], ['pip', 'PipStays']]) await account(id, name);
  const put = (from: string, about: string, facts: object, by = '') => sqlite.prepare(`INSERT INTO instagib_reports (at, reporter_id, reporter_net, target_id, target_name, reason, weight, facts, closed_by) VALUES (1, ?, 'net', ?, ?, 'chat', 1, ?, ?)`).run(from, about, about, JSON.stringify(facts), by);
  put('pip', 'mo', {});
  put('mo', 'pip', { chat: [{ at: 1, text: 'moleaves is slow' }] }, 'mo');
  const by = { id: 'mo', name: 'MoLeaves' };
  assert.ok(moderation.act({ id: 'ada', name: 'AdaStaff' }, 'mo', { kind: 'warn', reason: 'chat' }).ok);
  assert.ok(moderation.act(by, 'pip', { kind: 'note', note: 'MoLeaves knows them' }).ok);
  assert.equal(await deleteAccount('mo'), 'ok');
  assert.deepEqual(all('SELECT reporter_id, reporter_net, target_id, facts, closed_by FROM instagib_reports'), [
    { reporter_id: GONE, reporter_net: '', target_id: 'pip', facts: JSON.stringify({ chat: [{ at: 1, text: `${GONE_NAME} is slow` }] }), closed_by: GONE },
  ]);
  assert.deepEqual(all(`SELECT player_id, note, done_by FROM instagib_staff_actions WHERE player_id IN ('mo', 'pip')`), [{ player_id: 'pip', note: `${GONE_NAME} knows them`, done_by: GONE }]);
  const [c] = (await staff.get('/admin/reports')).body.cases;
  assert.deepEqual([c.player.name, c.reports[0].by.name, c.reports[0].by.id], ['PipStays', GONE_NAME, '']);
});
