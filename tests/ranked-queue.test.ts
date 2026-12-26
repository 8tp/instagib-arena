// The ranked queue by its own clock: who meets whom, Ready, strikes, and every way it
// can come to nothing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { READY_MS, REMATCH_MS, RankedQueue, type Waiting } from '../server/ranked-queue';
import { RankedLine } from '../src/game/ranked-line';

const MIN = 60_000;

const POOL = ['containeryard', 'derrick', 'deepend', 'library'];
function table(random = () => 0) {
  const inbox = new Map<string, any[]>();
  const gone = new Set<string>();
  const started: { ids: string[]; conns: string[]; mapId: string; struck: string[]; counts: number; rematch?: true }[] = [];
  let counts: 1 | 0.5 | 0.25 | 0 = 1;
  let now = 1_000_000;
  const q = new RankedQueue({
    here: (w) => !gone.has(w.id),
    send: (w, m) => { inbox.set(w.id, [...(inbox.get(w.id) ?? []), m]); },
    opponent: (w) => ({ name: w.id.toUpperCase(), looks: {}, rating: w.rating === 1000 ? null : w.rating }),
    placement: (w) => (w.rating === 1000 ? { n: 2, of: 5 } : undefined),
    worth: () => ({ counts, day: '2026-01-01' }),
    maps: POOL,
    start: (m) => { started.push({ ids: m.players.map((p) => p.id), conns: m.players.map((p) => p.conn), mapId: m.mapId, struck: m.struck, counts: m.worth.counts, ...(m.rematch && { rematch: true as const }) }); },
  }, random);
  const join = (id: string, o: Partial<Waiting> = {}) => q.join({ id, conn: `${id}-1`, asks: true, maps: new Set(POOL), rating: 1000, ...o }, now);
  const last = (id: string, type: string) => inbox.get(id)?.findLast((m) => m.type === type);
  const wait = (ms: number) => { for (const end = now + ms; now < end;) { now = Math.min(end, now + 500); q.tick(now); } };
  const ready = (id: string, strike?: string, o: { conn?: string; maps?: string[] } = {}) => q.ready(id, o.conn ?? `${id}-1`, new Set(o.maps ?? POOL), last(id, 'ranked-found')?.id, strike);
  const again = (a: string, b: string) => { const [x, y] = [a, b].map((id) => ({ id, conn: `${id}-1`, asks: true, maps: new Set(POOL), rating: 1000 })); q.rematch(x, y, now); };
  return { q, inbox, gone, started, again, join, last, wait, ready, at: () => now, worth: (c: typeof counts) => { counts = c; } };
}

test('two meet, both say Ready, and a struck map is not played', () => {
  const t = table();
  t.join('a');
  assert.deepEqual(t.last('a', 'ranked-status'), { type: 'ranked-status', state: 'searching', since: t.at() });
  t.wait(2_000);
  assert.ok(!t.last('a', 'ranked-found'));
  t.join('b', { rating: 1100 });
  t.wait(500);
  const f = t.last('a', 'ranked-found');
  assert.deepEqual({ ...f, id: '' }, { type: 'ranked-found', id: '', until: t.at() + READY_MS, opponent: { name: 'B', looks: {}, rating: 1100 }, maps: POOL, counts: 1, placement: { n: 2, of: 5 } });
  const g = t.last('b', 'ranked-found');
  assert.equal(g.id, f.id);
  assert.equal(g.opponent.rating, null); // not placed yet: not said
  assert.ok(!('placement' in g));
  t.ready('a', 'containeryard');
  assert.deepEqual([t.last('a', 'ranked-ready'), t.last('b', 'ranked-ready')].map((m) => [m.you, m.they]), [[true, false], [false, true]]);
  assert.equal(t.started.length, 0);
  t.ready('b', 'derrick', { conn: 'b-2' }); // from another tab: that one plays
  assert.deepEqual(t.started, [{ ids: ['a', 'b'], conns: ['a-1', 'b-2'], mapId: 'deepend', struck: ['containeryard', 'derrick'], counts: 1 }]);
  assert.equal(t.q.size, 0);
  t.wait(20_000);
  assert.ok(!t.last('a', 'ranked-off'));
});

test('nobody presses: both are out. One does: they search on from their old place', () => {
  const t = table();
  t.join('a'); t.join('b');
  t.wait(500);
  const since = t.last('a', 'ranked-status').since;
  t.ready('a');
  t.wait(READY_MS);
  assert.ok(!t.last('b', 'ranked-off')); // a press in the last moment still counts
  t.wait(500);
  assert.deepEqual([t.last('a', 'ranked-off').reason, t.last('a', 'ranked-off').searching], ['they', true]);
  assert.deepEqual([t.last('b', 'ranked-off').reason, t.last('b', 'ranked-off').searching], ['you', false]);
  assert.deepEqual(t.last('b', 'ranked-status'), { type: 'ranked-status', state: 'idle', reason: 'not-ready', again: undefined }); // once costs nothing
  assert.deepEqual([t.q.has('a'), t.q.has('b'), t.last('a', 'ranked-status').since], [true, false, since]);
  // Ahead of somebody who came in between.
  t.join('c', { rating: 1000 }); t.join('d', { rating: 1000 });
  t.wait(500);
  assert.ok(t.last('a', 'ranked-found').id && t.q.has('d'));
  assert.equal(t.last('a', 'ranked-found').opponent.name, 'C');
  t.wait(READY_MS + 500);
  assert.deepEqual([t.q.has('a'), t.q.has('c')], [false, false]);
});

test('not ready twice in a row: half a minute out, until they have played', () => {
  const t = table();
  const miss = () => {
    t.join('sleepy');
    if (!t.q.has('awake')) t.join('awake');
    t.wait(500);
    t.ready('awake');
    t.wait(READY_MS + 500);
    return t.last('sleepy', 'ranked-status').again;
  };
  assert.equal(miss(), undefined);
  const again = miss();
  assert.equal(again, t.at() + 30_000);
  t.wait(10_000);
  t.inbox.set('sleepy', []);
  t.join('sleepy'); // too early: the same answer, and no place
  assert.deepEqual([t.q.has('sleepy'), t.inbox.get('sleepy')], [false, [{ type: 'ranked-status', state: 'idle', reason: 'not-ready', again }]]);
  assert.ok(t.q.has('awake')); // it costs the other one nothing
  t.wait(20_000);
  assert.ok(miss()! > again!); // in again; and once more the same
  t.wait(30_000);
  // Cancelling is not that, and doesn't wipe it out either.
  t.join('sleepy');
  t.wait(500);
  t.q.cancel('sleepy', t.at());
  assert.ok(!t.last('sleepy', 'ranked-status').again);
  // They play: it begins at nothing.
  t.join('sleepy');
  t.wait(500);
  t.ready('sleepy'); t.ready('awake');
  assert.equal(t.started.length, 1);
  assert.equal(miss(), undefined);
  // An hour later nobody remembers.
  t.wait(3_601_000);
  t.q.cancel('awake', t.at());
  assert.equal(miss(), undefined);
});

test('cancelling while found; an old answer does nothing', () => {
  const t = table();
  t.join('a'); t.join('b');
  t.wait(500);
  const old = t.last('a', 'ranked-found').id;
  t.q.cancel('b', t.at());
  assert.deepEqual([t.last('b', 'ranked-off').reason, t.last('b', 'ranked-status').state], ['you', 'idle']);
  assert.ok(!t.last('b', 'ranked-status').reason);
  assert.deepEqual([t.last('a', 'ranked-off').reason, t.q.has('a')], ['they', true]);
  t.join('c');
  t.wait(500);
  t.q.ready('a', 'a-1', new Set(POOL), old, undefined);
  t.ready('c');
  assert.equal(t.started.length, 0);
  t.ready('a');
  assert.equal(t.started.length, 1);
  // An account that is deleted gets no message; the other one does.
  t.join('x'); t.join('y');
  t.wait(500);
  const n = t.inbox.get('x')!.length;
  t.q.cancel('x', t.at(), true);
  assert.equal(t.inbox.get('x')!.length, n);
  assert.equal(t.last('y', 'ranked-off').reason, 'they');
});

test('a dropped line keeps its place for ten seconds, and is told where it stands', () => {
  const t = table();
  t.join('a');
  const since = t.at();
  t.wait(3_000);
  t.gone.add('a');
  t.join('b');
  t.wait(5_000);
  assert.ok(!t.last('b', 'ranked-found')); // nobody there to ask
  t.gone.delete('a');
  t.join('a', { conn: 'a-2' });
  assert.equal(t.last('a', 'ranked-status').since, since);
  t.wait(500);
  const f = t.last('a', 'ranked-found');
  assert.ok(f);
  t.ready('b');
  t.inbox.set('a', []); // reloaded meanwhile
  t.join('a', { conn: 'a-3' });
  assert.deepEqual([t.last('a', 'ranked-found').id, t.last('a', 'ranked-found').until, t.last('a', 'ranked-ready').they], [f.id, f.until, true]);
  t.ready('a', undefined, { conn: 'a-3' });
  assert.deepEqual(t.started[0].conns, ['a-3', 'b-1']);
  t.join('c');
  t.gone.add('c');
  t.wait(11_000);
  assert.equal(t.q.has('c'), false);
});

test('an older client is asked nothing and counts as ready', () => {
  const t = table();
  t.join('old', { asks: false }); t.join('new');
  t.wait(500);
  assert.ok(!t.last('old', 'ranked-found'));
  assert.deepEqual([t.last('new', 'ranked-ready').you, t.last('new', 'ranked-ready').they], [false, true]);
  t.wait(READY_MS + 500); // they don't press: the old one searches on and never knew
  assert.deepEqual(t.inbox.get('old')!.map((m) => m.type), ['ranked-status']);
  assert.ok(t.q.has('old'));
  t.join('new');
  t.wait(500);
  t.ready('new', 'containeryard');
  assert.equal(t.started.length, 1);
  t.join('o1', { asks: false }); t.join('o2', { asks: false });
  t.wait(500);
  assert.equal(t.started.length, 2); // two old ones: straight in, as always
  t.join('o3', { asks: false });
  t.gone.add('o3');
  t.wait(500);
  assert.equal(t.q.has('o3'), false);
});

test('maps: only what both have, and never none', () => {
  const t = table();
  t.join('a', { maps: new Set(['derrick', 'deepend']) }); t.join('b', { maps: new Set(['containeryard', 'deepend', 'derrick']) });
  t.wait(500);
  assert.deepEqual(t.last('a', 'ranked-found').maps, ['derrick', 'deepend']);
  t.ready('a', 'derrick'); t.ready('b', 'deepend');
  assert.deepEqual([t.started[0].mapId, t.started[0].struck], ['derrick', []]); // both gone: as if nobody had struck
  t.join('c', { maps: new Set(['derrick']) }); t.join('d', { maps: new Set(['library']) });
  t.wait(30_000);
  assert.ok(!t.last('c', 'ranked-found')); // nothing they could play
  t.q.cancel('c', t.at()); t.q.cancel('d', t.at());
  t.join('e'); t.join('f');
  t.wait(500);
  t.ready('e', 'causeway'); t.ready('f', 'containeryard', { maps: ['containeryard', 'library'] }); // no such map; and a page with fewer
  assert.deepEqual([t.started[1].mapId, t.started[1].struck], ['library', ['containeryard']]);
});

test('near ratings first, and anybody after a while', () => {
  const t = table();
  t.join('low', { rating: 900 }); t.join('high', { rating: 1900 });
  t.wait(5_000);
  assert.ok(!t.last('low', 'ranked-found'));
  t.join('near', { rating: 1000 });
  t.wait(500);
  assert.equal(t.last('low', 'ranked-found').opponent.name, 'NEAR');
  t.q.cancel('near', t.at()); // low is back in line: 1000 apart is fine after 12 s
  t.wait(5_000);
  assert.equal(t.last('high', 'ranked-off'), undefined);
  t.wait(2_000);
  assert.equal(t.last('high', 'ranked-found')?.opponent.name, 'LOW');
});

test('an unrated one says so, and asks for no placement', () => {
  const t = table();
  t.worth(0);
  t.join('a'); t.join('b');
  t.wait(500);
  const f = t.last('a', 'ranked-found');
  assert.equal(f.counts, 0);
  assert.ok(!('placement' in f));
  t.ready('a'); t.ready('b');
  assert.equal(t.started[0].counts, 0);
});

test('nobody else looking for three minutes: they are told, and when somebody comes', () => {
  const t = table();
  const status = (id: string) => t.inbox.get(id)!.filter((m) => m.type === 'ranked-status').map((m) => m.alone === true);
  t.join('a');
  t.wait(2 * MIN);
  assert.deepEqual(status('a'), [false]); // just started: it can't know yet
  t.wait(1.1 * MIN);
  assert.deepEqual(status('a'), [false, true]);
  assert.equal(t.last('a', 'ranked-status').since, 1_000_000);
  t.join('a', { conn: 'a-2' }); // a reload
  assert.equal(t.last('a', 'ranked-status').alone, true);
  t.wait(5 * MIN);
  assert.equal(status('a').length, 3); // once, not all the time
  // Too far apart to play yet: but not alone.
  t.join('far', { rating: 3000 });
  t.wait(500);
  assert.equal(t.last('a', 'ranked-status').alone, undefined);
  t.q.cancel('far', t.at());
  t.wait(2.9 * MIN);
  assert.equal(t.last('a', 'ranked-status').alone, undefined); // they were here a moment ago
  t.wait(0.2 * MIN);
  assert.equal(t.last('a', 'ranked-status').alone, true);
  // Somebody who comes when nobody has been here knows it at once; an older client isn't told.
  t.q.cancel('a', t.at());
  t.wait(4 * MIN);
  t.join('b');
  t.wait(500);
  assert.equal(t.last('b', 'ranked-status').alone, true);
  t.q.cancel('b', t.at());
  t.wait(4 * MIN);
  t.join('old', { asks: false });
  t.wait(5 * MIN);
  assert.deepEqual(status('old'), [false]);
});

test('a rematch: both say so within fifteen seconds, or nothing happens to anybody', () => {
  const t = table();
  t.again('a', 'b');
  const f = t.last('a', 'ranked-found');
  assert.deepEqual([f.rematch, f.until, t.last('b', 'ranked-found').id], [true, t.at() + REMATCH_MS, f.id]);
  t.ready('b', 'derrick');
  t.inbox.clear();
  t.q.tell('a'); // cut off as the match ended, and back: asked again, not "searching"
  assert.deepEqual(t.inbox.get('a')!.map((m) => [m.type, m.id, m.they]), [['ranked-found', f.id, undefined], ['ranked-ready', f.id, true]]);
  t.wait(REMATCH_MS - 500);
  t.ready('a');
  assert.deepEqual(t.started, [{ ids: ['a', 'b'], conns: ['a-1', 'b-1'], mapId: 'containeryard', struck: ['derrick'], counts: 1, rematch: true }]);

  // Only one does. Neither is in the queue afterwards, however often.
  for (let i = 0; i < 3; i++) {
    t.again('a', 'b');
    t.ready('a');
    t.inbox.clear();
    t.wait(REMATCH_MS + 500);
    assert.deepEqual([t.inbox.get('a')!.map((m) => [m.type, m.reason, m.searching]), t.inbox.get('b')!.map((m) => [m.type, m.reason, m.searching])], [[['ranked-off', 'they', false]], [['ranked-off', 'you', false]]]);
    assert.equal(t.q.size, 0);
  }
  t.join('b'); // and no wait for it
  assert.equal(t.last('b', 'ranked-status').state, 'searching');

  // Searching already: no question. Searching for somebody new: no, thanks.
  t.again('a', 'b');
  assert.deepEqual([t.q.has('a'), t.last('b', 'ranked-off').searching], [false, false]);
  t.again('a', 'c');
  t.join('c');
  assert.deepEqual([t.last('a', 'ranked-off').reason, t.q.has('a'), t.last('c', 'ranked-status').state], ['they', false, 'searching']);
  // Gone from the page.
  t.again('x', 'y');
  t.q.noRematch('x', t.at());
  assert.deepEqual([t.last('y', 'ranked-off').reason, t.q.has('x'), t.q.has('y')], ['they', false, false]);
  t.q.noRematch('c', t.at()); // is searching, and stays
  assert.ok(t.q.has('c'));
});

test('the page counts down by its own clock, and asks nothing before', () => {
  const line = new RankedLine();
  const said: string[] = [];
  line.asks = true;
  line.open((m) => { said.push(m.type); });
  line.join();
  const ahead = 60_000; // the server's clock
  line.hear({ type: 'ranked-status', state: 'idle', reason: 'not-ready', again: Date.now() + ahead + 30_000 } as object, ahead);
  assert.ok(Math.abs(line.now.again! - Date.now() - 30_000) < 100);
  assert.deepEqual([line.now.why, line.seeking], ['not-ready', false]);
  line.join();
  assert.deepEqual([said, line.seeking], [['ranked-queue'], false]);
  line.hear({ type: 'ranked-status', state: 'idle', reason: 'not-ready', again: Date.now() + ahead - 1 } as object, ahead);
  line.join();
  assert.deepEqual([said.length, line.now.again], [2, null]);
  line.hear({ type: 'ranked-status', state: 'searching', since: Date.now() + ahead, alone: true } as object, ahead);
  assert.equal(line.now.searching?.alone, true);
  line.hear({ type: 'ranked-status', state: 'searching', since: Date.now() + ahead } as object, ahead);
  assert.equal(line.now.searching?.alone, false);
});
