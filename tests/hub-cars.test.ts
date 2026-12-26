// The cars at the Drive-in: who may park where, what stands on them, what the Market says
// about it, asking at a car, and the cars as things one owns. By the Plaza's own clock and
// against the real Market. The same over the wire: hub-cars-wire.test.ts.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import type { HubClient, HubGame } from '../server/hub';
import type { HubCar, HubCarList, HubForSale, HubStall } from '../src/game/hub/protocol';
import { testEnv } from './helpers/server';

testEnv('hub-cars');
const { sqlite } = await import('../server/sqlite');
const economy = await import('../server/economy');
const market = await import('../server/market');
const trades = await import('../server/trades');
const { Hub } = await import('../server/hub');
const { CARS, DEFAULT_CAR } = await import('../src/game/hub/cars');
const { HUB_ASK, HUB_CARS, HUB_MAP } = await import('../src/game/hub/protocol');
const { ITEM_DEFS } = await import('../src/game/items/catalog');
const { mapById } = await import('../src/game/arena-map-data');
const { player, coins } = await import('./helpers/battle');

const map = mapById(HUB_MAP);
const real = map.hub;
const at = (x: number, z: number) => ({ x, y: 0, z, yaw: 0 });
// Five spots, ten meters apart. Everybody arrives far from all of them.
beforeEach(() => {
  mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.now() });
  map.hub = { stalls: [0, 1, 2, 3, 4].map((i) => at(i * 10, 50)), board: at(0, 9), statues: { weekly: at(0, 1), ranked: at(1, 1), kills: at(2, 1) }, course: null, secrets: [], residents: [], seats: [] };
});
afterEach(() => { mock.timers.reset(); map.hub = real; });
const wait = (ms: number) => { for (let left = ms; left > 0; left -= 62.5) mock.timers.tick(Math.min(62.5, left)); };

type C = HubClient & { got: any[] };
let made = 0;
function person(id = player()): C {
  return {
    id: `c${(made += 1)}`, hub: null, seat: 0, name: id || 'Guest', playerId: id, guest: !id, admin: false, verified: false, card: null,
    pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, renderPos: { x: 0, y: 0, z: 0, yaw: 0 }, rttMs: 0, lastActiveMs: 0, lastRecoverMs: 0, shotReadyMs: 0, got: [],
  };
}
function lot() {
  const clients = new Map<string, C>();
  const game: HubGame<C> = {
    clients, send: (c, m) => { c.got.push(structuredClone(m)); }, sendAll: (to, m) => { for (const c of to) c.got.push(structuredClone(m)); }, frame: () => {},
    profile: (c) => ({ id: c.id, seat: c.seat, name: c.name }), nameGuest: () => {}, dress: () => {}, changed: () => {},
    place: (c) => { c.pos = { x: 0, y: 0, z: 0 }; }, pose: (c) => { c.renderPos = { ...c.pos, yaw: c.yaw }; }, board: () => ({ online: clients.size, searching: 0, rooms: [] }),
  };
  const hub = new Hub<C>(game);
  const say = (c: C, type: string, more: object = {}): void => { hub.take(c, { type, ...more }, Date.now()); };
  const all = (c: C, type: string): any[] => c.got.filter((m) => m.type === type);
  const go = (c: C, place: number, off = 0): void => { c.pos = { x: place * 10 + off, y: 0, z: 50 }; };
  return {
    hub, say, all, go,
    last: (c: C, type: string) => all(c, type).at(-1),
    enter(c = person()) { clients.set(c.id, c); hub.enter(c, undefined, Date.now()); return c; },
    park(c: C, place: number, show?: string[]) { go(c, place); say(c, 'hub-park', { place, ...(show && { show }) }); },
    // What stands where, as somebody sees it who was there all along.
    cars(c: C): Map<number, HubCar> {
      const now = new Map<number, HubCar>();
      for (const m of all(c, 'hub-cars')) { for (const p of m.gone ?? []) now.delete(p); for (const car of m.cars) now.set(car.place, car); }
      return now;
    },
    stalls: (c: C) => all(c, 'hub-stalls').at(-1).stalls as HubStall[],
  };
}
const mint = (owner: string, def = 'hat.tophat'): string => economy.mintItem({ owner, def, origin: 'case' }).uid;
const sell = (owner: string, price: number, uid = mint(owner)): { id: number; uid: string } => {
  const r = market.listItem(owner, uid, price);
  assert.ok(r.ok, JSON.stringify(r));
  return { id: r.listing.id, uid };
};
const uids = (list: readonly HubForSale[]): string[] => list.map((t) => t.item.uid);
const EMPTY = () => sqlite.prepare("UPDATE instagib_market SET state = 'cancelled' WHERE state = 'active'").run();

test('parking: it is there for everybody at once, with the three dearest things on it', () => {
  EMPTY();
  const x = lot();
  const a = person();
  const [cheap, dear, mid, low] = [100, 900, 500, 70].map((p) => sell(a.playerId, p).uid);
  const [b, guest] = [x.enter(), x.enter(person(''))];
  x.enter(a);
  assert.deepEqual(x.last(b, 'hub-cars'), { type: 'hub-cars', cars: [] }, 'on arriving all of them: none');
  x.park(a, 1);
  const want = { place: 1, who: a.id, car: DEFAULT_CAR, sale: 4, at: Date.now() };
  for (const c of [a, b, guest]) {
    const { show, ...car } = x.cars(c).get(1)!;
    assert.deepEqual([car, uids(show)], [want, [dear, mid, cheap]]);
  }
  const thing = x.cars(b).get(1)!.show[0];
  assert.deepEqual([thing.price, thing.tier, typeof thing.id, 'seller' in thing], [900, economy.tierOf(economy.getItemRow(dear)!), 'number', false]);
  // Whoever comes later gets the same, and sees by `at` that it has been there a while.
  wait(60_000);
  const late = x.enter();
  assert.deepEqual(x.last(late, 'hub-cars').cars, [x.cars(b).get(1)]);
  assert.ok(uids(x.stalls(late)).includes(low), 'what does not stand on the car can stand on a free spot');
});

test('who may not: guests and beginners, too far, taken, too soon after the last time', () => {
  const x = lot();
  const [a, b, guest, young] = [x.enter(), x.enter(), x.enter(person('')), x.enter(person(player({ games: 3 })))];
  const no = (c: C) => x.all(c, 'hub-park-no').map((m) => m.why);
  x.park(guest, 0);
  x.park(young, 0);
  x.say(a, 'hub-park', { place: 0 }); // from where they came in
  x.go(a, 0, HUB_CARS.reach + HUB_CARS.slack + 0.1);
  x.say(a, 'hub-park', { place: 0 });
  assert.deepEqual([no(guest), no(young), no(a), x.cars(a).size], [['gate'], ['gate'], ['far', 'far'], 0]);
  x.go(a, 0, HUB_CARS.reach);
  x.say(a, 'hub-park', { place: 0 });
  x.park(b, 0);
  assert.deepEqual([x.cars(b).get(0)?.who, no(b)], [a.id, ['taken']]);
  x.park(a, 1);
  assert.deepEqual(no(a).at(-1), 'fast');
  for (const place of [-1, 5, 1.5, '1', null, undefined, NaN, 1e9]) x.say(b, 'hub-park', { place });
  assert.deepEqual([x.cars(a).size, no(b).length], [1, 1], 'nonsense gets no answer');
});

test('no spots on the map: no stalls, and nowhere to park', () => {
  sell(player(), 100);
  map.hub = { ...map.hub!, stalls: [] };
  const x = lot();
  const a = x.enter();
  x.say(a, 'hub-park', { place: 0 });
  assert.deepEqual([x.stalls(a), x.cars(a).size], [[], 0]);
});

test('one each: parking on another spot takes the car there; a spot is free again when it has gone', () => {
  EMPTY();
  const x = lot();
  const seller = player();
  for (let i = 0; i < 6; i++) sell(seller, 100 + i);
  const [a, b] = [x.enter(), x.enter()];
  assert.equal(x.stalls(b).length, 5);
  x.park(a, 0);
  assert.deepEqual(x.stalls(b).map((s) => s.place), [1, 2, 3, 4], 'nothing stands where the car is');
  wait(HUB_CARS.againMs);
  x.park(a, 3);
  const { cars, gone } = x.last(b, 'hub-cars');
  assert.deepEqual([cars.map((c: HubCar) => c.place), gone, x.cars(b).size], [[3], [0], 1]);
  x.park(b, 0);
  assert.equal(x.last(b, 'hub-park-no').why, 'taken', 'it is still driving off');
  wait(HUB_CARS.offMs + 100);
  assert.deepEqual(x.stalls(b).map((s) => s.place), [0, 1, 2, 4], 'then something from the Market stands there again');
  x.park(b, 0);
  assert.equal(x.cars(a).get(0)?.who, b.id);
  // Driving off, and leaving in any way.
  x.say(a, 'hub-unpark');
  assert.deepEqual(x.last(b, 'hub-cars'), { type: 'hub-cars', cars: [], gone: [3] });
  x.hub.leave(b);
  assert.deepEqual([x.last(a, 'hub-cars').gone, x.cars(a).size], [[0], 0]);
  x.say(a, 'hub-unpark'); // there is none
  x.say(b, 'hub-park', { place: 0 }); // not here any more
  assert.equal(x.cars(a).size, 0);
});

test('the owner picks three, in their order; the rest of the places fill up by price', () => {
  EMPTY();
  const x = lot();
  const [a, b] = [person(), x.enter()];
  const [p1, p2, p3, p4] = [100, 200, 300, 400].map((p) => sell(a.playerId, p).uid);
  const other = sell(b.playerId, 5_000).uid;
  const home = mint(a.playerId);
  x.enter(a);
  const show = () => uids(x.cars(b).get(2)!.show);
  x.park(a, 2, [p1, other, home]); // somebody else's, and one that isn't on sale
  assert.deepEqual(show(), [p1, p4, p3]);
  x.say(a, 'hub-show', { show: [p2, p1, p2] });
  wait(300);
  assert.deepEqual(show(), [p2, p1, p4]);
  x.say(a, 'hub-show', { show: [p3, p1, p2, p4] });
  wait(300);
  assert.deepEqual(show(), [p3, p1, p2], 'three, whichever car');
  // A new price: taken down and put up again. It keeps its place, and has another number.
  const was = x.cars(b).get(2)!.show[1];
  assert.ok(market.unlistItem(a.playerId, was.id).ok);
  sell(a.playerId, 150, p1);
  wait(600);
  const now = x.cars(b).get(2)!.show[1];
  assert.deepEqual([show(), now.price, now.id > was.id], [[p3, p1, p2], 150, true]);
  assert.deepEqual(market.buyListing(b.playerId, was.id), { ok: false, error: 'not_active' }, 'the old price is no way round');
  // Nonsense changes nothing, and nobody sets up somebody else's car.
  const n = x.all(b, 'hub-cars').length;
  for (const show of [null, 'x', 7, { 0: p4 }]) x.say(a, 'hub-show', { show });
  x.say(b, 'hub-show', { show: [p4] });
  wait(600);
  assert.equal(x.all(b, 'hub-cars').length, n);
});

test('sold: said before the thing is gone, to everybody; the coins only to the one who sold it', () => {
  EMPTY();
  const x = lot();
  const [a, c] = [person(), person()];
  const [hat, cap] = [sell(a.playerId, 400), sell(a.playerId, 300)];
  const stall = sell(player(), 200);
  const [seen, buyer] = [x.enter(), x.enter()];
  x.enter(a);
  x.enter(c);
  x.park(a, 1);
  x.park(c, 4); // nothing on sale: an empty car
  assert.deepEqual([x.cars(seen).get(4)!.show, x.cars(seen).get(4)!.sale], [[], 0]);
  wait(300);
  for (const o of [seen, buyer, a, c]) o.got.length = 0;
  assert.ok(market.buyListing(buyer.playerId, hat.id).ok);
  assert.deepEqual(seen.got.map((m) => m.type), ['hub-sold'], 'at once');
  const sold = seen.got[0];
  assert.deepEqual([sold.place, sold.thing.item.uid, sold.thing.price, sold.to, 'got' in sold], [1, hat.uid, 400, buyer.id, false]);
  assert.deepEqual([x.last(a, 'hub-sold').got, x.all(a, 'hub-sold').length, 'got' in x.last(buyer, 'hub-sold')], [360, 1, false]);
  wait(300);
  assert.deepEqual(seen.got.map((m) => m.type), ['hub-sold', 'hub-cars'], 'then the car without it, and only that car');
  assert.deepEqual([x.last(seen, 'hub-cars').cars.map((k: HubCar) => [k.place, k.sale, uids(k.show)])], [[[1, 1, [cap.uid]]]]);
  // From outside, and from a free spot: it just goes.
  assert.ok(market.buyListing(player(), stall.id).ok);
  const at2 = x.last(seen, 'hub-sold');
  assert.deepEqual([at2.thing.item.uid, 'to' in at2, typeof at2.place], [stall.uid, false, 'number']);
  // Taken down is not sold.
  assert.ok(market.unlistItem(a.playerId, cap.id).ok);
  wait(300);
  assert.deepEqual([x.all(seen, 'hub-sold').length, x.cars(seen).get(1)!.sale], [2, 0]);
});

test('sold out of the trunk: what stands nowhere comes from its owner\'s car', () => {
  EMPTY();
  const x = lot();
  const a = person();
  for (let i = 0; i < 12; i++) sell(a.playerId, 100 + i);
  const b = x.enter();
  x.enter(a);
  x.park(a, 1);
  x.go(b, 1);
  x.say(b, 'hub-car-look', { place: 1 });
  wait(300);
  const stands = [...uids(x.stalls(b)), ...uids(x.cars(b).get(1)!.show)];
  assert.equal(stands.length, 4 + 3);
  const hidden = (x.last(b, 'hub-car-list') as HubCarList).things.find((t) => !stands.includes(t.item.uid))!;
  assert.ok(market.buyListing(b.playerId, hidden.id).ok);
  assert.deepEqual([x.last(b, 'hub-sold').place, x.last(b, 'hub-sold').thing.id], [1, hidden.id]);
});

test('twenty changes a second: everybody hears of them four times', () => {
  EMPTY();
  const x = lot();
  const [a, b] = [person(), x.enter()];
  const own = [100, 200, 300, 400].map((p) => sell(a.playerId, p).uid);
  x.enter(a);
  x.park(a, 1);
  wait(1_000);
  b.got.length = 0;
  for (let i = 0; i < 40; i++) { x.say(a, 'hub-show', { show: [own[i % 4]] }); wait(50); }
  wait(300);
  const n = x.all(b, 'hub-cars').length;
  assert.ok(n >= 4 && n <= 9, `${n} in two seconds`);
  assert.equal(uids(x.cars(b).get(1)!.show)[0], own[39 % 4], 'and the last one counts');
});

test('a thing stands in one place: on a car or on a free spot', () => {
  EMPTY();
  const x = lot();
  const [a, b] = [x.enter(), x.enter()];
  const [p1, p2, p3, p4] = [100, 200, 300, 400].map((p) => sell(a.playerId, p).uid);
  wait(16_000);
  assert.deepEqual(uids(x.stalls(b)).sort(), [p1, p2, p3, p4].sort());
  x.park(a, 0);
  assert.deepEqual([uids(x.cars(b).get(0)!.show), uids(x.stalls(b))], [[p4, p3, p2], [p1]]);
  x.say(a, 'hub-show', { show: [p1] });
  wait(600);
  assert.deepEqual([uids(x.cars(b).get(0)!.show), uids(x.stalls(b))], [[p1, p4, p3], [p2]]);
});

test('the window at a car: everything on sale, again after every change, until it closes', () => {
  EMPTY();
  const x = lot();
  const a = person();
  const own = [100, 200, 300, 400, 500].map((p) => sell(a.playerId, p));
  const [b, guest] = [x.enter(), x.enter(person(''))];
  x.enter(a);
  assert.ok(market.buyListing(b.playerId, own[4].id).ok); // a sale from before: nobody's business
  x.park(a, 1, [own[0].uid]);
  const lists = (c: C): HubCarList[] => x.all(c, 'hub-car-list');
  x.say(b, 'hub-car-look', { place: 1 });
  wait(300);
  assert.equal(lists(b).length, 0, 'too far away');
  for (const c of [b, guest]) { x.go(c, 1, 2); x.say(c, 'hub-car-look', { place: 1 }); }
  wait(300);
  const { things, ...head } = lists(b)[0];
  assert.deepEqual([head, uids(things)], [{ type: 'hub-car-list', place: 1, who: a.id }, [own[0], own[3], own[2], own[1]].map((o) => o.uid)]);
  assert.deepEqual(lists(guest), lists(b), 'guests may look');
  assert.ok(!JSON.stringify([things, x.cars(b).get(1)]).includes(b.playerId), 'nothing about who bought what');
  wait(3_000);
  assert.equal(lists(b).length, 1, 'nothing new, nothing sent');
  // Something new, something that isn't on show, sold: it comes again.
  const more = sell(a.playerId, 70);
  wait(300);
  assert.equal(uids(lists(b)[1].things).at(-1), more.uid);
  assert.ok(market.buyListing(b.playerId, own[1].id).ok);
  wait(300);
  assert.equal(lists(b)[2].things.length, 4);
  // Closed; driven off; another car.
  x.say(guest, 'hub-car-look', { place: null });
  x.say(a, 'hub-unpark');
  sell(a.playerId, 60);
  wait(3_000);
  assert.deepEqual([lists(b).length, lists(guest).length], [3, 3]);
});

test('whatever goes past the Market is seen too: staff take a thing away', () => {
  EMPTY();
  const x = lot();
  const [a, b] = [person(), x.enter()];
  const [one, two] = [sell(a.playerId, 100), sell(a.playerId, 200)];
  x.enter(a);
  x.park(a, 1);
  assert.ok(economy.adminRevoke('staff', two.uid, 'test').ok);
  wait(2_300);
  assert.deepEqual([uids(x.cars(b).get(1)!.show), x.all(b, 'hub-sold').length], [[one.uid], 0]);
});

test('a trade can be asked for at the car, wherever its owner is', () => {
  const x = lot();
  const [a, b, c] = [x.enter(), x.enter(), x.enter()];
  x.park(a, 1);
  x.go(a, 4); // over at another one
  const no = (o: C) => x.last(o, 'hub-ask-no')?.why;
  x.go(b, 1, 2);
  x.say(b, 'hub-ask', { to: a.id });
  assert.equal(no(b), 'far', 'without saying where, it goes by the person');
  x.say(b, 'hub-ask', { to: a.id, place: 1 });
  const ask = x.last(a, 'hub-ask');
  assert.deepEqual([ask.place, ask.from.id], [1, b.id]);
  x.say(a, 'hub-answer', { id: ask.id, yes: true });
  assert.deepEqual([x.last(a, 'hub-trade').with.id, x.last(b, 'hub-trade').with.id, x.cars(c).has(1)], [b.id, a.id, true], 'and the car stays');
  // Busy, like everywhere; from afar; at a car that isn't theirs; no battle at a car.
  x.go(c, 1);
  x.say(c, 'hub-ask', { to: a.id, place: 1 });
  assert.equal(no(c), 'busy');
  x.say(b, 'hub-close', { id: x.last(b, 'hub-trade').id });
  x.go(c, 1, HUB_ASK.reach + HUB_ASK.slack + 1);
  x.say(c, 'hub-ask', { to: a.id, place: 1 });
  assert.equal(no(c), 'far');
  x.go(c, 1);
  x.say(c, 'hub-ask', { to: b.id, place: 1 });
  assert.equal(no(c), 'gone');
  x.say(c, 'hub-ask', { to: a.id, place: 1, kind: 'battle' });
  assert.equal(x.all(a, 'hub-ask').length, 1);
  x.say(a, 'hub-unpark');
  x.say(c, 'hub-ask', { to: a.id, place: 1 });
  assert.equal(no(c), 'gone', 'it has driven off');
});

test('a car is a thing one owns: from staff, bound whatever they tick, and worth nothing', () => {
  const [a, b] = [player(), player()];
  assert.deepEqual([CARS.length, new Set(CARS.map((c) => c.id)).size, ITEM_DEFS.filter((d) => d.slot === 'car').length], [6, 6, 6]);
  for (const d of ITEM_DEFS.filter((d) => d.slot === 'car')) {
    assert.deepEqual([d.tradable, d.inCases, d.id === DEFAULT_CAR], [false, false, !!d.default], d.id);
    assert.equal(economy.buyItem(a, d.id).ok, false, `${d.id} is not for sale`);
  }
  assert.equal(economy.carOf(a), DEFAULT_CAR);
  assert.deepEqual(economy.equipSlot(a, 'car', 'def:car.super'), { ok: false, error: 'not_owned' });
  assert.ok(economy.equipSlot(a, 'car', `def:${DEFAULT_CAR}`).ok);
  const given = economy.adminMint('staff', { player: a, def: 'car.monster', bound: false });
  assert.ok(given.ok);
  const [car] = given.items;
  assert.equal(car.tradable, false);
  assert.deepEqual(market.listItem(a, car.uid, 5_000), { ok: false, error: 'bound' });
  assert.equal(trades.tradeNow({ id: a, items: [car.uid], credits: 0 }, { id: b, items: [], credits: 0 }).ok, false);
  assert.deepEqual(economy.salvageItems(a, [car.uid]), { ok: false, error: 'not_salvageable', uid: car.uid });
  assert.deepEqual(economy.equipSlot(b, 'car', car.uid), { ok: false, error: 'not_owned' });
  assert.deepEqual(economy.equipSlot(a, 'hat', car.uid), { ok: false, error: 'slot_mismatch' });
  assert.ok(economy.equipSlot(a, 'car', car.uid).ok);
  assert.deepEqual([economy.carOf(a), economy.carOf(b), economy.looksFor(a).car, economy.loadoutsOf([a]).get(a)?.car], ['car.monster', DEFAULT_CAR, undefined, undefined], 'and in nobody\'s looks');
  assert.ok(economy.adminRevoke('staff', car.uid, 'test').ok);
  assert.equal(economy.carOf(a), DEFAULT_CAR);
});

test('another car in the Locker: the one that is parked changes, for everybody', () => {
  const x = lot();
  const [a, b] = [x.enter(), x.enter()];
  const [mine, his] = [a, b].map((c) => economy.mintItem({ owner: c.playerId, def: 'car.pickup', origin: 'admin' }).uid);
  x.park(a, 1);
  assert.equal(x.cars(b).get(1)!.car, DEFAULT_CAR);
  assert.equal(economy.equipSlot(a.playerId, 'car', his).ok, false);
  assert.ok(economy.equipSlot(a.playerId, 'car', mine).ok);
  x.hub.dressed(a.id); // after `loadout`, see instagib-game.ts
  wait(300);
  const { car, at: since } = x.cars(b).get(1)!;
  assert.deepEqual([car, since < Date.now() - 250], ['car.pickup', true], 'it doesn\'t roll in again');
});

test('ten different people: the same one twice counts once', () => {
  const [a, b, c] = [player(), player(), player()];
  assert.equal(market.soldTo(a), 0);
  for (const who of [b, b, c]) assert.ok(market.buyListing(who, sell(a, 70).id).ok);
  assert.deepEqual([market.soldTo(a), market.soldTo(b), market.soldTo('')], [2, 0, 0]);
});

test('a listener that fails can\'t stop a sale', () => {
  const [a, b] = [player(), player()];
  const said = mock.method(console, 'error', () => {});
  const off = market.onMarket(() => { throw new Error('test'); });
  const { id, uid } = sell(a, 100);
  assert.ok(market.buyListing(b, id).ok);
  off();
  said.mock.restore();
  assert.deepEqual([economy.getItemRow(uid)?.owner_id, coins(b), said.mock.callCount()], [b, 4_900, 2]);
});
