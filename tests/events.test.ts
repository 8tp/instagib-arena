// Events: the calendar's rules, what a match pays twice and what never, and what
// staff can put on and stop.
//   node --import tsx --test tests/events.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EVENT_KINDS, eventToShow, twiceIn, type GameEvent } from '../src/game/events';
import { ballot } from '../server/ballot';
import { DUEL_MAP_POOL, ONLINE_MAP_POOL } from '../src/game/arena-data';
import { creditsForXp } from '../src/game/progression';
import { account, ORIGIN, rawClient, startServer, testEnv } from './helpers/server';

testEnv('events');
const db = await import('../server/db');
const events = await import('../server/events');
const { sqlite } = await import('../server/sqlite');

const H = 3_600_000;
const DAY = 24 * H;
const at = (iso: string): number => Date.parse(`${iso}Z`);
const list = (from: number, days: number, kind: string) => events.eventsBetween(from, from + days * DAY).filter((e) => e.kind === kind).map((e) => [new Date(e.from).toISOString().slice(0, 16), (e.to - e.from) / H]);

test('the calendar: one hour every day, a double XP weekend every second week', () => {
  assert.deepEqual(list(at('2027-01-06T00:00'), 2, 'rush'), [['2027-01-06T20:00', 1], ['2027-01-07T20:00', 1]]);
  assert.deepEqual(list(at('2027-01-01T00:00'), 35, 'xp'), [['2027-01-08T18:00', 54], ['2027-01-22T18:00', 54]], 'Friday 18:00 to Monday 00:00');
  assert.deepEqual(list(at('2027-01-10T12:00'), 1, 'xp'), [['2027-01-08T18:00', 54]], 'one that is on already');
  assert.deepEqual(list(at('2027-01-11T00:00'), 7, 'xp'), []);
  // Fourteen days and no summer time: still a Friday, two years on.
  for (const [day] of list(at('2028-06-01T00:00'), 60, 'xp')) assert.equal(new Date(`${day}Z`).getUTCDay(), 5);
});

const ev = (kind: GameEvent['kind'], from: number, to: number): GameEvent => ({ id: `${kind}${from}`, kind, from, to });
test('twice: yes or no, for any moment of a match that was in it', () => {
  const both = [ev('rush', 100, 200), ev('coins', 0, 500), ev('xp', 150, 300)];
  assert.deepEqual(twiceIn(both, 160, 170), { xp: true, coins: true });
  assert.deepEqual(twiceIn(both.slice(0, 1), 190, 260), { xp: false, coins: true }, 'began in it');
  assert.deepEqual(twiceIn(both.slice(0, 1), 50, 100), { xp: false, coins: true }, 'ended in it');
  assert.deepEqual(twiceIn(both.slice(0, 1), 200, 260), { xp: false, coins: false }, 'began when it was over');
});

test('Home shows what is on, and before that what comes', () => {
  const rush = (d: number) => ev('rush', d * DAY + 20 * H, d * DAY + 21 * H);
  const weekend = ev('xp', 5 * DAY + 18 * H, 8 * DAY);
  const all = [rush(3), rush(4), rush(5), rush(6), weekend];
  const shown = (now: number) => { const s = eventToShow(all, now); return s && `${s.event.kind}${s.on ? ' on' : ''}`; };
  assert.equal(shown(3 * DAY + 10 * H), 'rush', 'more than two days ahead of the weekend');
  assert.equal(shown(4 * DAY + 10 * H), 'xp', 'the weekend is close, Rush hour is not');
  assert.equal(shown(4 * DAY + 18 * H), 'rush', 'now it is');
  assert.equal(shown(5 * DAY + 19 * H), 'xp on');
  assert.equal(shown(5 * DAY + 20.5 * H), 'rush on', 'what ends first');
  assert.equal(eventToShow([], 0), null);
});

const NOON = at('2027-01-13T12:00');
const match = (id: string, now: number, twice?: { xp: boolean; coins: boolean }) => db.recordMatch({
  playerId: id, userName: id, kills: 12, deaths: 5, wins: 1, bestStreak: 4, headshots: 3, shotsFired: 40, shotsHit: 12, accuracy: 30, offline: false, now, presence: 1, twice,
});
const made = (id: string) => db.createUser({ id, username: id, usernameLower: id, pwHash: '00', pwSalt: 'x', email: null, createdAt: NOON });

test('a match pays itself twice, and goals, levels and achievements once', () => {
  const wants = { plain: undefined, xp: { xp: true, coins: false }, coins: { xp: false, coins: true }, both: { xp: true, coins: true } };
  for (const [id, twice] of Object.entries(wants)) {
    made(id);
    const r = match(id, NOON, twice);
    const sum = (keys: string[], not = false) => r.xpLines.filter((l) => keys.includes(l.key) !== not).reduce((n, l) => n + l.xp, 0);
    const own = sum(['challenge', 'steps', 'event'], true); // each has goals of their own that day
    assert.ok(own > 200 && sum(['steps']) > 0, 'a match, and something beside it');
    assert.equal(sum(['event']), twice?.xp ? own : 0, id);
    assert.equal(r.xpGained, sum([], true), 'the lines add up');
    const levels = r.roadRewards.flatMap((s) => s.rewards).reduce((n, w) => n + (w.type === 'credits' ? w.amount : 0), 0);
    const beside = levels + r.challenges.reduce((n, c) => n + c.credits, 0) + (r.achievements ?? []).reduce((n, x) => n + x.credits, 0);
    assert.equal(r.creditsGained - beside, creditsForXp(own) * (twice?.coins ? 2 : 1), id);
    assert.deepEqual(r.twice, twice && { xp: twice.xp ? own : 0, coins: twice.coins ? creditsForXp(own) : 0 });
  }
});

test('staff put one on and stop it; the rule goes on', () => {
  const now = at('2027-01-12T10:00');
  const add = (raw: object) => events.addEvent('staff', raw, now);
  const no = (raw: object) => { const r = add(raw); return r.ok ? 'ok' : r.error; };
  const day = { kind: 'coins', from: now + DAY, to: now + 2 * DAY };
  assert.equal(no({ ...day, kind: 'rush' }), 'bad_kind');
  assert.equal(no({ ...day, to: now + 5 * DAY }), 'bad_time');
  assert.equal(no({ ...day, from: 'x' }), 'bad_time');
  assert.equal(no({ kind: 'map', from: now, to: now + DAY, map: 'nowhere' }), 'bad_map');
  assert.equal(no({ kind: 'xp', from: at('2027-01-23T00:00'), to: at('2027-01-24T00:00') }), 'at_once', 'the weekend is there already');
  const r = add(day);
  assert.ok(r.ok);
  assert.equal(no(day), 'at_once');
  assert.ok(events.eventsBetween(now, now + 3 * DAY).some((e) => e.id === r.event.id));
  assert.deepEqual(events.twiceNow(now + DAY + 9 * H, now + DAY + 9.1 * H), { xp: false, coins: true });

  assert.ok(events.stopEvent('staff', r.event.id, now).ok);
  assert.ok(!events.eventsBetween(now, now + 3 * DAY).some((e) => e.id === r.event.id), 'it never came');
  assert.equal(events.stopEvent('staff', r.event.id, now).ok, false);
  // One of the rule's, while it is on: over now, what began in it still counts.
  const on = at('2027-01-12T20:30');
  assert.ok(events.stopEvent('staff', 'rush-2027-01-12', on).ok);
  assert.equal(events.twiceNow(on - 60_000, on + 60_000).coins, true);
  assert.equal(events.twiceNow(on + 1, on + 60_000).coins, false, 'the rule does not bring it back');
  // The Monster Truck counts by the same rule.
  assert.deepEqual([events.rushIn(on - 60_000, on + 60_000), events.rushIn(on + 1, on + 60_000), events.rushIn(on + DAY - 60_000, on + DAY), events.rushIn(on + 2 * DAY - 1, on + 2 * DAY)], ['rush-2027-01-12', undefined, 'rush-2027-01-13', 'rush-2027-01-14']);
  assert.deepEqual(list(on, 1, 'rush'), [['2027-01-13T20:00', 1]]);
});

test('the map of the week is in every vote, for however many, and right after it was played', () => {
  for (const week of ONLINE_MAP_POOL) for (const home of ['ffa', 'tdm', 'hill', 'duel'] as const) for (const people of [1, 4, 8]) for (const mapId of [week, 'reactor']) {
    const choices = ballot({ home, mapId, people, hasMap: () => true, hill: true, week });
    assert.equal(choices.some((c) => c.mapId === week), home !== 'duel' || (DUEL_MAP_POOL as readonly string[]).includes(week), `${week} ${home} ${people}`);
    assert.equal(new Set(choices.map((c) => c.mapId)).size, choices.length);
    assert.equal(choices.length, 3);
  }
  assert.ok(ballot({ home: 'ffa', mapId: 'reactor', people: 8, hasMap: (m) => m !== 'library', hill: true, week: 'library' }).every((c) => c.mapId !== 'library'), 'not where somebody cannot draw it');
});

test('what the signs say is so: the map in the vote, and Play into the hill', { timeout: 60_000 }, async () => {
  const server = await startServer();
  const now = Date.now();
  const put = (raw: object) => { const r = events.addEvent('staff', { from: now, to: now + 2 * H, ...raw }); assert.ok(r.ok); return r.event.id; };
  const play = async (maps: readonly string[] | null = ONLINE_MAP_POOL) => { // presses Play and goes in
    const c = await rawClient(server, '', maps);
    c.send({ type: 'quickmatch', mode: 'any', map: 'derrick' });
    const { roomId } = await c.wait('matched');
    c.send({ type: 'join', roomId });
    return { roomId, mode: (await c.wait('joined')).mode as string };
  };
  const first = await play();
  assert.equal(first.mode, 'ffa', 'a day like any other');
  const night = put({ kind: 'hill' });
  assert.deepEqual(await play(), first, 'nobody on a hill: to where somebody is');
  const hill = await play(ONLINE_MAP_POOL.filter((m) => m !== 'derrick'));
  assert.equal(hill.mode, 'hill', 'nowhere to go: a new hill');
  assert.deepEqual(await play(), hill, 'the hill before a fuller room');
  assert.deepEqual(await play(null), first, 'an old tab that does not know the hill');
  events.stopEvent('staff', night);

  // A duel somebody leaves ends in a vote.
  put({ kind: 'map', map: 'library' });
  const [a, b] = [await rawClient(server), await rawClient(server)];
  a.send({ type: 'create', mode: 'duel', mapId: 'library', isPublic: true });
  const { roomId } = await a.wait('created');
  for (const x of [a, b]) { x.send({ type: 'join', roomId }); await x.wait('joined'); }
  b.send({ type: 'leave' });
  const { options } = await a.wait('vote-start') as { options: string[] };
  assert.ok(options.includes('library'), 'also right after it was played');
});

test('over the wire: anybody reads the calendar, only staff change it', async () => {
  const server = await startServer();
  const cookie = await account('reader', 'Reader');
  const got = await (await fetch(`${server.http}/api/events`)).json() as { now: number; events: GameEvent[] };
  assert.ok(Math.abs(got.now - Date.now()) < 60_000);
  assert.ok(got.events.length > 14 && got.events.every((e) => e.kind in EVENT_KINDS && e.to > got.now));
  for (const headers of [{ Origin: ORIGIN }, { Origin: ORIGIN, Cookie: `igsession=${cookie}` }]) {
    const r = await fetch(`${server.http}/api/admin/events`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: '{}' });
    assert.ok(r.status === 401 || r.status === 403 || r.status === 404, String(r.status));
  }
});

// (After the server: it makes the table of who was here.)
test('whether it brought anybody: beside the same hours before there were events', () => {
  const since = at('2027-02-01T12:00'); // a Monday
  events.eventsNow();
  sqlite.prepare(`UPDATE instagib_meta SET v = ? WHERE k = 'events_since'`).run(String(since));
  const sample = sqlite.prepare('INSERT INTO instagib_concurrency (ts, online, in_match, rooms) VALUES (?, ?, 0, 0)');
  for (let d = -35; d < 10; d++) for (const [h, before, then] of [[19, 7, 7], [20, 2, 5], [21, 7, 7]]) sample.run(at('2027-02-01T00:30') + d * DAY + h * H, d < 0 ? before : then);
  sqlite.prepare('INSERT INTO instagib_day_totals (day, key, n) VALUES (?, ?, ?), (?, ?, ?)').run(at('2027-02-02T00:00') / DAY, 'event.coins', 90, at('2027-02-03T00:00') / DAY, 'event.coins', 10);
  const past = events.eventsPast(at('2027-02-10T12:00')).filter((e) => e.kind === 'rush');
  assert.deepEqual(past.map((e) => [e.times, e.online, e.usual, e.more]), [[7, 5, 2, 10], [2, 5, 2, 90]]);
  assert.equal(past[1].from, at('2027-02-01T20:00'), 'the first one, none before it');
});
