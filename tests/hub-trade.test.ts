// The live trade in the Plaza: the rules, by its own clock and without a server, and every
// way to cheat somebody that we could think of. The same over the wire: hub.test.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HubServerMessage, HubTradeEnd, HubTradeNo, HubTradeState } from '../src/game/hub/protocol';
import type { Quality } from '../src/game/items/types';
import { testEnv } from './helpers/server';

testEnv('hub-trade');
const db = await import('../server/db');
const { sqlite } = await import('../server/sqlite');
const economy = await import('../server/economy');
const market = await import('../server/market');
const trades = await import('../server/trades');
const { forgetPartner, hubCounts } = await import('../server/hub-marks');
const { HubTrades, warnings } = await import('../server/hub-trade');
const { HUB_TRADE } = await import('../src/game/hub/protocol');

let made = 0;
const HOUR = 3_600_000;
function player(more: { credits?: number; xp?: number; games?: number; age?: number } = {}): string {
  const id = `p${(made += 1)}`;
  db.createUser({ id, username: `Trader${made}`, usernameLower: `trader${made}`, pwHash: '00'.repeat(64), pwSalt: 'test', email: null, createdAt: Date.now() - (more.age ?? 48 * HOUR) });
  sqlite.prepare('UPDATE instagib_stats SET total_xp = ?, total_games = ?, credits = ?, econ_v3 = 1 WHERE player_id = ?').run(more.xp ?? 100_000, more.games ?? 20, more.credits ?? 1_000, id);
  return id;
}
const thing = (owner: string, def = 'hat.tophat', quality: Quality[] = [], tradable = true): string => economy.mintItem({ owner, def, quality, origin: 'case', tradable }).uid;
const ownerOf = (uid: string) => economy.getItemRow(uid)?.owner_id;
const coins = (id: string) => economy.econState(id).credits;
const rows = () => sqlite.prepare("SELECT COUNT(*) FROM instagib_trades WHERE state = 'accepted'").pluck().get() as number;

// Two people at one table. `a` and `b` are accounts; their connections are called the same.
function table(a = player(), b = player(), blocked = () => false) {
  const got: Record<string, HubServerMessage[]> = { [a]: [], [b]: [] };
  const clock = { now: Date.now() };
  const swaps: number[] = [];
  const t = new HubTrades({ send: (c, m) => { (got[c] ??= []).push(structuredClone(m)); }, friends: () => false, blocked, busy: () => {}, swapped: (s) => { swaps.push(s.trade); } });
  const who = (id: string) => ({ conn: id, id, name: id, admin: false, verified: false, card: null });
  assert.ok(t.open(who(a), who(b), clock.now));
  const last = <T>(id: string, type: string) => got[id].filter((m) => m.type === type).at(-1) as T;
  const state = (id: string) => last<HubTradeState>(id, 'hub-trade');
  const say = (id: string, type: string, more: object = {}) => t.take(id, { type, id: state(a).id, ...more }, clock.now);
  return {
    a, b, t, got, clock, swaps, state, who,
    no: (id: string) => last<HubTradeNo | undefined>(id, 'hub-trade-no'),
    end: (id: string) => last<HubTradeEnd | undefined>(id, 'hub-trade-end'),
    offer: (id: string, items: string[], c = 0) => say(id, 'hub-offer', { items, coins: c }),
    ready: (id: string, no = state(id).no, on = true) => say(id, 'hub-ready', { no, on }),
    confirm: (id: string, no = state(id).no) => say(id, 'hub-confirm', { no }),
    say, wait: (ms: number) => { clock.now += ms; },
    lock() { this.wait(HUB_TRADE.waitMs); this.ready(a); this.ready(b); assert.ok(state(a).locked && state(b).locked, 'locked'); this.wait(HUB_TRADE.lookMs); },
  };
}

test('a trade from the first offer to the swap, with things and coins', () => {
  const x = table();
  const [hat, beam] = [thing(x.a), thing(x.b, 'hat.beanie')];
  x.offer(x.a, [hat], 50);
  x.offer(x.b, [beam]);
  assert.deepEqual([x.state(x.b).they.items.map((i) => i.uid), x.state(x.b).they.coins, x.state(x.b).you.items.map((i) => i.uid)], [[hat], 50, [beam]]);
  x.lock();
  assert.equal(x.state(x.a).no, 3);
  x.confirm(x.a);
  assert.equal(ownerOf(hat), x.a, 'one Confirm moves nothing');
  assert.ok(x.state(x.b).they.confirmed);
  x.confirm(x.b);
  assert.deepEqual([ownerOf(hat), ownerOf(beam), coins(x.a), coins(x.b)], [x.b, x.a, 950, 1050]);
  const end = x.end(x.a)!;
  assert.deepEqual([end.why, end.gave?.items.map((i) => i.uid), end.gave?.coins, end.got?.items.map((i) => i.uid), end.got?.coins, end.coins], ['done', [hat], 50, [beam], 0, 950]);
  assert.equal(x.t.has(x.a) || x.t.has(x.b), false);
  // On the Trades page and in the log, like any other.
  const [h] = trades.listTrades(x.a).history;
  assert.deepEqual([h.id, h.state, h.give.credits, h.give.items[0].uid, h.get.items[0].uid], [end.trade, 'accepted', 50, hat, beam]);
  assert.equal(sqlite.prepare("SELECT COUNT(*) FROM instagib_audit WHERE event = 'trade.accept' AND target_id = ?").pluck().get(x.a), 1);
  assert.equal(economy.itemHistory(hat)?.events.at(-1)?.kind, 'trade');
});

test('every change gives a new number, takes both Readys away and makes both wait', () => {
  const x = table();
  const hat = thing(x.a);
  x.offer(x.a, [hat]);
  x.wait(HUB_TRADE.waitMs);
  x.ready(x.b);
  assert.ok(x.state(x.a).they.ready);
  const { no } = x.state(x.b);
  x.offer(x.a, []); // out again in the last moment
  const s = x.state(x.b);
  assert.deepEqual([s.no, s.you.ready, s.they.ready, s.they.items.length, s.they.taken.map((i) => i.uid)], [no + 1, false, false, 0, [hat]]);
  assert.equal(s.readyFrom, x.clock.now + HUB_TRADE.waitMs);
  x.wait(HUB_TRADE.waitMs - 1);
  x.offer(x.b, [], 5);
  x.wait(HUB_TRADE.waitMs - 1);
  x.ready(x.b);
  assert.equal(x.no(x.b)?.why, 'early');
  x.wait(1);
  x.ready(x.b);
  assert.ok(x.state(x.b).you.ready);
  x.offer(x.a, [hat]);
  assert.deepEqual([x.state(x.b).they.fresh, x.state(x.b).they.taken], [[hat], []]);
  x.offer(x.a, [hat], 7);
  assert.deepEqual([x.state(x.b).they.fresh, x.state(x.b).they.coinsWere], [[], 0]);
});

test('coins that went down stay crossed out for the whole trade, with a warning, until as much is there again', () => {
  const x = table();
  const [hat, cap, rag] = [thing(x.a), thing(x.b, 'hat.beanie'), thing(x.a, 'hat.beanie')];
  const seen = () => { const s = x.state(x.b); return [s.they.coins, s.they.coinsTop, s.warn.filter((w) => w.kind === 'coins_down')]; };
  x.offer(x.b, [cap]);
  x.offer(x.a, [hat], 300);
  assert.deepEqual(seen(), [300, undefined, []]);
  x.offer(x.a, [hat], 200);
  x.offer(x.a, [hat, rag], 200); // and something worthless on top
  x.offer(x.a, [hat, rag], 250);
  x.offer(x.b, [cap], 1);
  x.offer(x.b, [cap]);
  const down = [{ kind: 'coins_down', was: 300, now: 250 }];
  assert.deepEqual(seen(), [250, 300, down]);
  assert.equal(x.state(x.a).you.coinsTop, 300, 'they see what the other one sees');
  assert.ok(x.state(x.a).warn.some((w) => w.kind === 'coins_down' && w.was === 1 && w.now === 0), 'one coin that came and went counts as well');
  x.lock();
  assert.deepEqual([x.state(x.b).locked, ...seen()], [true, 250, 300, down], 'on the last page');
  x.ready(x.a, undefined, false);
  x.offer(x.a, [hat, rag], 300);
  assert.deepEqual(seen(), [300, undefined, []]);
  x.offer(x.a, [hat, rag]);
  assert.deepEqual(seen(), [0, 300, [{ kind: 'coins_down', was: 300, now: 0 }]]);
  // Spent in another window: that is lower too.
  x.offer(x.a, [hat, rag], 400);
  sqlite.prepare('UPDATE instagib_stats SET credits = 90 WHERE player_id = ?').run(x.a);
  x.wait(1_000);
  x.t.tick(x.clock.now);
  assert.deepEqual(seen(), [90, 400, [{ kind: 'coins_down', was: 400, now: 90 }]]);
});

test('the shadow of a good thing can not be pushed away with worthless ones', () => {
  const x = table();
  const [gem, plain] = [thing(x.a, 'hat.tophat', ['unusual']), thing(x.a, 'hat.tophat')];
  const rags = Array.from({ length: 12 }, () => thing(x.a, 'hat.beanie'));
  x.offer(x.b, [thing(x.b)]);
  x.offer(x.a, [gem]);
  x.offer(x.a, []);
  for (const rag of rags) { x.offer(x.a, [rag]); x.offer(x.a, []); x.wait(1_000); }
  x.offer(x.a, [plain]);
  const { they, warn } = x.state(x.b);
  assert.deepEqual([they.taken.length, they.taken[0].uid], [HUB_TRADE.shadows, gem]);
  assert.deepEqual(warn.flatMap((w) => (w.kind === 'swapped' ? [w.was, w.uid] : [])), [gem, plain]);
  x.offer(x.a, [gem]);
  assert.ok(!x.state(x.b).they.taken.some((i) => i.uid === gem), 'back again: no shadow');
});

test('the same offer again is not a change', () => {
  const x = table();
  const hat = thing(x.a);
  x.offer(x.a, [hat]);
  x.wait(HUB_TRADE.waitMs);
  x.ready(x.b);
  x.offer(x.a, [hat]);
  assert.ok(x.state(x.b).you.ready);
});

test('nothing can be taken out once both are Ready', () => {
  const x = table();
  const [hat, cap] = [thing(x.a), thing(x.b, 'hat.beanie')];
  x.offer(x.a, [hat]);
  x.offer(x.b, [cap]);
  x.lock();
  const { no } = x.state(x.b);
  x.offer(x.a, []);
  assert.equal(x.no(x.a)?.why, 'locked');
  assert.deepEqual([x.state(x.b).no, x.state(x.b).they.items.length], [no, 1]);
  // Taking Ready back opens it again: a new number, and Confirm for the old one is nothing.
  x.confirm(x.b);
  x.ready(x.a, no, false);
  assert.deepEqual([x.state(x.b).locked, x.state(x.b).no, x.state(x.b).you.ready, x.state(x.b).you.confirmed], [false, no + 1, false, false]);
  x.offer(x.a, []);
  x.confirm(x.b, no);
  assert.equal(x.no(x.b)?.why, 'old');
  x.confirm(x.a, no);
  assert.equal(ownerOf(cap), x.b);
});

test('a change in the same moment as Confirm: the Confirm is for an offer that is gone', () => {
  const x = table();
  const [good, bad] = [thing(x.a, 'hat.tophat', ['unusual']), thing(x.a)];
  x.offer(x.a, [good]);
  x.offer(x.b, [], 500);
  x.lock();
  const seen = x.state(x.b).no;
  x.confirm(x.b, seen); // b is quick
  x.ready(x.a, seen, false);
  x.offer(x.a, [bad]);
  x.wait(HUB_TRADE.waitMs);
  x.ready(x.a);
  x.confirm(x.a);
  x.confirm(x.b, seen); // and presses again, still seeing the old page
  assert.equal(x.no(x.b)?.why, 'old');
  assert.deepEqual([ownerOf(good), ownerOf(bad), coins(x.b)], [x.a, x.a, 1000]);
  assert.deepEqual(x.state(x.b).warn.filter((w) => w.kind === 'swapped').map((w) => w.kind === 'swapped' && [w.uid, w.was]), [[bad, good]], 'and is told it is a lesser one');
});

test('an old number, a made-up number or none confirms nothing', () => {
  const x = table();
  const hat = thing(x.a);
  x.offer(x.a, [hat]);
  x.lock();
  for (const no of [0, 1, x.state(x.a).no + 1, NaN, '2', null, undefined, {}]) {
    x.say(x.a, 'hub-confirm', { no });
    x.wait(1000);
  }
  x.confirm(x.b);
  assert.equal(x.state(x.b).they.confirmed, false);
  assert.equal(ownerOf(hat), x.a);
});

test('Ready is for the offer on the screen, not for one that came after it', () => {
  const x = table();
  const hat = thing(x.a);
  x.offer(x.a, [hat]);
  const seen = x.state(x.b).no;
  x.offer(x.a, []);
  x.offer(x.a, [], 1);
  x.wait(HUB_TRADE.waitMs); // the wait is over, but b still has the hat on the screen
  x.ready(x.b, seen);
  assert.deepEqual([x.no(x.b)?.why, x.state(x.a).they.ready], ['old', false]);
});

test('Confirm does not count before the last page has been up for a second, and not twice', () => {
  const x = table();
  const hat = thing(x.a);
  x.offer(x.a, [hat]);
  x.wait(HUB_TRADE.waitMs);
  x.ready(x.a); x.ready(x.b);
  x.confirm(x.a);
  assert.equal(x.no(x.a)?.why, 'early');
  x.wait(HUB_TRADE.lookMs);
  const before = rows();
  x.confirm(x.a); x.confirm(x.a); x.confirm(x.a);
  assert.equal(rows(), before);
  x.confirm(x.b);
  x.confirm(x.b);
  x.confirm(x.a);
  assert.deepEqual([rows(), x.swaps.length, ownerOf(hat)], [before + 1, 1, x.b]);
});

test('sold on the market meanwhile: taken out, and nothing moves', () => {
  const x = table();
  const [hat, cap] = [thing(x.a), thing(x.b, 'hat.beanie')];
  x.offer(x.a, [hat]);
  x.offer(x.b, [cap]);
  x.lock();
  x.confirm(x.b);
  assert.ok(market.listItem(x.a, hat, 500).ok); // in another window
  x.confirm(x.a);
  assert.deepEqual([x.no(x.a)?.what, x.no(x.a)?.why, x.no(x.a)?.uid, x.no(x.a)?.whose, x.no(x.b)?.whose], ['swap', 'item_unavailable', hat, 'you', 'they']);
  assert.deepEqual([ownerOf(cap), x.state(x.b).locked, x.state(x.b).they.items.length, x.state(x.b).they.taken.map((i) => i.uid)], [x.b, false, 0, [hat]]);
  x.offer(x.a, [hat]);
  assert.equal(x.no(x.a)?.why, 'item_unavailable');
  // The other way about: noticed within a second, without anybody pressing anything.
  const y = table();
  const two = thing(y.a);
  y.offer(y.a, [two]);
  y.wait(HUB_TRADE.waitMs);
  y.ready(y.b);
  assert.ok(market.listItem(y.a, two, 500).ok);
  y.t.tick(y.clock.now);
  assert.deepEqual([y.state(y.b).you.ready, y.state(y.b).they.items.length], [false, 0]);
});

test('the same hat in two trades: the first one gets it', () => {
  const x = table();
  const hat = thing(x.a);
  // An offer on the Trades page, waiting for a third player.
  const third = player();
  const offer = trades.createOffer(x.a, { to: db.findUserById(third)!.username, giveItems: [hat], giveCredits: 0, getItems: [], getCredits: 100 });
  assert.ok(offer.ok);
  x.offer(x.a, [hat]);
  x.lock();
  x.confirm(x.a);
  assert.ok(trades.acceptTrade(third, offer.trade.id).ok); // in between
  x.confirm(x.b);
  assert.deepEqual([ownerOf(hat), x.no(x.b)?.why, coins(x.a), coins(x.b)], [third, 'item_unavailable', 1100, 1000]);
  // And the other way: swapped here first, the offer there is stale.
  const y = table();
  const cap = thing(y.a);
  const late = trades.createOffer(y.a, { to: db.findUserById(third)!.username, giveItems: [cap], giveCredits: 0, getItems: [], getCredits: 100 });
  assert.ok(late.ok);
  y.offer(y.a, [cap]);
  y.lock(); y.confirm(y.a); y.confirm(y.b);
  assert.deepEqual(trades.acceptTrade(third, late.trade.id), { ok: false, error: 'offer_stale', uid: cap });
  assert.equal(ownerOf(cap), y.b);
});

test('one trade each: nobody sits at two tables', () => {
  const x = table();
  assert.equal(x.t.open(x.who(x.a), x.who(player()), x.clock.now), false);
  assert.equal(x.t.open(x.who(player()), x.who(x.b), x.clock.now), false);
  const c = player();
  assert.equal(x.t.open(x.who(c), { ...x.who(c), conn: 'other window' }, x.clock.now), false, 'nor with oneself');
});

test("only one's own, unbound things and real coins go in", () => {
  const x = table();
  const [theirs, bound] = [thing(x.b), thing(x.a, 'hat.beanie', [], false)];
  const refused = (items: unknown, c: unknown, why: string) => {
    x.say(x.a, 'hub-offer', { items, coins: c });
    assert.equal(x.no(x.a)?.why, why, JSON.stringify([items, c]));
    x.wait(1000);
  };
  refused([theirs], 0, 'item_unavailable');
  refused(['made-up'], 0, 'item_unavailable');
  refused([bound], 0, 'item_bound');
  const mine = Array.from({ length: 9 }, () => thing(x.a));
  refused(mine, 0, 'too_many_items');
  refused([mine[0], mine[0]], 0, 'bad_request');
  for (const c of [-1, 0.5, NaN, Infinity, '50', null, undefined, 1e300]) refused([], c, c === 1e300 ? 'insufficient' : 'bad_request');
  refused([], 1001, 'insufficient');
  for (const items of [null, 'x', { length: 1 }, [1], [null], [['a']], ['']]) refused(items, 0, 'bad_request');
  assert.deepEqual([x.state(x.a).no, x.state(x.b).they.items.length, x.state(x.b).they.coins], [1, 0, 0]);
  x.ready(x.a);
  assert.equal(x.no(x.a)?.why, 'empty');
});

test('coins spent meanwhile are not promised twice', () => {
  const x = table();
  const hat = thing(x.b);
  x.offer(x.a, [], 900);
  x.offer(x.b, [hat]);
  x.lock();
  x.confirm(x.b);
  economy.addCredits(x.a, -500);
  x.confirm(x.a);
  assert.deepEqual([x.no(x.b)?.why, x.no(x.b)?.whose, coins(x.a), coins(x.b), ownerOf(hat)], ['insufficient', 'they', 500, 1000, x.b]);
});

test('5,000 coins a day, however many trades it takes', () => {
  const [a, b] = [player({ credits: 20_000 }), player()];
  const give = (n: number) => {
    const x = table(a, b);
    x.offer(a, [], n);
    if (x.no(a)) return x;
    x.lock(); x.confirm(a); x.confirm(b);
    return x;
  };
  assert.equal(give(3000).end(a)?.why, 'done');
  assert.equal(give(1500).end(a)?.why, 'done');
  const x = give(600);
  assert.deepEqual([x.no(a)?.why, x.state(a).coinsMax], ['daily_credits', 500]);
  // Two at once with other partners: allowed while neither is through, refused at the swap.
  const [c, d] = [player(), player()];
  const [y, z] = [table(a, c), table(a, d)];
  y.offer(a, [], 500); z.offer(a, [], 500);
  y.lock(); z.lock();
  y.confirm(a); z.confirm(a); y.confirm(c); z.confirm(d);
  assert.deepEqual([y.end(a)?.why, z.no(d)?.why, coins(a), coins(d)], ['done', 'daily_credits', 15_000, 1000]);
  // And split between the two halves it is one sum.
  const w = table(player({ credits: 9000 }), player({ credits: 9000 }));
  w.offer(w.a, [], 3000);
  w.offer(w.b, [], 2500);
  assert.equal(w.no(w.b)?.why, 'daily_credits');
});

test('twenty trades a day', () => {
  const [a, b] = [player({ credits: 5000 }), player()];
  const hat = thing(a);
  for (let i = 0; i < 20; i++) assert.ok(trades.tradeNow({ id: a, items: [], credits: 1 }, { id: b, items: [], credits: 0 }).ok);
  const x = table(a, player());
  x.offer(a, [hat]);
  x.wait(HUB_TRADE.waitMs);
  x.ready(x.a); x.ready(x.b);
  assert.deepEqual([x.no(a)?.why, x.no(a)?.whose, x.state(a).locked, x.state(a).you.ready], ['daily_trades', 'you', false, false]);
});

test('an account that may not trade yet does not, even if it got to the table', () => {
  for (const [more, why] of [[{ xp: 0 }, 'gate_level'], [{ games: 3 }, 'gate_matches'], [{ age: HOUR }, 'gate_age']] as const) {
    const x = table(player(), player(more));
    const hat = thing(x.a);
    x.offer(x.a, [hat]);
    x.wait(HUB_TRADE.waitMs);
    x.ready(x.a); x.ready(x.b);
    assert.deepEqual([x.no(x.b)?.why, x.no(x.b)?.whose, x.state(x.a).locked, ownerOf(hat)], [why, 'you', false, x.a]);
  }
});

test('leaving, closing, falling asleep, a block or a restart: it ends, and nothing changes hands', () => {
  const ways: [string, (x: ReturnType<typeof table>) => void, string, string][] = [
    ['closed', (x) => x.say(x.a, 'hub-close'), 'you', 'they'],
    ['left', (x) => x.t.end(x.a, 'left'), 'you', 'they'],
    ['match', (x) => x.t.end(x.a, 'match'), 'you', 'they'],
    ['blocked', (x) => x.t.blocked(x.b, x.a), 'server', 'server'],
    ['restart', (x) => x.t.endAll('restart'), 'server', 'server'],
    ['asleep', (x) => { x.wait(HUB_TRADE.asleepMs + 1); x.t.awake(x.b, x.clock.now); x.t.tick(x.clock.now); }, 'you', 'they'],
  ];
  for (const [why, how, toA, toB] of ways) {
    const x = table();
    const hat = thing(x.a);
    x.offer(x.a, [hat], 10);
    x.lock();
    x.confirm(x.b);
    how(x);
    assert.deepEqual([x.end(x.a)?.why, x.end(x.a)?.by, x.end(x.b)?.by], [why, toA, toB], why);
    x.confirm(x.a); // too late
    assert.deepEqual([ownerOf(hat), coins(x.a), coins(x.b), x.t.size], [x.a, 1000, 1000, 0], why);
  }
});

test('a block between the two Confirms stops the swap', () => {
  let blocked = false;
  const x = table(undefined, undefined, () => blocked);
  const hat = thing(x.a);
  x.offer(x.a, [hat]);
  x.lock();
  x.confirm(x.a);
  blocked = true;
  x.confirm(x.b);
  assert.deepEqual([x.end(x.b)?.why, ownerOf(hat)], ['blocked', x.a]);
});

test('all or nothing: a step that fails, loudly or quietly, takes the others back', () => {
  for (const how of ["ABORT, 'disk full'", 'IGNORE']) {
    const x = table();
    const [hat, cap] = [thing(x.a), thing(x.b, 'hat.beanie')];
    x.offer(x.a, [hat], 100);
    x.offer(x.b, [cap]);
    x.lock();
    x.confirm(x.a);
    const before = rows();
    sqlite.exec(`CREATE TRIGGER broken BEFORE UPDATE OF credits ON instagib_stats WHEN OLD.player_id = '${x.b}' BEGIN SELECT RAISE(${how}); END`);
    const error = console.error;
    console.error = () => {};
    try { x.confirm(x.b); } finally { sqlite.exec('DROP TRIGGER broken'); console.error = error; }
    assert.equal(x.no(x.a)?.why, 'failed', how);
    assert.deepEqual([ownerOf(hat), ownerOf(cap), coins(x.a), coins(x.b), rows(), economy.itemHistory(hat)?.events.some((e) => e.kind === 'trade')], [x.a, x.b, 1000, 1000, before, false], how);
    assert.equal(hubCounts(x.a).partners, 0);
    assert.equal(x.state(x.a).locked, false);
  }
});

test('a hundred messages a second: most are dropped, the trade stands', () => {
  const x = table();
  const [hat, cap] = [thing(x.a), thing(x.a, 'hat.beanie')];
  const second = Math.ceil(x.clock.now / 1000) * 1000;
  x.clock.now = second;
  const sent = x.got[x.b].length;
  for (let i = 0; i < 100; i++) x.offer(x.a, i % 2 ? [hat] : [cap]);
  assert.ok(x.got[x.b].length - sent <= 10, `${x.got[x.b].length - sent} went to the other one`);
  assert.equal(x.got[x.a].filter((m) => m.type === 'hub-trade-no').length, 1, 'told once');
  assert.equal(x.no(x.a)?.why, 'too_fast');
  x.wait(1000);
  x.offer(x.a, [hat, cap]);
  assert.equal(x.state(x.b).they.items.length, 2);
  for (let i = 0; i < 50; i++) x.say(x.a, 'hub-say', { phrase: 'deal' });
  assert.equal(x.got[x.b].filter((m) => m.type === 'hub-trade-say').length, 1);
  x.say(x.a, 'hub-close'); // that works all the same
  assert.equal(x.end(x.b)?.why, 'closed');
});

test('messages for another trade, of another kind, or from nobody do nothing', () => {
  const x = table();
  const hat = thing(x.a);
  for (const m of [{ type: 'hub-offer', id: 99, items: [hat], coins: 0 }, { type: 'hub-nonsense', id: 1 }, { type: 'hub-offer' }, { type: 'hub-ready', id: 1 }, { type: 'hub-say', id: 1, phrase: '<b>' }, { type: 'hub-wish', id: 1, uid: 5 }]) x.t.take(x.a, m, x.clock.now);
  x.t.take('stranger', { type: 'hub-offer', id: 1, items: [hat], coins: 0 }, x.clock.now);
  assert.equal(x.state(x.b).no, 1);
});

test("a wish blinks on the other side and changes nothing", () => {
  const x = table();
  const [hat, cap] = [thing(x.b), thing(x.b, 'hat.beanie')];
  x.wait(HUB_TRADE.waitMs);
  x.offer(x.a, [], 5);
  const { no } = x.state(x.a);
  x.say(x.a, 'hub-wish', { uid: hat, on: true });
  x.say(x.a, 'hub-wish', { uid: cap, on: true });
  x.say(x.a, 'hub-wish', { uid: cap, on: false });
  x.say(x.a, 'hub-wish', { uid: thing(x.a), on: true }); // not theirs
  assert.deepEqual([x.state(x.b).you.wished, x.state(x.a).they.wished, x.state(x.a).no], [[hat], [hat], no]);
  x.offer(x.b, [hat]);
  assert.deepEqual(x.state(x.b).you.wished, []);
});

test('warnings: nothing back, far too much, a lesser one put in instead', () => {
  const wire = (def: string, quality: Quality[] = []) => economy.toWire(economy.getItemRow(thing('p1', def, quality))!);
  const [plain, unusual] = [wire('hat.tophat'), wire('hat.tophat', ['unusual'])];
  const kinds = (...a: Parameters<typeof warnings>) => warnings(...a).map((w) => w.kind);
  assert.deepEqual(kinds({ items: [plain], coins: 0 }, { items: [], coins: 0, taken: [] }), ['nothing']);
  assert.deepEqual(kinds({ items: [], coins: 0 }, { items: [plain], coins: 0, taken: [] }), [], 'a present for you is no trouble');
  assert.deepEqual(kinds({ items: [unusual], coins: 0 }, { items: [], coins: 1, taken: [] }), ['much_more']);
  assert.deepEqual(kinds({ items: [plain], coins: 0 }, { items: [plain], coins: 0, taken: [unusual] }), ['swapped']);
  assert.deepEqual(kinds({ items: [plain], coins: 0 }, { items: [unusual], coins: 0, taken: [plain] }), [], 'a better one instead is fine');
});

test('what counts: different partners, and never the same thing back', () => {
  const [a, b, c] = [player(), player(), player()];
  const [hat, cap, gem] = [thing(a), thing(b, 'hat.beanie'), thing(a, 'hat.beanie')];
  const swap = (x: string, items: string[], n: number, y: string, back: string[] = [], m = 0) => assert.ok(trades.tradeNow({ id: x, items, credits: n }, { id: y, items: back, credits: m }).ok);
  const counts = (id: string) => { const { partners, mixed, presents } = hubCounts(id); return [partners, mixed, presents]; };
  swap(a, [], 10, b); // coins alone
  assert.deepEqual([counts(a), counts(b)], [[0, 0, 0], [0, 0, 0]]);
  swap(a, [hat], 0, b);
  assert.deepEqual([counts(a), counts(b)], [[1, 0, 1], [1, 0, 0]]);
  swap(b, [hat], 0, a); // back again: no present
  swap(a, [hat], 0, b);
  assert.deepEqual([counts(a), counts(b)], [[1, 0, 1], [1, 0, 0]]);
  swap(a, [gem], 5, b, [cap]);
  swap(b, [hat], 5, a, [cap]); // both have been there
  assert.deepEqual([counts(a), counts(b)], [[1, 1, 1], [1, 1, 0]]);
  swap(a, [hat], 0, c);
  assert.deepEqual([counts(a), counts(c)], [[2, 1, 2], [1, 0, 0]]);
});

test('an account is deleted: the other one keeps the count, not who it was', () => {
  const [a, b] = [player(), player()];
  assert.ok(trades.tradeNow({ id: a, items: [thing(a)], credits: 0 }, { id: b, items: [], credits: 0 }).ok);
  forgetPartner(b);
  assert.deepEqual([hubCounts(a).partners, hubCounts(a).presents], [1, 1]);
  assert.equal(sqlite.prepare('SELECT COUNT(*) FROM instagib_hub_partners WHERE partner_id = ?').pluck().get(b), 0);
});
