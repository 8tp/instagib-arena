// The first pages of /admin: today against the same day last week, the queue, the
// players, the search and the log. And that adding a day up never holds the game.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { account, startServer, testEnv, type TestServer } from './helpers/server';
import { browser, type Browser } from './helpers/mail';

testEnv('admin-desk', { ADMIN_API_TOKEN: 'read-only-key-for-the-numbers' });
const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');
const totals = await import('../server/day-totals');
const { nameDoubt } = await import('../server/profanity');
const { flushWrites } = await import('../server/write-buffer');
const { DAY, dayOf } = totals;

let server: TestServer;
let staff: Browser;
let kim: Browser;
type Row = Record<string, unknown>;
const log = (ts: number, event: string, actor: string, detail: object = {}) =>
  sqlite.prepare('INSERT INTO instagib_audit (ts, event, actor_id, actor_name, target_id, detail, ip) VALUES (?, ?, ?, ?, ?, ?, ?)').run(ts, event, actor, actor, '', JSON.stringify(detail), '10.0.0.1');
const get = async (path: string): Promise<any> => { const r = await staff.get(`/admin${path}`); assert.equal(r.status, 200, `${path} ${JSON.stringify(r.body)}`); return r.body; };

before(async () => {
  server = await startServer();
  const at = async (id: string, name: string): Promise<Browser> => { const b = browser(() => server); b.cookie = await account(id, name); return b; };
  staff = await at('ada', 'AdaStaff');
  db.setAdmin('ada', true);
  kim = await at('kim', 'Kimbo');
  await at('bix', 'BixBox');
});
after(() => server.stop());

test('a day is added up once, by event, without anybody in it', async () => {
  const day = dayOf(Date.now()) - 3, at = day * DAY + 5 * 3_600_000;
  for (let i = 0; i < 1500; i++) log(at + i, 'funnel', '', { step: 'menu', src: i % 2 ? 'web' : 'wavedash' }); // more than one slice
  log(at, 'match', 'kim', { mode: 'ffa', credits: 30, durationMs: 60_000, matchMs: 90_000 });
  log(at, 'match', 'bix', { mode: 'duel', credits: 5, durationMs: 30_000, partial: true });
  log(at, 'match', 'bix', { mode: 'duel', credits: 5, durationMs: 30_000, partial: true, called: true }); // left for a ranked match: not "left"
  log(at, 'match', 'bix', { offline: true, credits: 2, durationMs: 10_000 });
  log(at, 'login', 'kim');
  log(at, 'register', 'bix');
  log(at, 'case.open', 'kim', { case: 'hat', cost: 150 });
  log(at, 'mail', '', { kind: 'reset', result: 'bounced' });
  log(at, 'match', 'kim', { mode: 'x'.repeat(300) }); // whatever is in there, no new kind of key
  log((day + 1) * DAY, 'login', 'ada'); // the next day already
  assert.ok((await totals.fillDays()) >= 3);
  assert.equal(await totals.fillDays(), 0, 'and not again');
  const t = totals.daysBetween(day, day + 1)[0].totals!;
  const { played, 'played.ffa': ffa, 'played.duel': duel, 'played.other': other, practice, players, left, ms, accounts, logins, cases } = t;
  assert.deepEqual({ played, ffa, duel, other, practice, players, left, ms, accounts, logins, cases }, { played: 4, ffa: 1, duel: 2, other: 1, practice: 1, players: 2, left: 1, ms: 120_000, accounts: 1, logins: 1, cases: 1 });
  assert.deepEqual([t['step.menu.web'], t['step.menu.wavedash'], t['in.matches'], t['out.cases'], t['mail.bounced'], t['long.ms']], [750, 750, 42, 150, 1, 90_000]);
  const keys = sqlite.prepare('SELECT DISTINCT key FROM instagib_day_totals').pluck().all() as string[];
  assert.ok(keys.every((k) => /^[a-z0-9._-]{1,40}$/i.test(k) && !/kim|bix|ada/.test(k)), keys.join(' '));
  assert.equal(totals.daysBetween(day - 400, day - 399)[0].totals, null, 'a day nobody added up is not a day with nothing');
});

test('what is counted as it happens is there at once, and at most so many kinds', async () => {
  totals.count('tech.test', 2);
  totals.count('tech.test');
  for (let i = 0; i < 2000; i++) totals.count(`tech.flood${i}`);
  flushWrites();
  const today = totals.daysBetween(dayOf(Date.now()), dayOf(Date.now()) + 1, true)[0].totals!;
  assert.equal(today['tech.test'], 3);
  assert.ok(Object.keys(today).length <= 501);
  sqlite.exec(`DELETE FROM instagib_day_totals WHERE key LIKE 'tech.%'`);
});

test('today: up to now against last week up to the same time, who is on, what is wrong', async () => {
  const now = Date.now();
  log(now - 7 * DAY - 60_000, 'match', 'kim', { mode: 'ffa', durationMs: 5000 });
  if (dayOf(now) === dayOf(now + 3_600_000)) log(now - 7 * DAY + 3_600_000, 'match', 'bix', { mode: 'ffa', durationMs: 5000 }); // later that day
  log(now - 1000, 'match', 'bix', { mode: 'tdm', durationMs: 7000 });
  const sample = sqlite.prepare('INSERT OR REPLACE INTO instagib_concurrency (ts, online, in_match, rooms) VALUES (?, ?, 0, 0)');
  for (const [ago, n] of [[7_200_000, 7], [7_199_000, 4], [7 * DAY + 3_600_000, 5]]) sample.run(now - ago, n);
  const put = sqlite.prepare('INSERT OR REPLACE INTO instagib_day_totals (day, key, n) VALUES (?, ?, ?)');
  put.run(dayOf(now), 'tech.slow', 40);
  put.run(dayOf(now), 'tech.crash', 5);
  const t = await get('/today');
  assert.deepEqual([t.online.now, t.online.before].map((l: (number | null)[]) => l.filter((n) => n)), [[7], [5]]); // the most in a half hour
  assert.equal(t.soFar['played.tdm'], 1);
  assert.deepEqual([t.before.played, t.before.players], [1, 1]);
  assert.equal(t.days.length, 14);
  assert.equal(t.online.now.length, 48);
  assert.deepEqual(t.here, []);
  const kept = t.checks.find((c: Row) => c.id === 'server'); // a busy computer is late in earnest
  assert.equal(kept.state === 'good', kept.what === 'The server keeps time');
  assert.match(t.checks.find((c: Row) => c.id === 'slow').more, /No whole day to compare with yet/); // a lot, not "more than the usual 0"
  assert.ok(!t.checks.some((c: Row) => c.id === 'crashes'));
  log(now, 'match', 'bix', { mode: 'tdm' });
  assert.equal((await get('/today')).soFar['played.tdm'], 1, 'the answer is kept for a minute');
});

test('the queue: feedback, names and letters that did not arrive, and out they go', async () => {
  await account('fake', 'Instagib_Support');
  await account('ada2', 'AdaaStaff');
  assert.equal((await kim.post('/feedback', { type: 'bug', title: 'Stuck in a wall', body: 'On Causeway, by the stairs.' })).status, 200);
  let desk = await get('/queue');
  assert.deepEqual(desk.names.map((n: Row) => [n.id, n.why]).sort(), [['ada2', 'staff'], ['fake', 'staff']]);
  assert.deepEqual(desk.feedback.map((f: Row) => [f.title, 'ip' in f]), [['Stuck in a wall', false]]);
  assert.deepEqual(desk.mail.map((m: Row) => [m.kind, m.refused, m.failed]), [['reset', 1, 0]]);
  assert.equal(desk.waiting, 4);

  assert.equal((await staff.post('/admin/names/fine', { id: 'ada2' })).status, 200);
  const m = desk.mail[0];
  assert.equal((await staff.post('/admin/mail/seen', { day: m.day, kind: m.kind, n: 1 })).status, 200);
  assert.equal((await staff.post('/admin/act', { player: 'fake', kind: 'name', reason: 'name' })).status, 200);
  desk = await get('/queue');
  assert.deepEqual([desk.names, desk.mail, desk.waiting], [[], [], 1]);
  log(m.day * DAY + 9 * 3_600_000, 'mail', '', { kind: 'reset', result: 'failed' });
  assert.equal((await get('/queue')).mail.length, 1, 'more of them since: there again');
  assert.equal((await staff.post('/admin/names/fine', { id: 'nobody' })).status, 404);
  assert.equal((await staff.post('/admin/mail/seen', { day: 'x', kind: '<b>', n: 1 })).status, 400);
});

test('which names somebody should look at', () => {
  const doubt = (n: string) => nameDoubt(n, ['adastaff']);
  for (const n of ['Admin_Joe', 'instag1b', 'AdaStafff', 'M0derator7']) assert.equal(doubt(n), 'staff', n);
  for (const n of ['big_ass', 'SexGod', 'xDickx', 'p0rnking']) assert.equal(doubt(n), 'word', n);
  for (const n of ['Kimbo', 'Classy', 'Grasshopper', 'Essex77', 'Assassin', 'Shoelace']) assert.equal(doubt(n), null, n);
});

test('players: lists, orders, the search; and one of them with everything', async () => {
  sqlite.prepare('UPDATE instagib_stats SET total_games = 9, total_kills = 90, total_deaths = 30, shots_fired = 200, shots_hit = 90, credits = 77 WHERE player_id = ?').run('kim');
  const names = async (query: string) => (await get(`/players?${query}`)).players.map((p: Row) => p.name);
  assert.equal((await names('sort=kd'))[0], 'Kimbo');
  assert.deepEqual(await names('q=imb'), ['Kimbo']);
  assert.deepEqual(await names('q=%25'), [], 'a sign that means "anything" to the database is only a sign here');
  assert.deepEqual(await names('list=staff'), ['AdaStaff']);
  assert.equal((await staff.post('/admin/act', { player: 'bix', kind: 'mute', reason: 'chat', length: 'day' })).status, 200);
  assert.deepEqual(await names('list=stopped'), ['BixBox']);
  assert.ok((await names('list=nonsense&sort=nonsense&from=-5')).length >= 4);

  sqlite.prepare(`UPDATE instagib_users SET email = 'kim@example.test' WHERE id = 'kim'`).run();
  const p = await get('/people/kim');
  assert.deepEqual([p.name, p.more.coins, p.more.hasMail, p.more.matches.length > 0], ['Kimbo', 77, true, true]);
  assert.ok(!JSON.stringify(p).includes('kim@example'), 'the address stays on the server');
  assert.ok(!/10\.0\.0\.1/.test(JSON.stringify(p)), 'so does the network one');
  assert.ok(p.more.log.every((l: Row) => l.event !== 'match'));
});

test('the search finds players, codes and feedback', async () => {
  const f = await get('/find?q=STUCK');
  assert.deepEqual([f.players, f.feedback.map((x: Row) => x.title)], [[], ['Stuck in a wall']]);
  assert.equal((await get('/find?q=kim')).players[0].name, 'Kimbo');
  assert.deepEqual(await get('/find?q='), { players: [], codes: [], feedback: [] });
});

test('who opened whose page and who saved a file is in the log, and what was written is sent to nobody else', async () => {
  const facts = JSON.stringify({ chat: [{ at: 1, text: 'you all smell' }, { at: 2, text: 'uninstall' }] });
  const add = sqlite.prepare('INSERT INTO instagib_reports (at, reporter_id, reporter_net, target_id, target_name, target_net, reason, weight, facts) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)');
  add.run(Date.now(), 'bix', '10.0.0.2', 'kim', 'Kimbo', '10.0.0.3', 'chat', facts);
  const guest = Number(add.run(Date.now(), 'bix', '10.0.0.2', '', 'Passerby', '10.0.0.4', 'chat', facts).lastInsertRowid);
  for (const path of ['/queue', '/reports', '/reports?state=closed']) {
    const text = JSON.stringify(await get(path));
    assert.ok(!/smell|uninstall/.test(text), path);
    assert.ok(!/10\.0\.0\./.test(text), `${path}: no address`);
  }
  const cases = (await get('/queue')).reports as any[];
  assert.deepEqual(cases.map((c) => [c.player.name, c.reports[0].said]).sort(), [['Kimbo', 2], ['Passerby', 2]]);
  sqlite.exec(`DELETE FROM instagib_audit WHERE event = 'admin.look'`);
  const looks = async () => (await get('/log?kind=look')).lines.map((l: any) => [l.by.name, l.to?.name ?? '', l.detail.lines]);
  assert.deepEqual((await get(`/reports/${guest}/said`)).lines.map((l: Row) => l.text), ['you all smell', 'uninstall']);
  assert.deepEqual((await get('/people/bix')).reports, []);
  await get('/people/bix');
  assert.deepEqual(await looks(), [['AdaStaff', 'BixBox', 0], ['AdaStaff', '', 2]], 'twice in a row is one line');
  assert.equal((await staff.get('/admin/reports/99999/said')).status, 404);

  assert.equal((await staff.post('/admin/exported', { what: 'players-all', rows: 60 })).status, 200);
  assert.equal((await staff.post('/admin/exported', { what: 'kim@example.test', rows: 1 })).status, 400);
  assert.deepEqual((await get('/log?kind=export')).lines.map((l: any) => l.detail), [{ what: 'players-all', rows: 60 }]);
  assert.ok((await get('/log')).lines.every((l: Row) => l.event !== 'admin.look'), 'the looks only when asked for');
  assert.ok((await get('/log?kind=all')).lines.some((l: Row) => l.event === 'admin.look'));
  assert.ok((await get('/people/bix')).more.log.every((l: Row) => l.event !== 'admin.look'));
  sqlite.exec('DELETE FROM instagib_reports');
});

test('the log says which code and which feedback, not "Deleted player"', async () => {
  log(Date.now(), 'admin.code_active', 'ada', { active: false });
  sqlite.prepare(`UPDATE instagib_audit SET target_id = 'SPRING' WHERE event = 'admin.code_active'`).run();
  log(Date.now(), 'admin.feedback_status', 'ada', { status: 'resolved' });
  sqlite.prepare(`UPDATE instagib_audit SET target_id = '12' WHERE event = 'admin.feedback_status' AND target_id = ''`).run();
  const of = async (kind: string) => { const [l] = (await get(`/log?kind=${kind}`)).lines; return [l.to, l.detail.code ?? l.detail.id]; };
  assert.deepEqual([await of('code_active'), await of('feedback_status')], [[null, 'SPRING'], [null, '12']]);
  // And on a player's own page: what they opened, bought, sold and used are no people either.
  for (const [event, target] of [['case.open', 'uid1'], ['item.buy', 'uid2'], ['market.list', 'uid3'], ['market.unlist', 'uid3'], ['code.redeem', 'SPRING'], ['feedback.submitted', '12'], ['trade.offer', 'bix']]) {
    log(Date.now(), event, 'kim');
    sqlite.prepare(`UPDATE instagib_audit SET target_id = ? WHERE event = ? AND target_id = ''`).run(target, event);
  }
  const own = (await get('/people/kim')).more.log as { event: string; to: { name: string } | null; detail: Row }[];
  assert.deepEqual(own.filter((l) => l.to && l.event !== 'econ.onboard').map((l) => [l.event, l.to!.name]), [['trade.offer', 'BixBox']]);
  assert.equal(own.find((l) => l.event === 'code.redeem')!.detail.code, 'SPRING');
});

test('the log: what staff did, by person and kind', async () => {
  const all = await get('/log');
  assert.deepEqual(all.staff, [{ id: 'ada', name: 'AdaStaff' }]);
  assert.ok(all.lines.every((l: Row) => String(l.event).startsWith('admin.')));
  const mutes = await get('/log?kind=mute&by=ada');
  assert.deepEqual(mutes.lines.map((l: any) => [l.by.name, l.to.name, l.detail.length]), [['AdaStaff', 'BixBox', 'day']]);
  assert.deepEqual((await get(`/log?before=${all.lines.at(-1).id}`)).lines, []);
});
