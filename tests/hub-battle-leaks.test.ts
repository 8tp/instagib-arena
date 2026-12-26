// A case battle is over before its first case opens, and nobody but the two may know how
// until the show is. Every road of the API that answers a GET is asked before, in the
// middle and afterwards, by the winner, the loser, somebody else and staff. The list of
// roads comes from the server's own routers, so one added later is asked too.
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { randomBytes } from 'node:crypto';
import { after, mock, test } from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';
import { ORIGIN, testEnv } from './helpers/server';

testEnv('hub-battle-leaks');
process.env.TRUST_PROXY_HOPS = '1'; // every request from an address of its own: the limit per address isn't the subject here
process.env.TRUST_PROXY_HEADER = 'x-forwarded-for';
let address = 0;
const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');
const economy = await import('../server/economy');
const { flushWrites } = await import('../server/write-buffer');
const { getConcurrency } = await import('../server/admin-metrics');
getConcurrency(1); // makes its table, as the server does when it starts
const { mountSeoPages } = await import('../server/seo-pages');
const { aWins, coins, fairDouble, player, table } = await import('./helpers/battle');
// As in server/index.ts.
const routers: [string, express.Router][] = [
  ['/api', (await import('../server/auth')).authRouter], ['/api', (await import('../server/password-reset')).passwordRouter],
  ['/api', (await import('../server/stats')).statsRouter], ['/api', (await import('../server/leaderboard')).leaderboardRouter],
  ['/api', (await import('../server/ranked')).rankedRouter], ['/api', (await import('../server/weekly')).weeklyRouter],
  ['/api', (await import('../server/feedback')).feedbackRouter], ['/api', (await import('../server/telemetry')).telemetryRouter],
  ['/api', (await import('../server/economy-routes')).economyRouter], ['/api', (await import('../server/friends')).friendsRouter],
  ['/api', (await import('../server/reports')).reportsRouter], ['/api/casino', (await import('../server/casino-routes')).casinoRouter], ['/api/admin', (await import('../server/admin')).adminRouter],
];

type Layer = { route?: { path: string | string[]; methods: Record<string, boolean> }; handle: { stack?: Layer[] } };
const gets = (stack: Layer[]): string[] => stack.flatMap((l) => (l.route ? (l.route.methods.get ? [l.route.path].flat() : []) : gets(l.handle.stack ?? [])));
const app = express().use(cookieParser());
for (const [at, r] of routers) app.use(at, r);
mountSeoPages(app);
const listening = app.listen(0, '127.0.0.1');
await new Promise((r) => listening.once('listening', r));
const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
after(() => { listening.close(); listening.closeAllConnections(); });

const session = (id: string): string => {
  const token = randomBytes(32).toString('base64url');
  db.createSession(token, id, Date.now());
  return token;
};
// Everything a page could say, as paths and values: {'/api/inventory winner': {'.items.0.uid': '…'}}
type Told = Map<string, unknown>;
const flat = (v: unknown, at: string, out: Told): Told => {
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) flat(x, `${at}.${k}`, out);
  else out.set(at, v);
  return out;
};

test('nothing a GET can answer tells of a battle before its show is over', async () => {
  // Around noon: no day turns while it asks.
  mock.timers.enable({ apis: ['Date'], now: Math.floor(Date.now() / 86_400_000) * 86_400_000 + 12 * 3_600_000 + 120_000 });
  const fair = fairDouble();
  fair.want('vault', 5, (d) => aWins(d) && d.rounds.some((r) => r.a.tier === 'legendary') && d.rounds.some((r) => r.a.quality.length > 0));
  const [winner, loser, other, staff] = [player({ name: 'TheWinner' }), player({ name: 'TheLoser', credits: 4_900 }), player({ name: 'SomeoneElse', credits: 90_000 }), player({ name: 'Staffer', credits: 80_000 })];
  sqlite.prepare('UPDATE instagib_users SET is_admin = 1 WHERE id = ?').run(staff);
  const people: [string, string][] = Object.entries({ winner, loser, other, staff }).map(([who, id]) => [who, session(id)]);
  const old = economy.mintItem({ owner: winner, def: 'hat.tophat', origin: 'case' }).uid;

  // Half an hour between two rounds of asking: no answer is an old one (ten minutes at most).
  const later = () => { flushWrites(); mock.timers.tick(30 * 60_000); };
  const ask = async (uids: string[], defs: string[]): Promise<Map<string, Told>> => {
    const said = new Map<string, Told>();
    const values: Record<string, string[]> = { name: ['TheWinner', 'TheLoser'], player: [winner, 'TheLoser'], key: [winner, loser], uid: [old, ...uids.slice(0, 2)], def: defs.slice(0, 2), id: ['1'], n: ['1'], code: ['XMAS'] };
    const urls = routers.flatMap(([at, r]) => gets((r as unknown as { stack: Layer[] }).stack).map((p) => at + p));
    assert.ok(urls.length > 45, `${urls.length} roads`);
    const all = urls.flatMap((url) => {
      const names = [...url.matchAll(/:(\w+)/g)].map((m) => m[1]);
      return names.reduce<string[]>((list, n) => { assert.ok(values[n], `what to put for :${n} in ${url}?`); return list.flatMap((u) => values[n].map((v) => u.replace(`:${n}`, v))); }, [url]);
    });
    const query = ['/api/admin/players/search?q=TheWinner', '/api/admin/find?q=TheWinner', `/api/admin/lookup?name=TheWinner`, `/api/admin/lookup?q=${uids[0] ?? old}`, `/api/admin/find?q=${uids[0] ?? old}`, '/api/admin/audit?limit=200', `/api/admin/audit?q=battle`, `/api/admin/log?by=${winner}`, `/api/admin/inventory/${winner}?all=1`, `/api/admin/metrics/economy?days=7`, '/api/admin/metrics/economy?days=30', '/leaderboard'];
    for (const [who, cookie] of people) {
      await Promise.all([...new Set([...all, ...query])].map(async (url) => {
        const r = await fetch(base + url, { headers: { Origin: ORIGIN, Cookie: `igsession=${cookie}`, 'X-Forwarded-For': `10.0.${(address += 1) >> 8}.${address & 255}` } });
        assert.notEqual(r.status, 429, `${url} was not answered`);
        const text = await r.text();
        let body: unknown = text;
        try { body = JSON.parse(text); } catch { /* a page */ }
        said.set(`${url} ${who}`, flat({ status: r.status, body }, '', new Map()));
      }));
    }
    return said;
  };
  // What the machine is doing: its memory, its disk, how long it has been running.
  const machine = (road: string, at: string, v: unknown): boolean => (road.startsWith('/api/admin/tech ') && /^\.body\.(up|memory|disk|database|live)\b/.test(at)) || /^Started .* ago$|% of the disk/.test(String(v));
  // The answers that are not the same: [road, where in it].
  const changed = (a: Map<string, Told>, b: Map<string, Told>): string[] => [...b].flatMap(([road, now]) => {
    const was = a.get(road);
    if (!was) return [`${road} new`];
    return [...new Set([...was.keys(), ...now.keys()])].filter((at) => was.get(at) !== now.get(at) && !machine(road, at, now.get(at))).map((at) => `${road} ${at}`);
  });

  // Which places in the answers change by themselves, from one half hour to the next.
  const x = table(winner, loser, fair);
  x.say(winner, 'hub-battle-close');
  const first = await ask([], ['hat.tophat']);
  later();
  const second = await ask([], ['hat.tophat']);
  const drift = new Set(changed(first, second).map((c) => c.replace(/\.\d+/g, '.#')));
  later();

  x.clock.now = Date.now();
  assert.ok(x.begin());
  const purses = [winner, loser].map(coins);
  const show = x.fight('vault', 5);
  mock.timers.setTime(x.clock.now + 1_000);
  const uids = show.rounds.flatMap((r) => [r.you.item.uid, r.they.item.uid]);
  const defs = show.rounds.flatMap((r) => [r.you.item.def, r.they.item.def]);
  const during = await ask(uids, ['hat.tophat']);
  const news = changed(second, during).filter((c) => !c.includes(uids[0]) && !c.includes(uids[1]) && !drift.has(c.replace(/\.\d+/g, '.#')));
  // Coins are gone at once: what it costs is no secret, and it is the same for both.
  const others = news.filter((c) => !/\.(credits|coins|purse|balance)$/.test(c));
  assert.deepEqual(others, []);
  assert.ok(news.length > 0, 'the coins are seen to be gone, so the comparison sees something');
  for (const [road, told] of during) {
    const text = JSON.stringify([...told]);
    for (const uid of uids) assert.ok(!text.replaceAll(road.split(' ')[0], '').includes(uid), `${road} names a thing of the battle`);
    if (uids.some((u) => road.includes(`/${u}`))) assert.notEqual(told.get('.status'), 200, `${road} knows it`);
  }
  // Both have the same less, and no number of either says who won.
  assert.deepEqual([winner, loser].map(coins), purses.map((n) => n - 2_000));

  later();
  x.clock.now = Date.now();
  x.t.tick(x.clock.now);
  flushWrites();
  const over = await ask(uids, defs);
  const now = changed(during, over);
  for (const road of ['/api/inventory winner', '/api/players/TheWinner/inventory other', `/api/hub/item/${uids[0]} other`, `/api/admin/people/${winner} staff`, '/api/admin/audit?limit=200 staff', '/api/admin/metrics/economy?days=7 staff'])
    assert.ok(now.some((c) => c.startsWith(`${road} `)), `${road} says so afterwards`);
  assert.ok(!now.some((c) => c.startsWith('/api/inventory loser') && /items/.test(c)), 'the loser has nothing new');
  mock.timers.reset();
});
