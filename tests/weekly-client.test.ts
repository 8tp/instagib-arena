// The browser's side of the weekly challenge (src/weekly-run.ts): what it says while
// a run is on its way, whom you chase, and what happens on Monday.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { FIRST, MEDALS, TURN, weekStart, weeklyOf, type WeeklyBoard, type WeeklyPlace } from '../src/game/training/weekly';

// Both ask Vite who built them.
registerHooks({
  resolve: (id, from, next) =>
    id === './backend' ? { url: 'data:text/javascript,export const backendOrigin = ""; export const apiFetch = (path, o) => fetch(path, o);', shortCircuit: true }
      : id === './wavedash' ? { url: 'data:text/javascript,export const wavedashBuild = false;', shortCircuit: true }
        : next(id, from),
});
const { nextUp, topLines, weeklyRuns } = await import('../src/weekly-run');

const SUNDAY = weekStart(FIRST + 1) - 60_000; // the last minute of the first week, by the server's clock
const row = (name: string, score: number) => ({ id: name, name, score, medal: 0, admin: 0, verified: 0 });
const place = (over: Partial<WeeklyPlace>): WeeklyPlace => ({ points: 1, score: 20, medal: 1, tries: 1, place: 2, of: 4, guest: false, ...over });
const boardOf = (week: number, over: Partial<WeeklyBoard> = {}): WeeklyBoard => ({ now: Date.now(), week, id: weeklyOf(week).id, rules: 1, ends: weekStart(week + 1), board: [row('Ada', 29), row('Bo', 18), row('Cy', 13)], me: null, before: null, last: null, older: null, ...over });
const run = { score: 20, t: 40, perHit: 0.8 };
const tape = new Uint8Array(8);

// The server, as the browser sees it.
let server: { week: number; board: Partial<WeeklyBoard>; start: () => unknown; run: () => [number, unknown]; log: string[] };
const real = globalThis.fetch;
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const pass = async (ms: number) => { mock.timers.tick(ms); await settle(); };
beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: SUNDAY });
  server = { week: FIRST, board: {}, start: () => ({ ticket: 't' }), run: () => [200, { best: true, paid: 0, me: place({}) }], log: [] };
  globalThis.fetch = (async (path: string, o?: RequestInit) => {
    server.log.push(path.split('?')[0].slice(5));
    if (path === '/api/weekly') return Response.json(boardOf(server.week, server.board));
    if (path === '/api/weekly/start') return Response.json(server.start());
    assert.equal((o!.body as ArrayBuffer).byteLength, 8);
    const [status, body] = server.run();
    return Response.json(body, { status });
  }) as typeof fetch;
});
afterEach(() => { mock.timers.reset(); globalThis.fetch = real; });
const host = async (over = {}) => {
  const h = weeklyRuns({ name: 'Me', toGuest: async () => {}, signUp() {}, ...over });
  await settle();
  return h;
};

test('whoever stands right above you is next, and your own best before them', () => {
  const on = weeklyOf(FIRST), b = boardOf(FIRST); // Flick: 16 24 31 33
  assert.deepEqual(nextUp(on, 0, b, 'Me'), { who: 'player', name: 'Cy', medal: 0, score: 13 });
  assert.deepEqual(nextUp(on, 14, b, 'Me'), { who: 'medal', name: '', medal: 1, score: 16 });
  assert.equal(nextUp(on, 18, b, 'Me')!.name, 'Bo', 'level with Bo is not past Bo');
  assert.equal(nextUp(on, 32, b, 'Me')!.medal, 4);
  assert.equal(nextUp(on, 33, b, 'Me'), null, 'nothing left to beat');
  const mine = boardOf(FIRST, { me: place({ score: 20 }), board: [row('Ada', 29), row('Me', 20), row('Bo', 18)] });
  assert.deepEqual(nextUp(on, 0, mine, 'Me'), { who: 'you', name: '', medal: 0, score: 20 });
  assert.equal(nextUp(on, 21, mine, 'Me')!.medal, 2);
  assert.equal(nextUp(on, 0, null, 'Me')!.medal, 1, 'no line to the server: the medals are here');
  // The course counts down: what can still be had, the quickest first.
  const course = weeklyOf(FIRST + 1), c = boardOf(FIRST + 1, { board: [row('Ada', 22.5), row('Bo', 40)] });
  assert.equal(course.id, 'course');
  assert.equal(nextUp(course, 5, c, 'Me')!.score, MEDALS.course[3]);
  assert.equal(nextUp(course, 22.1, c, 'Me')!.name, 'Ada');
  assert.equal(nextUp(course, 41, c, 'Me')!.medal, 1);
  assert.equal(nextUp(course, 49, c, 'Me'), null);
});

test('the board in the game has you in your place, also from far below', () => {
  const shown = (b: WeeklyBoard, name: string) => topLines(b, name).map((l) => `${l.place} ${l.name}${l.me ? '*' : ''}`);
  assert.deepEqual(shown(boardOf(0), ''), ['1 Ada', '2 Bo', '3 Cy']);
  assert.deepEqual(shown(boardOf(0), 'Bo'), ['1 Ada', '2 Bo*', '3 Cy']);
  assert.deepEqual(shown(boardOf(0, { me: place({ place: 1, guest: true }) }), ''), ['1 You*', '2 Ada', '3 Bo', '4 Cy']);
  assert.deepEqual(shown(boardOf(0, { me: place({ place: 4, guest: true }) }), ''), ['1 Ada', '2 Bo', '3 Cy', '4 You*']);
  const many = Array.from({ length: 100 }, (_, i) => row(`p${i + 1}`, 200 - i));
  assert.deepEqual(shown(boardOf(0, { board: many, me: place({ place: 131 }) }), 'Me').slice(8), ['9 p9', '131 Me*']);
  assert.deepEqual(shown(boardOf(0, { board: many }), 'p40').slice(8), ['9 p9', '40 p40*']);
});

test('while the server is busy or away it says "saving", and gives up only after half a minute', async () => {
  const h = await host();
  const on = h.is;
  h.started();
  h.begun(on, () => {});
  server.run = () => [503, { error: 'busy' }];
  h.ended(on, tape, run);
  await settle();
  assert.deepEqual(h.news, { is: 'saving' });
  await pass(2_000);
  await pass(5_000);
  assert.deepEqual(h.news, { is: 'saving' });
  server.run = () => [200, { best: true, paid: 40, me: place({ place: 2 }) }];
  await pass(10_000);
  assert.deepEqual(h.news, { is: 'saved', place: 2, of: 4, guest: false, paid: 40, over: false });

  h.started();
  assert.equal(h.news, null);
  h.begun(on, () => {});
  globalThis.fetch = (async () => { throw new TypeError('offline'); }) as typeof fetch;
  h.ended(on, tape, { ...run, score: 40 });
  for (const s of [2, 5, 10]) { await pass(s * 1000); assert.equal(h.news!.is, 'saving'); }
  await pass(20_000);
  for (const s of [2, 5, 10, 20]) await pass(s * 1000);
  assert.equal(h.news!.is, 'away');
});

test('the server was away as the try began: the run is held back as long as the ticket was late', async () => {
  const h = await host();
  let up = false;
  server.start = () => (up ? { ticket: 't' } : { error: 'rate_limited' });
  h.started();
  h.begun(h.is, () => {});
  await settle();
  await pass(2_000);
  up = true;
  await pass(5_000); // the ticket is seven seconds late
  await pass(33_000);
  h.ended(h.is, tape, run);
  await settle();
  await pass(6_900);
  assert.deepEqual([h.news!.is, server.log.includes('weekly/run')], ['saving', false]);
  await pass(200);
  assert.equal(h.news!.is, 'saved');
});

test('an answer for the last try says nothing in the middle of the next', async () => {
  const h = await host();
  h.started();
  h.begun(h.is, () => {});
  server.run = () => [503, { error: 'busy' }];
  h.ended(h.is, tape, run);
  await settle();
  h.started();
  server.run = () => [200, { best: true, paid: 0, me: place({}) }];
  await pass(2_000);
  assert.equal(h.news, null);
});

test('a new version: it says so from the start of the try, and Enter is a reload', async () => {
  const h = await host();
  server.start = () => ({ error: 'rules' });
  h.started();
  h.begun(h.is, () => {});
  await settle();
  assert.deepEqual(h.news, { is: 'old game', reload: true });
  h.ended(h.is, tape, run);
  h.started();
  await settle();
  assert.equal(h.news!.is, 'old game', 'and in every try after it');
  assert.ok(!server.log.includes('weekly/run'));
});

test('Monday in the middle of a try: it still counts for its week, the next try is the new one', async () => {
  const h = await host();
  const on = h.is;
  assert.equal(on.week, FIRST);
  h.started();
  h.begun(on, () => {});
  await settle();
  await pass(70_000);
  server.week = FIRST + 1;
  assert.equal(h.is.id, TURN[1], 'by the clock alone');
  h.ended(on, tape, run);
  await settle();
  assert.deepEqual(h.news, { is: 'saved', place: 2, of: 4, guest: false, paid: 0, over: true });
  h.started();
  assert.deepEqual(h.board, h.board.filter((l) => l.name !== 'Me'));
  await settle();
  assert.equal(h.best(on), null, 'last week is not on the board any more');
});

test('a clock that is wrong here: the server says which week it is', async () => {
  mock.timers.setTime(SUNDAY + 3 * 86_400_000);
  const right = SUNDAY;
  const was = globalThis.fetch;
  globalThis.fetch = (async (path: string, o?: RequestInit) => (path === '/api/weekly' ? Response.json({ ...boardOf(FIRST), now: right }) : was(path, o))) as typeof fetch;
  const h = await host();
  assert.equal(h.is.week, FIRST);
});

test('nobody yet: a guest is made when the first run is sent, not before', async () => {
  const log: string[] = [];
  const h = await host({ name: '', toGuest: async () => void log.push('guest'), signUp: () => void log.push('sign up') });
  h.started();
  h.begun(h.is, () => {});
  await settle();
  assert.deepEqual(log, []);
  server.run = () => (log.length ? [200, { best: true, paid: 0, me: place({ guest: true, place: 3 }) }] : [401, { error: 'nobody' }]);
  h.ended(h.is, tape, run);
  await settle();
  assert.deepEqual([log, h.news!.is, server.log.filter((l) => l === 'weekly/run').length], [['guest'], 'saved', 2]);
  h.enter();
  assert.deepEqual(log, ['guest', 'sign up']);
});

test('a run without a hit is not sent, and makes nobody a guest', async () => {
  const log: string[] = [];
  const h = await host({ name: '', toGuest: async () => void log.push('guest') });
  h.started();
  h.begun(h.is, () => {});
  h.ended(h.is, tape, { score: 0, t: 40, perHit: null });
  await settle();
  assert.deepEqual([h.news, log, server.log.includes('weekly/run')], [null, [], false]);
});

test('a run that is no better than your best is not sent', async () => {
  server.board = { me: place({ points: 99 * 100_000, place: 1 }) };
  const h = await host();
  h.started();
  h.begun(h.is, () => {});
  h.ended(h.is, tape, run);
  await settle();
  assert.deepEqual([h.news!.is, server.log.includes('weekly/run')], ['kept', false]);
});
