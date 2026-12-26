// The Plaza over the wire: in and out, what one sees there, and asking for a trade.
// Trades over the wire: hub-wire.test.ts. The trade's own rules: hub-trade.test.ts.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { HubPerson, HubRoom } from '../src/game/hub/protocol';
import { decodeState, toView } from '../src/game/netcodec';
import { createRoom, pause, rawClient, startServer, testEnv, until, type RawClient, type TestServer } from './helpers/server';

testEnv('hub');
const { sqlite } = await import('../server/sqlite');
const { HUB } = await import('../src/game/hub/protocol');
const trades = await import('../server/trades');
const { cookies, enter, everybodyOut, meet, nameOf, next, post, stand, thing, trader } = await import('./helpers/hub');
let server: TestServer;
before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

test('in: like a room, with everybody in it, and nothing of a match', { timeout: 20_000 }, async () => {
  const ann = await enter(server, await trader());
  const j = ann.last('joined');
  assert.deepEqual([j.mode, j.mapId, j.state, j.fragLimit, j.hub.up, j.hub.down, j.hub.requests, j.hub.gate], ['hub', 'plaza', 'active', 0, HUB.up, HUB.down, 'everyone', { ok: true }]);
  const guest = await enter(server);
  assert.deepEqual(guest.last('joined').hub.gate, { ok: false, reason: 'guest' });
  const [me] = (await next<{ players: HubPerson[] }>(ann, 'hub-meta', (m) => m.players[0].id === guest.id)).players;
  assert.deepEqual([me.name, me.guest, me.trades, me.busy], ['Guest 1', true, undefined, undefined]);
  assert.equal(guest.last('meta').players.length, 2);
  assert.equal(guest.last('meta').players.find((p: HubPerson) => p.id === ann.id).trades, true);
  assert.equal(new Set(guest.last('meta').players.map((p: HubPerson) => p.seat)).size, 2);

  // Chat, a taunt and a rail reach the others; the rail hurts nobody.
  guest.send({ type: 'chat', text: 'hello there' });
  assert.equal((await next(ann, 'chat')).text, 'hello there');
  guest.send({ type: 'taunt' });
  assert.equal((await next(ann, 'taunt')).id, guest.id);
  const s = guest.last('joined').spawn;
  for (let i = 0; i < 5; i++) guest.send({ type: 'shoot', ox: s.x, oy: s.y + 1.6, oz: s.z, dx: 0, dy: 0, dz: -1, maxDist: 10 });
  await next(ann, 'beam', (m) => m.id === guest.id && Math.abs(m.ez - (s.z - 10)) < 1e-6);
  await pause(100);
  assert.equal(ann.messages.filter((m) => m.type === 'beam').length, 1, 'the reload counts here too');
  assert.equal(ann.messages.some((m) => ['kill', 'vote-start', 'match', 'tally', 'progression'].includes(m.type)), false);

  // The menu says how many are here, and the server's list of rooms knows nothing of it.
  const menu = await rawClient(server);
  menu.send({ type: 'list' });
  assert.equal((await next(menu, 'presence')).hub, 2);
  assert.deepEqual((await next(menu, 'rooms')).rooms, []);
  menu.ws.close();
  guest.send({ type: 'leave' });
  assert.equal((await next(ann, 'peer-left')).clientId, guest.id);
  await everybodyOut(server);
});

test('32 people, then a second one; friends land in the same one', { timeout: 30_000 }, async () => {
  const [ann, bob, cat] = [await trader(), await trader(), await trader()];
  for (const [x, y] of [[ann, bob], [bob, ann]]) sqlite.prepare("INSERT INTO instagib_friends VALUES (?, ?, 'friend', 0)").run(x, y);
  const first = await enter(server, ann);
  const guests = await Promise.all(Array.from({ length: HUB.people - 1 }, () => enter(server)));
  assert.deepEqual([...new Set(guests.map((g) => g.last('joined').roomId))], [first.last('joined').roomId]);
  assert.equal(new Set(guests[22].last('meta').players.map((p: HubPerson) => p.seat)).size, guests[22].last('meta').players.length);
  const c = await enter(server, cat);
  assert.notEqual(c.last('joined').roomId, first.last('joined').roomId, 'the first is full');
  const d = await enter(server);
  assert.equal(d.last('joined').roomId, c.last('joined').roomId);
  guests[0].send({ type: 'leave' });
  await next(first, 'peer-left');
  const b = await enter(server, bob, { with: nameOf(ann) });
  assert.equal(b.last('joined').roomId, first.last('joined').roomId, 'where the friend is');
  // The two Plazas don't hear each other.
  c.send({ type: 'chat', text: 'only over here' });
  await next(d, 'chat');
  assert.equal(first.messages.some((m) => m.type === 'chat'), false);
  c.send({ type: 'hub-ask', to: first.id });
  assert.equal((await next(c, 'hub-ask-no')).why, 'gone');
  await everybodyOut(server);
});

test('frames: often while somebody moves, seldom when nobody does', { timeout: 20_000 }, async () => {
  const [a, b] = [await enter(server), await enter(server)];
  const frames: { x: number; n: number }[] = [];
  const seats = new Map<number, string>(b.last('meta').players.map((p: HubPerson) => [p.seat, p.id]));
  b.ws.on('message', (raw, binary) => {
    const f = binary ? decodeState(toView(raw as Buffer), seats) : null;
    if (f) frames.push({ x: f.players.find((p) => p.id === a.id)?.x ?? NaN, n: f.players.length });
  });
  a.send({ type: 'hello', maps: ['plaza'], seats: true });
  await pause(700);
  frames.length = 0;
  await pause(2_000);
  assert.ok(frames.length >= 1 && frames.length <= 4, `${frames.length} frames in two seconds of rest`);
  assert.ok(frames.every((f) => f.n === 2), 'always everybody');
  const s = a.last('joined').spawn;
  frames.length = 0;
  for (let i = 1; i <= 32; i++) { stand(a, s.x + i * 0.05, s.y, s.z); await pause(1000 / 16); }
  assert.ok(frames.length >= 24 && frames.length <= 40, `${frames.length} frames in two seconds of walking`);
  assert.ok(Math.abs(frames.at(-1)!.x - (s.x + 1.6)) < 0.2, `${frames.at(-1)!.x} for ${s.x + 1.6}`);
  await everybodyOut(server);
});

test('asking: who may, how often, and what a No means', { timeout: 30_000 }, async () => {
  const [ann, bob, low] = [await trader(), await trader(), await trader({ xp: 0 })];
  const [a, b, l, g] = [await enter(server, ann), await enter(server, bob), await enter(server, low), await enter(server)];
  const no = async (c: RawClient, to: RawClient) => { const n = c.messages.length; c.send({ type: 'hub-ask', to: to.id }); return (await until('an answer', () => c.messages.slice(n).find((m) => m.type === 'hub-ask-no' || m.type === 'hub-asked'))) as { type: string; why?: string }; };
  assert.equal((await no(g, a)).why, 'gate_guest');
  assert.equal((await no(a, g)).why, 'their_gate');
  assert.equal((await no(l, a)).why, 'gate_level');
  assert.equal((await no(a, l)).why, 'their_gate');
  await meet(a, b);
  // A setting and a block sound the same.
  b.send({ type: 'hub-requests', from: 'friends' });
  await next(b, 'hub-requests');
  assert.equal((await no(a, b)).why, 'refuses');
  b.send({ type: 'hub-requests', from: 'everyone' });
  await next(b, 'hub-requests', (m) => m.from === 'everyone');
  const block = (who: string, whom: string, action = 'block') => post(server, who, `friends/${action}`, { name: nameOf(whom) });
  assert.ok((await block(bob, ann)).ok);
  assert.deepEqual([(await no(a, b)).why, (await no(b, a)).why], ['refuses', 'refuses']);
  await block(bob, ann, 'unblock');
  // Asked, taken back, asked again: too soon.
  assert.equal((await no(a, b)).type, 'hub-asked');
  const ask = await next(b, 'hub-ask');
  assert.deepEqual([ask.from.id, ask.from.name, ask.from.friend], [a.id, nameOf(ann), false]);
  a.send({ type: 'hub-ask-back', id: ask.id });
  assert.equal((await next(b, 'hub-ask-end')).why, 'back');
  assert.equal((await no(a, b)).why, 'again');
  // The other way it is open; a No holds for five minutes.
  assert.equal((await no(b, a)).type, 'hub-asked');
  a.send({ type: 'hub-answer', id: a.last('hub-ask').id, yes: false });
  assert.equal((await next(b, 'hub-ask-end', (m) => m.why === 'no')).why, 'no');
  const again = (await no(b, a)) as { why?: string; until?: number };
  assert.ok(again.why === 'again' && again.until! - Date.now() > 4 * 60_000);
  // Nobody can answer for somebody else.
  g.send({ type: 'hub-answer', id: ask.id, yes: true });
  await pause(50);
  assert.equal(a.last('hub-trade'), undefined);
  await everybodyOut(server);
});

test('the big board: who plays where, without those who appear offline', { timeout: 20_000 }, async () => {
  const [ann, bob] = [await trader(), await trader()];
  assert.ok((await post(server, bob, 'friends/settings', { appearOffline: true })).ok);
  const room = await createRoom(server, { bots: false, isPublic: true });
  const players = [await rawClient(server, cookies[ann]), await rawClient(server, cookies[bob])];
  for (const p of players) { p.send({ type: 'join', roomId: room }); await p.wait('joined'); }
  const c = await enter(server);
  const { rooms, here, searching } = c.last('hub-board');
  assert.deepEqual([here, searching, rooms.map((r: HubRoom) => [r.id, r.players, r.more, r.join])], [1, 0, [[room, [nameOf(ann)], 1, true]]]);
  for (const p of players) p.ws.close();
  await everybodyOut(server);
});

test('the large card of a thing: its age and its deals, never whose it was', async () => {
  const [ann, bob] = [await trader(), await trader()];
  const hat = thing(ann);
  assert.ok(trades.tradeNow({ id: ann, items: [hat], credits: 0 }, { id: bob, items: [], credits: 5 }).ok);
  const r = await (await fetch(`${server.http}/api/hub/item/${hat}`)).json() as Record<string, unknown>;
  assert.deepEqual([r.ok, r.trades, r.sales, r.last, Object.keys(r).sort()], [true, 1, 0, null, ['last', 'made', 'ok', 'sales', 'trades', 'usual']]);
  assert.equal((await fetch(`${server.http}/api/hub/item/nothing`)).status, 404);
});
