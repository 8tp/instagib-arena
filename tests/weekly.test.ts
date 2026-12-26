// The weekly challenge on a real server: whose run counts, which one, and what is
// turned away.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { TICK_HZ } from '../src/game/constants';
import { WEEKLY_MEDAL_CREDITS } from '../src/game/economy-numbers';
import { TAPE_BYTES } from '../src/game/training/tape';
import { pointsFor, TAPE_RULES, TURN, WEEK_MS, weekOf, weekStart, weeklyOf } from '../src/game/training/weekly';
import { account, startServer, testEnv, type TestServer } from './helpers/server';
import { restless, taped, type Taped } from './helpers/taped-player';

testEnv('weekly');
const { dropTapes, hideRun, payMedals, ticketFor, readTicket, saveRun } = await import('../server/weekly');
const db = await import('../server/db');
const { claimGuest } = await import('../server/guests');
const { sqlite } = await import('../server/sqlite');
let server: TestServer;
before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

// The last week with robots to hit, whatever today is.
const now = weekOf(Date.now());
let week = now;
while (weeklyOf(week).id !== 'flick') week--;
const { drill, seed, level } = weeklyOf(week);
const runs: Taped[] = [2, 3, 4].map((n) => taped(drill, seed, level, restless(n))).sort((a, b) => pointsFor('flick', b.run) - pointsFor('flick', a.run));
const [first, second, third] = runs;
const longAgo = (r: Taped, late = 0) => ticketFor(week, Date.now() - Math.round((r.run.t + 0.9) * 1000) - late);

const send = async (tape: Uint8Array, ticket: string, cookie = '') => {
  const res = await fetch(`${server.http}/api/weekly/run?ticket=${ticket}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Cookie: `igsession=${cookie}` }, body: Buffer.from(tape) });
  return { status: res.status, ...((await res.json()) as { error?: string; why?: string; me?: { score: number; place: number; of: number; guest: boolean; tries: number } }) };
};
const json = async (path: string, cookie = '', body?: unknown) => {
  const res = await fetch(`${server.http}/api${path}`, { headers: { Cookie: `igsession=${cookie}`, ...(body !== undefined && { 'Content-Type': 'application/json' }) }, ...(body !== undefined && { method: 'POST', body: JSON.stringify(body) }) });
  return { status: res.status, cookie: /igsession=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1] ?? '', ...((await res.json()) as Record<string, any>) };
};
const board = async () => ((await json(`/weekly?week=${week}`)).board as { name: string; score: number }[]).map((r) => `${r.name} ${r.score}`);

test('weeks go from Monday to Monday, and each has its challenge', () => {
  assert.equal(new Date(weekStart(now)).getUTCDay(), 1);
  assert.equal(new Date(weekStart(now)).toISOString().slice(11), '00:00:00.000Z');
  assert.equal(weekOf(weekStart(now)), now);
  assert.equal(weekOf(weekStart(now) - 1), now - 1);
  assert.equal(weekOf(weekStart(now) + WEEK_MS - 1), now);
  assert.notEqual(weeklyOf(now).seed, weeklyOf(now + 1).seed);
});

test('the score is worked out here; only the best run stays', async () => {
  const cookie = await account('w-anna', 'Anna');
  const a = await send(second.tape, longAgo(second), cookie);
  assert.equal(a.status, 200, JSON.stringify(a));
  assert.deepEqual([a.me!.score, a.me!.place, a.me!.of, a.me!.guest], [second.run.score, 1, 1, false]);
  await send(third.tape, longAgo(third), cookie);
  assert.deepEqual(await board(), [`Anna ${second.run.score}`]);
});

test('a guest hears the place, and is on the board from the day they sign up', async () => {
  assert.equal((await send(first.tape, longAgo(first))).error, 'nobody');
  const { cookie } = await json('/auth/guest', '', { username: 'Berta' });
  const b = await send(first.tape, longAgo(first), cookie);
  assert.deepEqual([b.me?.score, b.me?.place, b.me?.of, b.me?.guest], [first.run.score, 1, 2, true]);
  assert.deepEqual(await board(), [`Anna ${second.run.score}`]);
  const id = db.userIdFromSession(cookie) || db.ownerFromSession(cookie).id;
  assert.equal(claimGuest(id, { username: 'Berta', pwHash: '00', pwSalt: 'x', email: null }), 'ok');
  assert.deepEqual(await board(), [`Berta ${first.run.score}`, `Anna ${second.run.score}`]);
});

test('a run has to arrive when it can have been played', async () => {
  const cookie = await account('w-carl', 'Carl');
  const start = await json('/weekly/start', cookie, { week: now, rules: TAPE_RULES });
  assert.equal(readTicket(start.ticket)?.week, now);
  assert.equal((await json('/weekly/start', cookie, { week: now - 1, rules: TAPE_RULES })).week, now);
  assert.equal((await json('/weekly/start', cookie, { week: now, rules: TAPE_RULES + 1 })).error, 'rules');
  assert.equal((await send(third.tape, ticketFor(week, Date.now() - 20_000), cookie)).error, 'early');
  assert.equal((await send(third.tape, longAgo(third, 62_000), cookie)).error, 'too_late');
  const good = longAgo(third);
  assert.equal((await send(third.tape, good.replace(/^\d+/, String(week - 7)), cookie)).error, 'ticket');
  assert.equal((await send(third.tape, '', cookie)).error, 'ticket');
  assert.equal((await board()).length, 2);
  // Within the minute it counts, and an admin sees how late it was.
  assert.equal((await send(third.tape, longAgo(third, 50_000), cookie)).status, 200);
  const admin = await account('w-admin', 'Dora');
  db.setAdmin('w-admin', true);
  const seen = (await json(`/admin/weekly/runs?week=${week}`, admin)).runs.find((r: { id: string }) => r.id === 'w-carl');
  assert.ok(seen.late > 30_000 && seen.late < 45_000, `${seen.late} ms`);
  assert.equal(seen.parted, null);
});

test('what is no run is turned away', async () => {
  const cookie = await account('w-emil', 'Emil');
  const t = longAgo(first);
  const wrong = Uint8Array.from(first.tape);
  wrong[0]++;
  assert.equal((await send(wrong, t, cookie)).error, 'rules');
  assert.equal((await send(first.tape.subarray(0, 900), t, cookie)).why, 'short');
  assert.equal((await send(new Uint8Array(3), t, cookie)).error, 'empty');
  assert.equal((await send(new Uint8Array(TAPE_BYTES + 1), t, cookie)).status, 413);
  // Another week's run: it plays, but hits nobody.
  const other = taped(drill, weeklyOf(week - 7).seed, level, restless(2));
  const got = await send(other.tape, longAgo(other), cookie);
  assert.ok(got.why !== undefined || got.me!.score < other.run.score / 3, JSON.stringify(got));
});

test('nothing is kept of a player who was deleted while the run was checked', () => {
  const run = { points: 9, score: 9, medal: 1, ticks: 2560, parted: null, gz: new Uint8Array(4) };
  assert.equal(saveRun('w-deleted', week, run, 0, Date.now()), null);
  assert.equal(sqlite.prepare("SELECT COUNT(*) FROM instagib_weekly_runs WHERE player_id = 'w-deleted'").pluck().get(), 0);
});

// A run as the replay thread hands it over.
const checked = (medal: number, points = medal) => ({ points, score: points, medal, ticks: 2560, parted: null, gz: new Uint8Array(4) });
const credits = (id: string) => sqlite.prepare('SELECT credits FROM instagib_stats WHERE player_id = ?').pluck().get(id) as number;

test('the best medal of a week pays once, a better one the difference', async () => {
  assert.deepEqual([...WEEKLY_MEDAL_CREDITS], [0, 40, 80, 150, 150]);
  await account('w-hans', 'Hans');
  const had = credits('w-hans');
  const paid = [0, 1, 1, 3, 2, 4].map((medal, i) => saveRun('w-hans', week, checked(medal, medal * 10 + i), 0, Date.now())!.paid);
  assert.deepEqual(paid, [0, 40, 0, 110, 0, 0]);
  assert.equal(credits('w-hans'), had + 150);
  assert.equal(saveRun('w-hans', week - 1, checked(2), 0, Date.now())!.paid, 80, 'every week pays');
  assert.equal(payMedals('w-hans'), 0);
});

test('a guest is paid when they sign up; a hidden run pays nobody', async () => {
  const guest = async (username: string) => {
    const { cookie } = await json('/auth/guest', '', { username });
    return db.ownerFromSession(cookie).id;
  };
  const [ida, jan] = [await guest('Ida'), await guest('Jan')];
  const had = credits(ida);
  for (const id of [ida, jan]) assert.equal(saveRun(id, week, checked(2), 0, Date.now())!.paid, 0);
  assert.equal(credits(ida), had);
  assert.ok(hideRun(jan, week, true));
  for (const [id, username] of [[ida, 'Ida'], [jan, 'Jan']]) assert.equal(claimGuest(id, { username, pwHash: '00', pwSalt: 'x', email: null }), 'ok');
  assert.deepEqual([credits(ida) - credits(jan), payMedals(ida), payMedals(jan)], [80, 0, 0]);
  for (const id of [ida, jan]) sqlite.prepare('DELETE FROM instagib_weekly_runs WHERE player_id = ?').run(id);
});

test('an admin can take a run off the board and put it back; nobody else can', async () => {
  const anna = await account('w-fred', 'Fred');
  const admin = await account('w-admin2', 'Gina');
  db.setAdmin('w-admin2', true);
  const before = await board();
  assert.equal((await json('/admin/weekly/hide', anna, { id: 'w-anna', week })).status, 404);
  assert.equal((await json('/admin/weekly/hide', admin, { id: 'w-anna', week })).status, 200);
  assert.deepEqual(await board(), before.filter((r) => !r.startsWith('Anna')));
  assert.equal((await json('/admin/weekly/hide', admin, { id: 'w-nobody', week })).status, 404);
  await json('/admin/weekly/hide', admin, { id: 'w-anna', week, hidden: false });
  assert.deepEqual(await board(), before);
});

test('the replay thread stands back for the game', { skip: process.platform !== 'linux' && 'only Linux has a priority per thread' }, () => {
  const { pid } = server.child;
  // Field 19 of a thread's stat; the name in brackets before it may hold spaces.
  const nice = (tid: string | number) => Number(readFileSync(`/proc/${pid}/task/${tid}/stat`, 'utf8').split(') ')[1].split(' ')[16]);
  assert.equal(nice(pid!), 0);
  assert.ok(readdirSync(`/proc/${pid}/task`).some((tid) => nice(tid) === 10));
});

test('twenty at the same moment all get their answer, two of one player do not', async () => {
  const cookies = await Promise.all(Array.from({ length: 20 }, (_, i) => account(`w-many${i}`, `Many${i}`)));
  const answers = await Promise.all(cookies.map((c, i) => send(runs[i % 3].tape, longAgo(runs[i % 3]), c)));
  assert.deepEqual(answers.map((a) => a.me?.score), cookies.map((_, i) => runs[i % 3].run.score));
  const twice = await Promise.all([1, 2].map(() => send(first.tape, longAgo(first), cookies[0])));
  assert.deepEqual(twice.map((a) => a.status).sort(), [200, 429]);
  assert.ok(first.run.t * TICK_HZ > 2000);
});

test('last week stays on Home until three are in, and older weeks can be read', async () => {
  sqlite.prepare('DELETE FROM instagib_weekly_runs').run();
  const names = ['Kai', 'Lea', 'Mia', 'Nils'];
  const ids = names.map((n) => `w-${n}`);
  const cookies = [];
  for (const [i, n] of names.entries()) cookies.push(await account(ids[i], n));
  const race = sqlite.prepare('INSERT INTO instagib_weekly_challenge (player_id, week_key, user_name, best_kills, best_time_ms, runs, updated_at) VALUES (?, ?, ?, ?, ?, 1, 1)');
  // As the game wrote it: s2:w:20261221.
  const key = (w: number) => `s2:w:${new Date(weekStart(w)).toISOString().slice(0, 10).replaceAll('-', '')}`;
  race.run(ids[0], key(now - 1), 'Kai', 20, 90_500);
  race.run(ids[1], key(now - 1), 'Lea', 19, 0);
  race.run(ids[2], key(now - 1), 'Mia', 20, 80_000);
  race.run(ids[3], key(now - 9), 'Nils', 20, 70_000);

  // The first week after "First to 20": its winners, not those a bot beat.
  let d = await json('/weekly', cookies[0]);
  assert.deepEqual([d.last.id, d.last.week, d.last.top.map((r: { name: string; score: number }) => [r.name, r.score])], ['race', now - 1, [['Mia', 80], ['Kai', 90.5]]]);
  assert.deepEqual(d.older, { week: now - 1, race: true });
  assert.deepEqual([d.board, d.me, d.before, d.id], [[], null, null, weeklyOf(now).id]);
  const old = await json(`/weekly/race?week=${now - 1}`, cookies[1]);
  assert.deepEqual(old.board.map((r: { name: string; ms: number; kills: number }) => [r.name, r.ms, r.kills]), [['Mia', 80_000, 20], ['Kai', 90_500, 20], ['Lea', null, 19]]);
  assert.deepEqual([old.me.place, old.older], [3, now - 9]);
  assert.equal((await json(`/weekly/race?week=${now - 9}`)).older, null);

  // Later: last week's three, gone as soon as this week has its own.
  sqlite.prepare('DELETE FROM instagib_weekly_challenge WHERE week_key = ?').run(key(now - 1));
  names.forEach((_, i) => saveRun(ids[i], now - 1, checked(1, 50 - i), 0, Date.now()));
  saveRun(ids[0], now - TURN.length, checked(1, 23), 0, Date.now());
  for (const i of [0, 1]) saveRun(ids[i], now, checked(1, 30 + i), 0, Date.now());
  d = await json('/weekly', cookies[0]);
  assert.deepEqual([d.last.id, d.last.top.map((r: { name: string }) => r.name)], [weeklyOf(now - 1).id, ['Kai', 'Lea', 'Mia']]);
  assert.deepEqual([d.before, d.me.place, d.me.of], [23, 2, 2], 'what you did when it was last on');
  assert.deepEqual((await json(`/weekly?week=${now - 1}`)).older, { week: now - TURN.length, race: false });
  assert.deepEqual((await json(`/weekly?week=${now - TURN.length}`)).older, { week: now - 9, race: true });
  // The week they changed over in has both boards, one behind the other.
  race.run(ids[0], key(now - 1), 'Kai', 20, 90_500);
  assert.deepEqual((await json('/weekly')).older, { week: now - 1, race: false });
  assert.deepEqual((await json(`/weekly?week=${now - 1}`)).older, { week: now - 1, race: true });
  assert.equal((await json(`/weekly/race?week=${now - 1}`)).older, now - 9);
  saveRun(ids[2], now, checked(1, 29), 0, Date.now());
  assert.equal((await json('/weekly')).last, null);
  for (const q of ['week=x', `week=${now + 1}`, 'week=-1', 'week=1.5']) assert.equal((await json(`/weekly?${q}`)).status, 400, q);
});

test('recordings of this week and the last are kept, older ones go; the results stay', async () => {
  const id = (await account('w-tape', 'Tape'), 'w-tape');
  for (const w of [now, now - 1, now - 2, now - 3]) saveRun(id, w, checked(1, 20), 0, Date.now());
  dropTapes();
  const rows = sqlite.prepare('SELECT week, tape IS NOT NULL AS tape, score FROM instagib_weekly_runs WHERE player_id = ? ORDER BY week DESC').all(id);
  assert.deepEqual(rows, [[now, 1], [now - 1, 1], [now - 2, 0], [now - 3, 0]].map(([week, tape]) => ({ week, tape, score: 20 })));
  assert.match(JSON.stringify(sqlite.prepare('EXPLAIN QUERY PLAN UPDATE instagib_weekly_runs SET tape = NULL WHERE week < ? AND tape IS NOT NULL').all(now)), /idx_weekly_tapes/, 'without reading every old run');
});

test('a failed payment rolls back the run too', async () => {
  await account('rollback', 'Rollback');
  sqlite.exec("CREATE TEMP TRIGGER fail_payment BEFORE UPDATE OF paid ON instagib_weekly_runs BEGIN SELECT RAISE(ABORT, 'payment'); END");
  try {
    assert.throws(() => saveRun('rollback', week, checked(2), 0, Date.now()), /payment/);
    assert.equal(sqlite.prepare("SELECT 1 FROM instagib_weekly_runs WHERE player_id = 'rollback'").get(), undefined);
  } finally {
    sqlite.exec('DROP TRIGGER fail_payment');
  }
});

test('boot pays a medal missed at registration once', async () => {
  await account('owed', 'Owed');
  sqlite.prepare("INSERT INTO instagib_weekly_runs(player_id,week,points,score,medal,at,ticks,rules) VALUES ('owed',?,1,1,2,0,1,1)").run(week);
  await server.stop();
  server = await startServer();
  assert.equal(sqlite.prepare("SELECT paid FROM instagib_weekly_runs WHERE player_id = 'owed'").pluck().get(), WEEKLY_MEDAL_CREDITS[2]);
  assert.equal(payMedals('owed'), 0);
});
