// The staff page's longer view: what is counted as it happens (maps, votes, ranked, where
// visits come from, browsers, what broke there), what became of the people who were new
// on a day, and the answers made of it. Counts only: nothing leads back to anybody.

import assert from 'node:assert/strict';
import { request } from 'node:http';
import { after, before, test } from 'node:test';
import { account, ORIGIN, startServer, testEnv, type TestServer } from './helpers/server';
import { browser, type Browser } from './helpers/mail';
import { xTickIdx } from '../src/admin/format';

testEnv('admin-days');
const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');
const totals = await import('../server/day-totals');
const matches = await import('../server/match-counts');
const visits = await import('../server/visits');
const errors = await import('../server/browser-errors');
const { flushWrites } = await import('../server/write-buffer');
const { DAY, dayOf } = totals;

let server: TestServer;
let staff: Browser;
type Row = Record<string, any>;
const log = (ts: number, event: string, actor: string, detail: object = {}, target = '') =>
  sqlite.prepare('INSERT INTO instagib_audit (ts, event, actor_id, actor_name, target_id, detail, ip) VALUES (?, ?, ?, ?, ?, ?, ?)').run(ts, event, actor, actor, target, JSON.stringify(detail), '10.0.0.1');
const get = async (path: string): Promise<any> => { const r = await staff.get(`/admin${path}`); assert.equal(r.status, 200, `${path} ${JSON.stringify(r.body)}`); return r.body; };
const today = (): Row => { flushWrites(); return totals.daysBetween(dayOf(Date.now()), dayOf(Date.now()) + 1, true)[0].totals ?? {}; };
// The server is a process of its own: any page of the staff's makes it write down what waits.
const there = async (): Promise<Row> => { await get('/log'); return today(); };
const newOn = (id: string, ts: number, guest = false) => sqlite.prepare('INSERT INTO instagib_users (id, username, username_lower, pw_hash, pw_salt, created_at, is_guest) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, id, id, '', '', ts, guest ? 1 : 0);

before(async () => {
  server = await startServer();
  staff = browser(() => server);
  staff.cookie = await account('ada', 'AdaStaff');
  db.setAdmin('ada', true);
  await account('kim', 'Kimbo');
});
after(() => server.stop());

test('what became of the people who were new on a day', async () => {
  const day = dayOf(Date.now()) - 10, at = day * DAY + 3_600_000;
  newOn('n1', at); newOn('n2', at, true); newOn('n3', at, true);
  log(at, 'match', 'n1', { mode: 'ffa', durationMs: 1000 }); log(at + 60_000, 'match', 'n1', { mode: 'ffa', durationMs: 1000 });
  log(at + DAY, 'login', 'n1'); // the next day
  log(at, 'case.open', 'n2', { case: 'hat' }); log(at + DAY / 2, 'match', 'n2', { offline: true });
  log(at + 6 * DAY, 'match', 'n2', { mode: 'duel' }); // within the week
  log(at + 9 * DAY, 'login', 'n3'); // too late
  await totals.fillDays();
  const t = totals.daysBetween(day, day + 1)[0].totals!;
  assert.deepEqual(['n', 'named', 'case', 'match', 'second', 'next', 'week'].map((k) => t[`first.${k}`]), [3, 1, 1, 2, 1, 1, 2]);
  const late = totals.daysBetween(dayOf(Date.now()) - 1, dayOf(Date.now()))[0].totals!;
  assert.ok(!('first.n' in late) && !('first.week' in late), 'yesterday’s aren’t known yet: not a zero');
});

test('matches with less than half an hour between them are one sitting', async () => {
  const at = (dayOf(Date.now()) - 40) * DAY, min = 60_000;
  const tally = new totals.Tally(at);
  for (const m of [0, 10, 20, 200, 300, 310, 320, 330]) log(at + m * min, 'match', 'kim', { mode: 'ffa' });
  const half = await tally.readTo(at + 205 * min);
  assert.deepEqual([half.sits, half['sits.0'], half['sits.1'], half.sat], [2, 1, 1, 4]);
  const all = await tally.readTo(at + DAY);
  assert.deepEqual([all.sits, all['sits.0'], all['sits.1'], all['sits.2'], all['sits.3']], [3, 1, 1, 1, undefined]);
});

test('maps, modes, votes and ranked', () => {
  matches.matchOver('causeway', 'duel', 90_000, 0.1);
  matches.matchOver('causeway', 'duel', 30_000, null);
  matches.matchOver('reactor', 'tdm', 60_000, 0.9);
  matches.satDown('causeway', 'duel', false); matches.satDown('causeway', 'duel', true);
  matches.died('causeway', 'duel', 500); matches.died('causeway', 'duel', 9000);
  matches.voted(new Map([['causeway', 2], ['reactor', 0]]));
  matches.voted(new Map([['derrick', 0]])); // nobody voted: nobody turned it down
  matches.rankedMet([4000, 200_000], 120); matches.rankedGaveUp();
  const t = today();
  assert.deepEqual(['n', 'ms', 'close', 'far', 'seats', 'left', 'deaths', 'soon', 'offered', 'picked'].map((k) => t[`map.causeway.${k}`]), [2, 120_000, 1, undefined, 2, 1, 2, 1, 2, 2]);
  assert.deepEqual([t['mode.tdm.far'], t['map.reactor.offered'], t['map.reactor.picked'], t['map.derrick.offered']], [1, 2, undefined, undefined]);
  assert.deepEqual([t['ranked.wait.0'], t['ranked.wait.4'], t['ranked.apart.2'], t['ranked.gaveup']], [1, 1, 1, 1]);
});

test('where a visit comes from: a word, never the address', async () => {
  const from = (referer: string, join = false) => visits.sourceOf({ referer, host: 'instagib.win', join });
  assert.deepEqual([from(''), from('https://www.google.de/'), from('https://duckduckgo.com/'), from('https://wavedash.com/games/x'), from('https://forum.example/thread/9'), from('https://forum.example/', true), from('https://instagib.win/maps'), from('nonsense')],
    ['direct', 'search', 'search', 'wavedash', 'link', 'invite', null, 'direct']);
  const open = (headers: Record<string, string>) => new Promise((done, no) => { request(`${server.http}/play`, { headers }, (r) => { r.resume(); r.on('end', () => done(null)); }).on('error', no).end(); }); // fetch() writes this header itself
  await open({ 'Sec-Fetch-Dest': 'document', Referer: 'https://forum.example/secret-thread' });
  await open({ 'Sec-Fetch-Dest': 'document', Referer: 'https://forum.example/', 'Cache-Control': 'max-age=0' }); // loaded again
  await open({ Referer: 'https://forum.example/' }); // not a page somebody opened
  const t = await there();
  assert.equal(t['from.link'], 1);
  assert.ok(!JSON.stringify(sqlite.prepare('SELECT * FROM instagib_day_totals').all()).includes('forum'));
});

test('from the browser: counted, in groups, and nothing in the log', async () => {
  const post = (body: object, ua = '') => fetch(`${server.http}/api/telemetry`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN, 'User-Agent': ua }, body: JSON.stringify(body) }).then((r) => r.status);
  const lines = () => (sqlite.prepare(`SELECT COUNT(*) FROM instagib_audit WHERE event = 'funnel'`).pluck().get() as number);
  flushWrites();
  const had = lines();
  assert.equal(await post({ step: 'ran', fps: 144, low: 71, load: 3000, look: 'full' }), 204);
  assert.equal(await post({ step: 'ran', fps: 40, low: 12, load: 9000, look: 'fast' }), 204);
  for (const bad of [{ fps: 'x', look: 'full' }, { fps: 60, look: '<b>' }, { fps: -1, look: 'full' }]) assert.equal(await post({ step: 'ran', ...bad }), 400);
  assert.equal(await post({ step: 'error', what: 'TypeError: "Kimbo" at https://instagib.win/x?join=77 for kim@example.test (42)', where: 'InstagibClient-a1B2c3D4' }), 204);
  assert.equal(await post({ step: 'error', what: 'TypeError: "Bixbox" at https://instagib.win/y for bix@example.test (7)', where: 'InstagibClient-zzzzzzzz' }), 204);
  await there();
  assert.equal(lines(), had);
  assert.equal(await post({ step: 'menu', ms: 1500 }, 'Mozilla/5.0 (X11; CrOS x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'), 204);
  const t = await there();
  assert.deepEqual([t['fps.4'], t['fps.1'], t['fpslow.2'], t['matchload.2'], t['matchload.4'], t['look.fast.slow'], t['look.full']], [1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual([t['menuload.1'], t['browser.chrome'], t['system.chromeos'], t['tech.crash']], [1, 1, 1, 2]);
  assert.deepEqual(errors.errorsSince(7).map((e) => [e.what, e.place, e.n]), [['TypeError: “…” at (address) for (address) (#)', 'InstagibClient', 2]]);
});

test('browser errors: at most so many kinds a day, and gone after a month', () => {
  const day = dayOf(Date.now()) - errors.ERROR_DAYS - 1;
  for (let i = 0; i < 80; i++) errors.noteError(`Boom ${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`, 'Shell', day * DAY);
  const rows = sqlite.prepare('SELECT what, n FROM instagib_browser_errors WHERE day = ?').all(day) as Row[];
  assert.equal(rows.length, 51);
  assert.equal(rows.find((r) => r.what === 'Something else')!.n, 30);
  assert.equal(errors.dropOldErrors(), 51);
  assert.equal(errors.errorsSince(90).length, 1);
});

test('several days: the ones that are over against the ones before', async () => {
  const d = dayOf(Date.now());
  log((d - 3) * DAY + 1, 'ranked.match', 'kim', { winnerRating: 1020, dW: 20, loserRating: 1080, dL: -20 }); // the weaker one won
  sqlite.exec('DELETE FROM instagib_day_totals WHERE day < (SELECT MAX(day) FROM instagib_day_totals)');
  log((d - 9) * DAY + 5, 'case.open', 'kim', { case: 'hat', cost: 100 });
  const r = await get('/days?back=7');
  assert.deepEqual([r.back, r.days.length, r.now.known, r.before.known], [7, 14, 7, 7]);
  assert.deepEqual([r.now.sum['ranked.upset'], r.now.sum['ranked.expected'], r.before.sum['out.cases']], [1, undefined, 100]);
  assert.equal(r.soFar['map.causeway.n'], 2);
  assert.equal((await get('/days?back=5000')).back, 30, 'only the spans the page offers');
});

test('what is only counted since the release is not a zero before it', async () => {
  const d = dayOf(Date.now()), put = sqlite.prepare('INSERT OR REPLACE INTO instagib_day_totals (day, key, n) VALUES (?, ?, ?)');
  assert.equal(totals.countedSince(), d + 1, 'the day it starts is not a whole one');
  sqlite.prepare(`UPDATE instagib_meta SET v = ? WHERE k = 'counted_since'`).run(String(d - 3));
  for (const day of [d - 5, d - 2]) { put.run(day, 'map.reactor.n', 4); put.run(day, 'tech.slow', 2); }
  const r = await get('/days?back=90'); // a span not asked for before: answers are kept
  assert.deepEqual([r.since, r.now.counted, r.before.counted], [d - 3, 3, 0]);
  assert.deepEqual([r.now.sum['map.reactor.n'], r.now.sum['tech.slow']], [4, 2]);
  const of = (day: number) => r.days.find((x: Row) => x.day === day).totals;
  assert.ok(!('guests' in of(d - 4)) && !('first.named' in of(d - 10)) && 'players' in of(d - 4) && 'guests' in of(d - 3));
});

test('economy: who has most, what things go for, and sales that look odd', async () => {
  sqlite.prepare('UPDATE instagib_stats SET credits = 900 WHERE player_id = ?').run('kim');
  const sale = (price: number, i: number) => log(Date.now() - i * 1000, 'market.sale', 'kim', { def: 'hat.crown', price, tax: 1 }, 'ada');
  [100, 110, 90, 105, 5000].forEach(sale);
  const e = await get('/economy');
  assert.deepEqual([e.richest[0].name, e.richest[0].coins], ['Kimbo', 900]);
  assert.deepEqual([e.prices[0].def, e.prices[0].sold, e.prices[0].middle, e.prices[0].low, e.prices[0].high], ['hat.crown', 5, 105, 90, 5000]);
  assert.deepEqual(e.odd.map((o: Row) => [o.price, o.usual, o.from.name, o.to.name]), [[5000, 105, 'AdaStaff', 'Kimbo']]);
  const pace = await get('/economy/pace');
  assert.deepEqual(pace.marks.map((m: Row) => [m.hours, m.players]), [[1, 0], [5, 0], [20, 0]]);
  assert.ok(pace.marks[0].expected.opens > 0);
});

test('tech: the server and what broke in browsers', async () => {
  const t = await get('/tech?back=30');
  assert.ok(t.memory.now > 1e7 && t.memory.most >= t.memory.now && t.database > 10_000 && t.up > 0);
  assert.equal(t.errors[0].n, 2);
});

test('no key leads back to anybody, and none of it is for others', async () => {
  const keys = sqlite.prepare('SELECT DISTINCT key FROM instagib_day_totals').pluck().all() as string[];
  assert.ok(keys.every((k) => /^[a-z0-9._-]{1,40}$/i.test(k) && !/kim|ada|n1/.test(k)), keys.join(' '));
  for (const path of ['/days', '/economy', '/economy/pace', '/tech']) assert.equal((await browser(() => server).get(`/admin${path}`)).status, 404);
});

test('the dates under a chart keep one distance and never run into each other', () => {
  for (const n of [1, 2, 7, 30, 49, 90]) for (const width of [120, 300, 560, 1180, 1500]) {
    const at = xTickIdx(n, width);
    assert.equal(at.at(-1), n - 1, 'the last one is there');
    const gaps = at.slice(1).map((x, i) => x - at[i]);
    assert.ok(gaps.every((g) => g === gaps[0]), `${n} in ${width}: ${at}`);
    assert.ok(gaps.every((g) => (g * width) / n >= 105), `${n} in ${width}: too close`);
  }
});
