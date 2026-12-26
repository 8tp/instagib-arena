// A car at the Drive-in through the real game server: parked over the socket, bought from
// over HTTP, changed in the Locker, and gone with its owner. The rules: hub-cars.test.ts.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';
import { WebSocketServer } from 'ws';
import type { HubCar } from '../src/game/hub/protocol';
import { testEnv, until, type TestServer } from './helpers/server';

testEnv('hub-cars-wire');
const { attachInstagibWs } = await import('../server/instagib-game');
const { economyRouter } = await import('../server/economy-routes');
const { deleteSession } = await import('../server/db');
const economy = await import('../server/economy');
const market = await import('../server/market');
const { mapById } = await import('../src/game/arena-map-data');
const { DEFAULT_CAR } = await import('../src/game/hub/cars');
const { HUB_MAP } = await import('../src/game/hub/protocol');
const { coinsOf, cookies, enter, meet, next, ownerOf, post, thing, trader } = await import('./helpers/hub');

const spots = [{ x: 0, y: 0, z: 0, yaw: 0 }, { x: 0, y: -90, z: 0, yaw: 0 }]; // the first goes to where Ann stands
const map = mapById(HUB_MAP);
const S = spots[1];
map.hub = { stalls: spots, secrets: [], residents: [], board: S, seats: [], statues: { weekly: S, ranked: S, kills: S }, course: null };

let server: TestServer;
let game: ReturnType<typeof attachInstagibWs>;
const http = createServer(express().use(cookieParser(), express.json()).use('/api', economyRouter));
before(async () => {
  game = attachInstagibWs(new WebSocketServer({ server: http }));
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  const { port } = http.address() as AddressInfo;
  server = { ws: `ws://127.0.0.1:${port}`, http: `http://127.0.0.1:${port}` } as TestServer;
});
after(() => { game.close(); http.closeAllConnections(); http.close(); setTimeout(() => process.exit(), 200).unref(); });

test('parked, looked at, bought from, another car, and gone with its owner', { timeout: 30_000 }, async () => {
  const [ann, bob] = [await trader(), await trader()];
  const [hat, cap] = [thing(ann), thing(ann, 'hat.beanie')];
  // Not over HTTP: here all of them are on one network, and there the Market lets nobody deal (addresses.test.ts).
  for (const [uid, price] of [[hat, 400], [cap, 300]] as const) assert.ok(market.listItem(ann, uid, price).ok);
  const [a, b, guest] = [await enter(server, ann), await enter(server, bob), await enter(server)];
  assert.deepEqual(a.last('hub-cars'), { type: 'hub-cars', cars: [] });
  Object.assign(spots[0], a.at);
  a.send({ type: 'hub-park', place: 0, show: [cap] });
  const seen = await next<{ cars: HubCar[] }>(guest, 'hub-cars', (m) => m.cars.length === 1);
  const [car] = seen.cars;
  assert.deepEqual([car.who, car.car, car.sale, car.show.map((t) => t.item.uid)], [a.id, DEFAULT_CAR, 2, [cap, hat]]);
  assert.ok(Math.abs(Date.now() - car.at) < 1_000);
  assert.equal(JSON.stringify(car).includes(ann), false, 'no account in it');

  // Bob walks over, looks, and buys what he was shown for the price he was shown.
  await meet(a, b);
  b.send({ type: 'hub-car-look', place: 0 });
  const list = await next(b, 'hub-car-list');
  const mine = car.show[1];
  assert.deepEqual(list.things[1], mine);
  const buy = (who: string, id: number) => post(server, who, 'market/buy', { id });
  const r = await buy(bob, mine.id);
  assert.equal(r.status, 200, await r.text());
  const [at, bt, gt] = [await next(a, 'hub-sold'), await next(b, 'hub-sold'), await next(guest, 'hub-sold')];
  assert.deepEqual([at.got, 'got' in bt, 'got' in gt, bt.to, gt.to, gt.place, gt.thing.item.uid], [360, false, false, b.id, b.id, 0, hat]);
  assert.deepEqual([ownerOf(hat), coinsOf(ann), coinsOf(bob)], [bob, 1000 - market.listingFee(400) - market.listingFee(300) + 360 + 10, 600]);
  await next(a, 'achievement', (m) => m.ids.includes('lot_sale')); // the 10
  await next(guest, 'hub-cars', (m) => m.cars[0]?.sale === 1);
  await next(b, 'hub-car-list', (m) => m.things.length === 1);
  assert.equal((await buy(bob, mine.id)).status, 400, 'sold is sold');

  // Another car, as the Locker does it: equipped, then said on this connection.
  const given = economy.adminMint('staff', { player: ann, def: 'car.super' });
  assert.ok(given.ok);
  const eq = await post(server, ann, 'inventory/equip', { slot: 'car', uid: given.items[0].uid });
  assert.equal(eq.status, 200);
  const worn = Object.values((await eq.json()).equipped);
  a.send({ type: 'loadout', uids: worn });
  await next(guest, 'hub-cars', (m) => m.cars[0]?.car === 'car.super');
  assert.ok(!guest.messages.some((m) => m.type === 'hub-meta' && JSON.stringify(m).includes('car.super')), 'and in nobody\'s looks');

  // Signed out: she is gone, and so is the car. What was on sale still is.
  deleteSession(cookies[ann]);
  await next(guest, 'hub-cars', (m) => m.gone?.[0] === 0);
  await until('gone', () => a.ws.readyState === a.ws.CLOSED);
  assert.deepEqual(market.saleOf(ann).map((l) => l.item.uid), [cap]);
  for (const c of [b, guest]) c.ws.close();
});
