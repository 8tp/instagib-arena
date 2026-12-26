// The Plaza's own clock, without a server: it sleeps when it is empty, frames at rest,
// who dozes off, what stands on the stalls and pedestals, secrets, the course.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import type { HubClient, HubGame } from '../server/hub';
import type { HubStall } from '../src/game/hub/protocol';
import { testEnv } from './helpers/server';

testEnv('hub-room');
const db = await import('../server/db');
const { sqlite } = await import('../server/sqlite');
const economy = await import('../server/economy');
const market = await import('../server/market');
const { Hub } = await import('../server/hub');
const { Stalls } = await import('../server/hub-places');
const { hubCounts, timesToday } = await import('../server/hub-marks');
const { HUB, HUB_MAP } = await import('../src/game/hub/protocol');
const { mapById } = await import('../src/game/arena-map-data');
const { decodeState } = await import('../src/game/netcodec');
const { weekOf } = await import('../src/game/training/weekly');

const box = (x: number, z: number, r = 1) => ({ min: { x: x - r, y: -1, z: z - r }, max: { x: x + r, y: 3, z: z + r } });
const map = mapById(HUB_MAP);
const real = { hub: map.hub, boxes: map.boxes };
beforeEach(() => {
  mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.now() });
  map.hub = {
    stalls: [{ x: 10, y: 0, z: 0, yaw: 0 }, { x: 14, y: 0, z: 0, yaw: 0 }], board: { x: 0, y: 0, z: 9, yaw: 0 },
    statues: { weekly: { x: 0, y: 0, z: 1, yaw: 0 }, ranked: { x: 1, y: 0, z: 1, yaw: 0 }, kills: { x: 2, y: 0, z: 1, yaw: 0 } },
    course: { start: box(20, 0), gates: [box(25, 0), box(30, 0)], finish: box(35, 0), medals: [9_000, 5_000, 2_000] },
    secrets: [{ id: 'cellar', box: box(-20, -20) }, { id: 'roof', box: box(-20, 20) }],
    seats: [{ x: 21, y: 0, z: 3, yaw: 1, game: 'reels' }, { x: 23, y: 0, z: 3, yaw: 1, game: 'reels' }],
    residents: [],
  };
});
afterEach(() => { mock.timers.reset(); map.hub = real.hub; map.boxes = real.boxes; });

type C = HubClient & { got: any[]; frames: number; take?: (buf: Uint8Array) => void };
let made = 0;
function person(account = true): C {
  const id = `r${(made += 1)}`;
  if (account) {
    db.createUser({ id, username: `Guestbook${made}`, usernameLower: `guestbook${made}`, pwHash: '00'.repeat(64), pwSalt: 'test', email: null, createdAt: Date.now() - 48 * 3_600_000 });
    sqlite.prepare('UPDATE instagib_stats SET total_xp = 100000, total_games = 20, credits = 5000, econ_v3 = 1 WHERE player_id = ?').run(id);
  }
  return {
    id: `c${made}`, hub: null, seat: 0, name: `Guestbook${made}`, playerId: account ? id : '', guest: !account, admin: false, verified: false, card: null,
    pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, renderPos: { x: 0, y: 0, z: 0, yaw: 0 }, rttMs: 0, lastActiveMs: 0, lastRecoverMs: 0, shotReadyMs: 0, got: [], frames: 0,
  };
}
function plaza() {
  const clients = new Map<string, C>();
  const game: HubGame<C> = {
    clients, send: (c, m) => { c.got.push(structuredClone(m)); }, sendAll: (to, m) => { for (const c of to) c.got.push(structuredClone(m)); }, frame: (c, buf) => { c.frames += 1; c.take?.(buf); },
    profile: (c) => ({ id: c.id, seat: c.seat, name: c.name }), nameGuest: () => {}, dress: () => {}, changed: () => {},
    place: (c, s) => { c.pos = { x: s.x, y: s.y, z: s.z }; c.yaw = s.yaw; },
    pose: (c) => { c.renderPos = { ...c.pos, yaw: c.yaw }; }, board: () => ({ online: clients.size, searching: 0, rooms: [] }),
  };
  const hub = new Hub<C>(game);
  return {
    hub,
    enter(c = person()) { clients.set(c.id, c); hub.enter(c, undefined, Date.now()); return c; },
    go(c: C, x: number, z: number, tick: number | null = null) { const from = { ...c.pos }; c.pos = { x, y: 0, z }; hub.moved(c, from, tick, Date.now()); },
    last: (c: C, type: string) => c.got.filter((m) => m.type === type).at(-1),
    all: (c: C, type: string) => c.got.filter((m) => m.type === type),
  };
}
const wait = (ms: number) => { for (let left = ms; left > 0; left -= 62.5) mock.timers.tick(Math.min(62.5, left)); };

test('empty, it does nothing at all; with one person at rest, one frame a second', () => {
  const p = plaza();
  const timers = mock.method(globalThis, 'setInterval');
  wait(5_000);
  assert.equal(timers.mock.callCount(), 0);
  const c = p.enter();
  assert.equal(timers.mock.callCount(), 1);
  wait(1_000);
  c.frames = 0;
  wait(60_000);
  assert.ok(c.frames >= 50 && c.frames <= 61, `${c.frames} frames in a minute`);
  const n = c.got.length;
  wait(60_000);
  assert.equal(c.got.length, n, 'and no message while nothing changes');
  p.hub.leave(c);
  c.frames = 0;
  wait(5_000);
  assert.deepEqual([c.frames, p.hub.count], [0, 0]);
  timers.mock.restore();
});

test('ten minutes without a key: back to the menu. Looking around in a trade is awake', () => {
  const p = plaza();
  const [a, b] = [p.enter(), p.enter()];
  wait(HUB.asleepMs - 1_000);
  p.hub.take(b, { type: 'hub-awake' }, Date.now());
  assert.equal(p.last(a, 'hub-out'), undefined);
  wait(3_000);
  assert.deepEqual([p.last(a, 'hub-out')?.why, a.hub, p.last(b, 'hub-out')], ['asleep', null, undefined]);
  assert.equal(p.last(b, 'peer-left').clientId, a.id);
});

test('secrets and stalls count once, and are remembered for an account', () => {
  const p = plaza();
  const a = p.enter();
  p.go(a, 11, 1);
  p.go(a, 12, 0); // both within 3 m
  p.go(a, 11, 1);
  p.go(a, -20, 20);
  p.go(a, -20, 20);
  assert.deepEqual(p.all(a, 'hub-found').map((m) => [m.what, m.id, m.n, m.of]), [['stall', '0', 1, 2], ['stall', '1', 2, 2], ['secret', 'roof', 1, 2]]);
  p.hub.leave(a);
  const again = p.enter(a);
  const { stalls, secrets } = p.last(again, 'joined').hub;
  assert.deepEqual([stalls, secrets], [2, ['roof']]);
  const g = p.enter(person(false));
  p.go(g, -20, 20);
  assert.equal(p.all(g, 'hub-found').length, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) FROM instagib_hub_marks WHERE player_id = ''").pluck().get(), 0, 'a guest: nothing is kept');
});

const run = (p: ReturnType<typeof plaza>, c: C, xs: [number, number][], tick = 1000) => {
  for (const [x, ms] of xs) { wait(ms); tick += (ms * 64) / 1000; p.go(c, x, 0, tick); }
  return tick;
};
test('the course: gates in order, the clock from the start box to the finish, medals and the best of today', () => {
  const p = plaza();
  const a = p.enter();
  assert.equal(p.hub.strict(a), false);
  p.go(a, 20, 0, 1000);
  assert.equal(p.hub.strict(a), true, 'from the start box on, walls are walls');
  run(p, a, [[22, 500], [25, 1000], [30, 1000], [35, 1000]]);
  const runs = p.all(a, 'hub-run').map(({ type: _t, at: _a, ...m }) => m);
  assert.deepEqual(runs, [{ state: 'start' }, { state: 'gate', n: 1, of: 2, ms: 1000 }, { state: 'gate', n: 2, of: 2, ms: 2000 }, { state: 'done', ms: 3000, medal: 2, best: true, place: 1 }]);
  assert.equal(p.hub.strict(a), false);
  assert.deepEqual([hubCounts(a.playerId).best, hubCounts(a.playerId).medal, p.last(a, 'hub-times').times], [3000, 2, [{ name: a.name, ms: 3000 }]]);
  // Slower: nothing new. Another one, faster: ahead of them.
  p.go(a, 20, 0, 9000);
  run(p, a, [[22, 500], [25, 2000], [30, 2000], [35, 2000]], 9000);
  assert.deepEqual([p.last(a, 'hub-run').best, hubCounts(a.playerId).best], [false, 3000]);
  const b = p.enter();
  p.go(b, 20, 0, 50);
  run(p, b, [[22, 500], [25, 500], [30, 500], [35, 500]], 50);
  assert.deepEqual([p.last(b, 'hub-run').place, p.last(b, 'hub-run').medal, timesToday(Date.now()).map((t) => t.ms)], [1, 3, [1500, 3000]]);
});

test('the course can not be cut, slept through, or run with a slow clock', () => {
  const p = plaza();
  const a = p.enter();
  p.go(a, 20, 0, 0);
  run(p, a, [[22, 500], [25, 500]], 0);
  p.go(a, 30, 12, 100); // around the second gate
  p.go(a, 35, 0, 130);
  assert.equal(p.last(a, 'hub-run').state, 'off');
  assert.equal(hubCounts(a.playerId).best, 0);
  // Their clock says a second, ours says six.
  p.go(a, 20, 0, 0);
  p.go(a, 22, 0, 1);
  wait(6_000);
  p.go(a, 25, 0, 20);
  p.go(a, 30, 0, 40);
  p.go(a, 35, 0, 65);
  assert.ok(p.last(a, 'hub-run').ms >= 5_700, `${p.last(a, 'hub-run').ms}`);
  // Through a thin gate between two positions.
  map.hub!.course = { ...map.hub!.course!, gates: [{ min: { x: 25, y: -1, z: -2 }, max: { x: 25.1, y: 3, z: 2 } }] };
  p.go(a, 20, 0, 100);
  run(p, a, [[22, 100], [24.8, 100], [25.4, 100], [35, 100]], 100);
  assert.equal(p.last(a, 'hub-run').state, 'done');
  // Falling off ends it.
  p.go(a, 20, 0, 1000);
  p.go(a, 22, 0, 1010);
  a.pos = { x: 22, y: -900, z: 0 };
  p.hub.moved(a, a.pos, 1020, Date.now());
  assert.deepEqual([p.last(a, 'hub-run').state, p.last(a, 'respawn').reason, a.pos.y > -10], ['off', 'void', true]);
});

test('at a machine: no trade, no course, and awake as long as they play', () => {
  const p = plaza();
  const [a, b] = [p.enter(), p.enter()];
  assert.deepEqual(p.last(a, 'hub-corner'), { type: 'hub-corner', open: false }, 'no games on this server');
  p.hub.corner.run({ open: () => true, pots: () => ({ reels: 900 }) });
  wait(2_500);
  assert.deepEqual(p.last(a, 'hub-corner'), { type: 'hub-corner', open: true, pots: { reels: 900 }, last: [] });
  const say = (c: C, m: { type: string } & Record<string, unknown>) => p.hub.take(c, m, Date.now());
  p.go(b, 20, 2);
  p.go(a, 20, 0, 0);
  p.go(a, 22, 1, 30); // off, on the course
  say(b, { type: 'hub-ask', to: a.id });
  const { id } = p.last(a, 'hub-ask');
  say(a, { type: 'hub-sit', seat: 0 });
  assert.deepEqual([p.last(a, 'hub-run').state, p.last(b, 'hub-ask-end').why, p.last(b, 'hub-meta').players[0].busy], ['off', 'gone', true]);
  assert.deepEqual([a.pos, a.yaw], [{ x: 21, y: 0, z: 3 }, 1]);
  say(a, { type: 'hub-answer', id, yes: true });
  say(b, { type: 'hub-ask', to: a.id });
  assert.deepEqual([p.last(b, 'hub-ask-no').why, p.last(a, 'hub-trade')], ['busy', undefined]);
  say(a, { type: 'hub-ask', to: b.id });
  assert.equal(p.last(a, 'hub-ask-no').why, 'you_busy');
  // Eleven minutes of cards: the other one has gone to sleep, they have not.
  for (let i = 0; i < 11; i++) { p.hub.corner.tell(a.playerId, 0, 'play'); wait(60_000); }
  assert.deepEqual([p.last(a, 'hub-out'), p.last(b, 'hub-out').why], [undefined, 'asleep']);
  say(a, { type: 'hub-stand' });
  assert.equal(p.last(a, 'hub-meta').players[0].busy, undefined);
  // In a trade nobody sits down.
  const c = p.enter();
  p.go(c, 21, 3);
  say(c, { type: 'hub-ask', to: a.id });
  say(a, { type: 'hub-answer', id: p.last(a, 'hub-ask').id, yes: true });
  assert.ok(p.last(c, 'hub-trade'));
  say(c, { type: 'hub-sit', seat: 1 });
  assert.equal(p.last(c, 'hub-sit-no').why, 'busy');
});

test('32 people in one, the next one in a second; a frame holds them all', () => {
  const p = plaza();
  const all = Array.from({ length: 33 }, () => p.enter(person(false)));
  assert.equal(HUB.people, 32);
  assert.deepEqual([new Set(all.map((c) => c.hub)).size, all.filter((c) => c.hub === all[0].hub).length], [2, 32]);
  assert.deepEqual(all.slice(0, 32).map((c) => c.seat), Array.from({ length: 32 }, (_, i) => i));
  let last: Uint8Array = new Uint8Array();
  all[5].take = (buf) => { last = buf; };
  all.forEach((c, i) => p.go(c, 5, i / 2 - 8));
  wait(500);
  const seen = decodeState(new DataView(last.slice().buffer), new Map(all.slice(0, 32).map((c) => [c.seat, c.id])))!;
  assert.deepEqual(seen.players.map((x) => [x.id, x.z]), all.slice(0, 32).map((c, i) => [c.id, i / 2 - 8]));
  assert.ok(last.length <= 520, `${last.length} bytes`);
  // One goes: the next to come has their place, and nobody a second one.
  p.hub.leave(all[7]);
  assert.deepEqual([p.enter(person(false)).seat, all[32].hub === all[0].hub], [7, false]);
});

test('stalls: each thing keeps its place until it is sold, and then something else stands there', () => {
  const seller = person(), buyer = person();
  const list = (def: string, price: number) => {
    const r = market.listItem(seller.playerId, economy.mintItem({ owner: seller.playerId, def, origin: 'case' }).uid, price);
    assert.ok(r.ok, JSON.stringify(r));
    return r.listing.id;
  };
  const first = [list('hat.tophat', 400), list('hat.beanie', 300)];
  const p = plaza();
  const c = p.enter();
  const shown = () => (p.last(c, 'hub-stalls').stalls as HubStall[]).map((s) => [s.place, s.id]);
  assert.deepEqual(shown().map(([, id]) => id).sort(), first);
  const later = list('hat.tophat', 500);
  wait(20_000);
  const [place, id] = shown()[0];
  assert.ok(market.buyListing(buyer.playerId, id).ok);
  wait(3_000);
  assert.deepEqual(shown().find(([at]) => at === place), [place, later], 'its place is taken over');
  assert.equal(shown().length, 2);
  for (const l of shown()) assert.ok(market.unlistItem(seller.playerId, l[1]).ok);
  wait(3_000);
  assert.deepEqual(shown(), []);
  // Full, and something is waiting: after ten minutes the oldest makes room.
  const s = new Stalls(1, () => 0);
  const x = list('hat.tophat', 400), y = list('hat.beanie', 400);
  s.fill(0);
  const was = s.list[0].id;
  assert.equal(s.fill(5 * 60_000), false);
  assert.equal(s.fill(10 * 60_000), true);
  assert.deepEqual([was, s.list[0].id].sort(), [x, y].sort());
});

test('statues: most kills, and nobody where there is nobody yet', () => {
  const star = person();
  sqlite.prepare('UPDATE instagib_stats SET total_kills = 9000 WHERE player_id = ?').run(star.playerId);
  const p = plaza();
  const c = p.enter();
  assert.deepEqual(p.last(c, 'hub-statues').statues.map((s: { who: string; name: string; value: number }) => [s.who, s.name, s.value]), [['kills', star.name, 9000]]);
});

test('statues: the last week somebody listed has won, and the top of ranked after the placement games', () => {
  const [first, second, rated, fresh, off] = [person(), person(), person(), person(), person()];
  sqlite.prepare('UPDATE instagib_users SET off_boards = 1 WHERE id = ?').run(off.playerId);
  const week = weekOf(Date.now());
  const run = sqlite.prepare('INSERT INTO instagib_weekly_runs (player_id, week, points, score, medal, at, ticks, rules, hidden) VALUES (?, ?, ?, ?, 0, 1, 1, 1, ?)');
  for (const [c, w, points, hidden] of [
    [first, week - 2, 500, 0], [second, week - 2, 400, 0], [rated, week - 2, 900, 1], // hidden by an admin
    [off, week - 1, 999, 0], [second, week, 999, 0], // off the boards; this week is not over
  ] as const) run.run(c.playerId, w, points, points / 10, hidden);
  const rank = sqlite.prepare('INSERT INTO instagib_ranked (player_id, user_name, rating, peak, games, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, 1)');
  for (const [c, rating, games] of [[rated, 1300, 5], [fresh, 1900, 4], [off, 2000, 50], [first, 1200, 80]] as const) rank.run(c.playerId, c.name, rating, rating, games);
  const p = plaza();
  const by = (who: string) => p.last(p.enter(), 'hub-statues').statues.find((s: { who: string }) => s.who === who);
  const { name, value, week: won } = by('weekly');
  assert.deepEqual([name, value, won], [first.name, 50, week - 2]);
  assert.deepEqual([by('ranked').name, by('ranked').value], [rated.name, 1300]);
});
