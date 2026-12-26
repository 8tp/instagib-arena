// The corner with the machines, as the others see it: seats, lights, wins, jackpots
// (docs/hub.md, "The corner"). Its own clock, no server, no games.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HubCorner, type CornerLast, type CornerPerson } from '../server/hub-corner';
import type { HubSeat } from '../src/game/hub/places';
import { HUB_CORNER, type HubCorner as News, type HubSitNo } from '../src/game/hub/protocol';

const SEATS: HubSeat[] = [['reels', 0], ['reels', 2], ['cards', 4], ['cards', 40]].map(([game, x]) => ({ game: game as string, x: x as number, y: 0, z: 0, yaw: 0 }));
const TICK = 62.5;

function corner(seats = SEATS) {
  const people = new Map<string, CornerPerson>();
  const news: Record<string, (News & { at: number })[]> = {};
  const no: HubSitNo[] = [];
  const gates = new Set<string>(), trading = new Set<string>(), nameless = new Set<string>(), names: Record<string, string> = {}, told: string[] = [], awake: string[] = [];
  const casino = { open: true, pots: { reels: 1000, cards: 500 } as Record<string, number>, asked: 0 };
  let now = 1_000_000;
  const c = new HubCorner({
    seats: () => seats,
    who: (conn) => people.get(conn) ?? null,
    find: (id) => [...people.values()].find((p) => p.id === id) ?? null,
    gate: (id) => !gates.has(id),
    trading: (conn) => trading.has(conn),
    send: (_conn, msg) => { no.push(msg); },
    all: (plaza, msg) => { (news[plaza] ??= []).push({ ...structuredClone(msg), at: now }); },
    sat: (conn, spot) => { people.get(conn)!.pos = { ...spot }; },
    told: (conn) => { told.push(conn); },
    awake: (conn) => { awake.push(conn); },
    named: (id) => (nameless.has(id) ? null : names[id] ?? id.slice(3).toUpperCase()),
  });
  c.run({ open: () => casino.open, pots: () => { casino.asked += 1; return casino.pots; } });
  return {
    c, no, gates, trading, nameless, names, told, awake, casino, people,
    enter(conn: string, id = `id-${conn}`, plaza = 'one') { people.set(conn, { conn, plaza, id, name: conn.toUpperCase(), pos: { x: 1, y: 0, z: 1 } }); return c.all(plaza); },
    sit(conn: string, seat: unknown) { c.sit(conn, seat, now); return no.at(-1)?.why; },
    stand: (conn: string) => c.stand(conn, now),
    leave(conn: string) { const p = people.get(conn)!; people.delete(conn); c.leave(conn, p.plaza, now); },
    tell: (id: string, seat: number, what: Parameters<HubCorner['tell']>[2], more = {}) => c.tell(id, seat, what, more, now),
    wait(ms: number) { for (let left = ms; left > 0; left -= TICK) { now += TICK; c.tick(now); } },
    news: (plaza = 'one') => news[plaza] ?? [],
    clear() { for (const k of Object.keys(news)) news[k] = []; },
    seats: (plaza = 'one') => (news[plaza] ?? []).flatMap((m) => m.seats ?? []),
    wins: (plaza = 'one') => (news[plaza] ?? []).flatMap((m) => m.wins ?? []),
    get now() { return now; },
  };
}

test('sitting down and getting up: one to a seat, everybody hears it at once', () => {
  const x = corner();
  assert.deepEqual(x.enter('ann'), { type: 'hub-corner', open: true, seats: [], pots: {}, last: [] });
  x.enter('bob');
  x.wait(TICK);
  assert.deepEqual(x.news()[0].pots, { reels: 1000, cards: 500 });
  x.sit('ann', 0);
  assert.deepEqual(x.seats(), [{ seat: 0, who: 'ann' }], 'without waiting for the next round');
  assert.deepEqual([x.c.sits('ann'), x.c.seat('id-ann'), x.c.seat('id-bob'), x.c.seat('')], [true, { seat: 0, game: 'reels' }, null, null]);
  assert.equal(x.sit('bob', 0), 'taken');
  assert.deepEqual((x.enter('cat') as News).seats, [{ seat: 0, who: 'ann' }], 'whoever comes in sees it');
  // From one seat to the one beside it.
  x.clear();
  x.sit('ann', 1);
  assert.deepEqual(x.seats(), [{ seat: 0, who: null }, { seat: 1, who: 'ann' }]);
  x.sit('bob', 0);
  x.stand('ann');
  x.stand('ann');
  x.leave('bob');
  assert.deepEqual(x.seats().slice(2), [{ seat: 0, who: 'bob' }, { seat: 1, who: null }, { seat: 0, who: null }]);
  assert.deepEqual(x.told, ['ann', 'ann', 'bob', 'ann'], 'busy, and not any more');
});

test('who can not sit down', () => {
  const x = corner();
  for (const p of ['ann', 'new', 'far', 'trader']) x.enter(p);
  x.enter('guest', '');
  x.gates.add('id-new');
  x.trading.add('trader');
  for (const [who, seat, why] of [['new', 0, 'gate'], ['guest', 0, 'gate'], ['trader', 0, 'busy'], ['far', 3, 'far']] as const) assert.equal(x.sit(who, seat), why, who);
  const n = x.no.length;
  for (const odd of [-1, 4, 0.5, NaN, '0', null, undefined, {}, [0], 'length', '__proto__']) x.sit('ann', odd);
  assert.deepEqual([x.no.length, x.c.sits('ann')], [n, false], 'odd ones: nothing at all');
  x.casino.open = false;
  assert.equal(x.sit('ann', 0), 'closed');
  assert.deepEqual(x.enter('late'), { type: 'hub-corner', open: false });
  x.casino.open = true;
  x.wait(2_100);
  assert.deepEqual(x.news().at(-1)!.open, true, 'whoever came while it was closed hears of it');
  // A map without seats, and a server without games.
  const none = corner([]);
  assert.deepEqual(none.enter('ann'), { type: 'hub-corner', open: false });
  none.wait(5_000);
  assert.deepEqual(none.news(), []);
  assert.equal(none.casino.asked, 0);
});

test('the light: on with the first round, off three seconds after the last, no flicker in between', () => {
  const x = corner();
  x.enter('ann');
  x.sit('ann', 0);
  x.wait(1_000);
  x.clear();
  for (let i = 0; i < 20; i++) { x.tell('id-ann', 0, 'play'); x.wait(250); x.tell('id-ann', 0, 'over'); x.wait(250); }
  assert.deepEqual(x.seats(), [{ seat: 0, who: 'ann', on: true }], 'twenty rounds, one message');
  assert.equal(x.awake.length, 40, 'whoever plays is awake');
  x.wait(HUB_CORNER.darkMs - 500);
  assert.equal(x.seats().length, 1);
  x.wait(1_000);
  assert.deepEqual(x.seats().at(-1), { seat: 0, who: 'ann' });
  // A long hand of cards: on as long as it lasts.
  x.tell('id-ann', 0, 'play');
  x.wait(60_000);
  assert.deepEqual(x.seats().at(-1), { seat: 0, who: 'ann', on: true });
  x.stand('ann');
  assert.deepEqual(x.seats().at(-1), { seat: 0, who: null });
  x.sit('ann', 0);
  assert.deepEqual(x.seats().at(-1), { seat: 0, who: 'ann' }, 'a new one begins dark');
});

test('a win is seen when the player sees it, a loss never; amounts only of the big ones', () => {
  const x = corner();
  x.enter('ann');
  x.enter('bob');
  x.sit('ann', 0);
  x.sit('bob', 2);
  x.wait(500);
  x.clear();
  x.tell('id-ann', 0, 'play');
  x.tell('id-ann', 0, 'good', { inMs: 2_000, coins: 120 });
  x.tell('id-bob', 2, 'play');
  x.tell('id-bob', 2, 'over', { inMs: 500, coins: -7777 });
  x.wait(1_900);
  assert.deepEqual(x.wins(), []);
  x.wait(400);
  assert.deepEqual(x.wins(), [{ seat: 0, who: 'ann', name: 'ANN', what: 'good' }]);
  // Played on before the reels stood still: then it is over for the others too.
  x.tell('id-ann', 0, 'play');
  x.tell('id-ann', 0, 'big', { inMs: 9_000, coins: 4_000 });
  x.wait(300);
  assert.equal(x.wins().length, 1);
  x.tell('id-ann', 0, 'play');
  x.wait(300);
  assert.deepEqual(x.wins().at(-1), { seat: 0, who: 'ann', name: 'ANN', what: 'big', coins: 4_000 });
  // Up before the end: the machine still shows it. Gone: it does not.
  x.tell('id-ann', 0, 'big', { inMs: 1_000, coins: 700 });
  x.stand('ann');
  x.wait(1_300);
  assert.equal(x.wins().at(-1)?.coins, 700);
  const n = x.wins().length;
  x.tell('id-bob', 2, 'jackpot', { inMs: 1_000, coins: 700 });
  x.leave('bob');
  x.wait(2_000);
  x.tell('id-bob', 2, 'jackpot');
  x.tell('nobody', 0, 'win');
  x.tell('id-ann', 99, 'win');
  x.tell('id-ann', NaN, 'win');
  x.wait(1_000);
  assert.equal(x.wins().length, n);
  assert.ok(!JSON.stringify(x.news()).includes('7777'), 'what somebody lost is in no message');
});

test('32 people playing as fast as they can: four messages a second, and the best of each', () => {
  const many = corner(Array.from({ length: 32 }, (_, i) => ({ game: i % 2 ? 'reels' : 'cards', x: i / 20, y: 0, z: 0, yaw: 0 })));
  for (let i = 0; i < 32; i++) { many.enter(`p${i}`); many.sit(`p${i}`, i); }
  many.wait(1_000);
  many.clear();
  for (let t = 0; t < 40; t++) {
    for (let i = 0; i < 32; i++) for (const what of ['play', 'win', 'play', 'big', 'play', 'win'] as const) many.tell(`id-p${i}`, i, what, { coins: 5 });
    many.wait(TICK);
  }
  const sent = many.news().filter((m) => m.wins);
  assert.ok(sent.length >= 9 && sent.length <= 11, `${sent.length} in 2.5 s`);
  assert.ok(sent.every((m) => m.wins!.length === 32 && m.wins!.every((w) => w.what === 'big')), 'one for each machine, the biggest');
  const longest = Math.max(...sent.map((m) => JSON.stringify(m).length));
  assert.ok(longest < 4_000, `${longest} bytes`);
});

test('the jackpots: seldom, only what is new; a won one falls when the lot has seen it', () => {
  const x = corner();
  x.enter('ann');
  x.enter('zoe', 'id-zoe', 'two'); // in the second Plaza, the same pots
  x.sit('ann', 0);
  x.wait(TICK);
  x.clear();
  const pots = (plaza = 'one') => x.news(plaza).flatMap((m) => (m.pots ? [m.pots] : []));
  for (let i = 0; i < 100; i++) { x.casino.pots = { ...x.casino.pots, reels: x.casino.pots.reels + 1 }; x.wait(100); }
  assert.ok(pots().length >= 5 && pots().length <= 7, `${pots().length} in ten seconds`);
  assert.ok(pots().every((p) => p.cards === undefined), 'only the one that has changed');
  assert.deepEqual(pots('two'), pots());
  x.wait(2_500);
  assert.equal(pots().at(-1)!.reels, 1_100);
  // Won, and the reels still turn for four seconds.
  x.casino.pots = { reels: 1_000, cards: 501 };
  x.tell('id-ann', 0, 'jackpot', { coins: 1_100, inMs: 4_000 });
  x.wait(3_800);
  assert.deepEqual([pots().at(-1), x.wins()], [{ cards: 501 }, []], 'the other one goes on, this one stands still');
  x.wait(500);
  assert.deepEqual([x.wins().at(-1)?.coins, x.wins('two').length], [1_100, 0]);
  assert.deepEqual(pots().at(-1), { reels: 1_000 }, 'at once');
  assert.ok((x.enter('cat') as News).pots!.reels === 1_000);
});

test('closed by the staff: everybody gets up, the shutter is down; and open again', () => {
  const x = corner();
  for (const p of ['ann', 'bob']) x.enter(p);
  x.sit('ann', 0);
  x.sit('bob', 1);
  x.tell('id-ann', 0, 'jackpot', { inMs: 5_000 });
  x.wait(TICK);
  x.clear();
  x.casino.open = false;
  x.wait(2_100);
  assert.equal(x.news().filter((m) => m.open === false).length, 1);
  assert.deepEqual([x.c.sits('ann'), x.c.sits('bob'), x.c.seat('id-ann')], [false, false, null]);
  assert.deepEqual(x.seats(), [{ seat: 0, who: null }, { seat: 1, who: null }]);
  x.wait(6_000);
  assert.deepEqual(x.wins(), []);
  x.casino.open = true;
  x.wait(2_100);
  assert.deepEqual([x.news().at(-1)!.open, x.news().at(-1)!.pots], [true, { reels: 1_000, cards: 500 }]);
  // Games that break don't take the Plaza with them.
  x.c.run({ open: () => { throw new Error('x'); }, pots: () => ({}) });
  assert.equal(x.sit('ann', 0), 'closed');
  x.wait(3_000);
});

test('the board at the gate: the last large wins of every lot, by the names people have now', () => {
  const x = corner();
  const boards = (plaza = 'one') => x.news(plaza).flatMap((m) => (m.last ? [m.last] : []));
  const before: CornerLast = { id: 'id-old', name: '', game: 'cards', coins: 2_000 };
  x.c.run({ open: () => x.casino.open, pots: () => x.casino.pots, last: () => [before, { ...before, id: 'id-gone' }] });
  x.nameless.add('id-gone');
  x.c.names();
  const OLD = { name: 'OLD', game: 'cards', coins: 2_000 };
  assert.deepEqual(x.enter('ann').last, [OLD], 'from before the server started, without ids');
  x.enter('bob', 'id-bob', 'two');
  x.wait(2_100);
  x.clear();
  // Large, or a jackpot; when the player sees it, and in the other lots too.
  x.tell('id-ann', 0, 'big', { coins: HUB_CORNER.lastFrom - 1 });
  x.tell('id-ann', 0, 'good', { coins: 9_000 });
  x.tell('id-ann', 0, 'over');
  x.tell('id-ann', 0, 'big', { coins: 1_500, inMs: 2_000 });
  x.wait(1_900);
  assert.deepEqual(boards(), []);
  x.wait(400);
  const ANN = { name: 'ANN', game: 'reels', coins: 1_500 };
  assert.deepEqual([boards(), boards('two')], [[[ANN, OLD]], [[ANN, OLD]]]);
  x.tell('id-bob', 2, 'jackpot', { coins: 300 });
  x.wait(400);
  assert.deepEqual(boards().at(-1)![0], { name: 'BOB', game: 'cards', coins: 300, jackpot: true });
  // Five of them, and nobody who does not want to be on it.
  x.nameless.add('id-ann');
  x.tell('id-ann', 0, 'big', { coins: 7_000 });
  x.wait(400);
  assert.equal(boards().at(-1)!.length, 3);
  x.names['id-old'] = 'Newer';
  x.clear();
  x.c.names();
  x.wait(400);
  assert.deepEqual(boards(), [[{ name: 'BOB', game: 'cards', coins: 300, jackpot: true }, { ...OLD, name: 'Newer' }]]);
  for (let i = 0; i < 9; i++) x.tell('id-bob', 2, 'big', { coins: 1_000 + i });
  x.wait(400);
  assert.deepEqual(boards().at(-1)!.map((w) => w.coins), [1_008, 1_007, 1_006, 1_005, 1_004]);
  // Closed: not a word. Open again: all of it.
  x.casino.open = false;
  x.wait(2_100);
  x.clear();
  assert.equal(x.enter('cat').last, undefined);
  x.names['id-bob'] = 'Bobby';
  x.c.names();
  x.wait(2_100);
  assert.deepEqual(boards(), []);
  x.casino.open = true;
  x.wait(2_100);
  assert.deepEqual(x.news().find((m) => m.open)!.last!.map((w) => w.name), Array(5).fill('Bobby'));
});
