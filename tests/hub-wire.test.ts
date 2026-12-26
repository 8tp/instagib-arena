// Trades in the Plaza over the wire, with everything that can happen to a connection in
// the middle of one. They run side by side, in one Plaza. The rules: hub-trade.test.ts.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { HubPerson } from '../src/game/hub/protocol';
import { pause, rawClient, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('hub-wire');
const { sqlite } = await import('../server/sqlite');
const economy = await import('../server/economy');
const { coinsOf, cookies, enter, everybodyOut, lock, nameOf, next, ownerOf, post, sitDown, state, thing, trader } = await import('./helpers/hub');
let server: TestServer;
before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

describe('side by side', { concurrency: true }, () => {
  test('a whole trade over the wire, and what they wear afterwards', { timeout: 30_000 }, async () => {
    const [ann, bob] = [await trader(), await trader()];
    const [hat, cap] = [thing(ann), thing(bob, 'hat.beanie')];
    assert.ok(economy.equipSlot(ann, 'hat', hat).ok);
    const [a, b, c] = [await enter(server, ann), await enter(server, bob), await enter(server)];
    assert.equal(c.last('meta').players.find((p: HubPerson) => p.id === a.id).looks.hat.d, 'hat.tophat');
    const id = await sitDown(a, b);
    await next(c, 'hub-meta', (m) => m.players[0].id === a.id && m.players[0].busy);
    c.send({ type: 'hub-offer', id, items: [], coins: 5 }); // not theirs
    const no = await lock(a, b, id, [hat], [cap], 25);
    for (const x of [a, b]) x.send({ type: 'hub-confirm', id, no });
    const end = await next(b, 'hub-trade-end');
    assert.deepEqual([end.why, end.got.items[0].uid, end.got.coins, end.gave.items[0].uid, end.coins], ['done', hat, 25, cap, 1025]);
    assert.deepEqual([ownerOf(hat), ownerOf(cap)], [bob, ann]);
    await next(c, 'hub-meta', (m) => m.players[0].id === a.id && !m.players[0].busy && !m.players[0].looks.hat);
  });

  test('leaving in the last moment: the connection goes between the two Confirms', { timeout: 30_000 }, async () => {
    const [ann, bob] = [await trader(), await trader()];
    const hat = thing(ann);
    const [a, b] = [await enter(server, ann), await enter(server, bob)];
    const id = await sitDown(a, b);
    const no = await lock(a, b, id, [hat], [], 100);
    a.send({ type: 'hub-confirm', id, no });
    a.ws.terminate();
    assert.deepEqual([(await next(b, 'hub-trade-end')).why, b.last('hub-trade-end').by], ['left', 'they']);
    b.send({ type: 'hub-confirm', id, no });
    await pause(100);
    assert.deepEqual([ownerOf(hat), coinsOf(ann), coinsOf(bob)], [ann, 1000, 1000]);
  });

  test('two windows: the newer one has the body, and the trade in the old one is over', { timeout: 30_000 }, async () => {
    const [ann, bob] = [await trader(), await trader()];
    const hat = thing(ann);
    const [a, b] = [await enter(server, ann), await enter(server, bob)];
    const id = await sitDown(a, b);
    const no = await lock(a, b, id, [hat], []);
    b.send({ type: 'hub-confirm', id, no });
    const a2 = await enter(server, ann);
    assert.equal((await next(a, 'hub-out')).why, 'elsewhere');
    assert.equal((await next(b, 'hub-trade-end')).why, 'elsewhere');
    for (const x of [a, a2]) x.send({ type: 'hub-confirm', id, no });
    a.send({ type: 'hub-ask', to: b.id });
    a.send({ type: 'chat', text: 'a ghost' });
    await pause(150);
    assert.deepEqual([ownerOf(hat), a2.last('meta').players.filter((p: HubPerson) => p.name === nameOf(ann)).length, b.messages.some((m) => m.type === 'chat')], [ann, 1, false]);
  });

  test('a block ends it, and so does a suspension', { timeout: 30_000 }, async () => {
    const [ann, bob, cat] = [await trader(), await trader(), await trader()];
    const [a, b] = [await enter(server, ann), await enter(server, bob)];
    await sitDown(a, b);
    await post(server, bob, 'friends/block', { name: nameOf(ann) });
    assert.equal((await next(a, 'hub-trade-end')).why, 'blocked');
    const c = await enter(server, cat);
    await sitDown(b, c);
    sqlite.prepare('UPDATE instagib_users SET is_admin = 1 WHERE id = ?').run(ann);
    const r = await post(server, ann, 'admin/act', { player: bob, kind: 'suspend', reason: 'cheating', length: 'week' });
    assert.equal(r.status, 200, await r.text());
    assert.equal((await next(b, 'hub-out')).why, 'closed');
    assert.equal((await next(c, 'hub-trade-end')).by, 'they');
    b.send({ type: 'hub-enter' });
    assert.equal((await next(b, 'join-failed')).reason, 'suspended');
  });

  test('called to a match: the search goes on here, and pulls them out', { timeout: 30_000 }, async () => {
    const [ann, bob, cat] = [await trader(), await trader(), await trader()];
    const hat = thing(ann);
    const [a, c] = [await enter(server, ann), await enter(server, cat)];
    a.send({ type: 'ranked-queue', ready: true });
    assert.equal((await next(a, 'ranked-status', (m) => m.state === 'searching')).state, 'searching');
    const id = await sitDown(a, c);
    const no = await lock(a, c, id, [hat], []);
    c.send({ type: 'hub-confirm', id, no });
    const b = await rawClient(server, cookies[bob]); // from the menu
    b.send({ type: 'list' });
    b.send({ type: 'ranked-queue', ready: true });
    for (const x of [a, b]) x.send({ type: 'ranked-ready', id: (await next(x, 'ranked-found', () => true, 8_000)).id });
    const m = await next(a, 'matched');
    assert.equal((await next(c, 'hub-trade-end')).why, 'match');
    await next(c, 'peer-left', (x) => x.clientId === a.id);
    a.send({ type: 'join', roomId: m.roomId });
    assert.equal((await next(a, 'joined', (x) => x.roomId === m.roomId)).ranked, true);
    a.send({ type: 'hub-confirm', id, no });
    await pause(50);
    assert.equal(ownerOf(hat), ann);
    a.send({ type: 'leave' });
    b.ws.close();
  });

  test('a hundred messages a second over the wire: the others notice nothing', { timeout: 30_000 }, async () => {
    const [ann, bob] = [await trader(), await trader()];
    const [hat, cap] = [thing(ann), thing(ann, 'hat.beanie')];
    const [a, b, c] = [await enter(server, ann), await enter(server, bob), await enter(server)];
    const id = await sitDown(a, b);
    const told = () => b.messages.filter((m) => m.type.startsWith('hub-trade')).length;
    const before = told();
    for (let i = 0; i < 300; i++) { a.send({ type: 'hub-offer', id, items: [i % 2 ? hat : cap], coins: 0 }); if (i % 10 === 9) await pause(100); }
    await pause(100);
    assert.ok(told() - before <= 45, `${told() - before} reached the other one in three seconds`);
    assert.equal(c.messages.filter((m) => m.type === 'hub-meta' && m.players[0].id === a.id).length <= 1, true);
    // The setting is written down each time: it has the ordinary limit, in a trade as well.
    const set = b.messages.filter((m) => m.type === 'hub-requests').length;
    for (let i = 0; i < 200; i++) b.send({ type: 'hub-requests', from: i % 2 ? 'friends' : 'everyone' });
    await pause(200);
    assert.ok(b.messages.filter((m) => m.type === 'hub-requests').length - set <= 30);
    await pause(1_000);
    a.send({ type: 'hub-offer', id, items: [hat, cap], coins: 0 });
    await until('the last offer', () => state(b).they.items.length === 2);
  });
});

test('the server restarts in the middle of it: told, and nothing has changed hands', { timeout: 40_000 }, async () => {
  await everybodyOut(server);
  const [ann, bob] = [await trader(), await trader()];
  const hat = thing(ann);
  const [a, b] = [await enter(server, ann), await enter(server, bob)];
  const id = await sitDown(a, b);
  const no = await lock(a, b, id, [hat], [], 50);
  b.send({ type: 'hub-confirm', id, no });
  await until('one Confirm', () => state(a).they.confirmed);
  server.child.kill('SIGTERM');
  assert.deepEqual([(await next(a, 'hub-trade-end')).why, a.last('hub-trade-end').by], ['restart', 'server']);
  await server.stop();
  assert.deepEqual([ownerOf(hat), coinsOf(ann)], [ann, 1000]);
  server = await startServer();
  const a2 = await enter(server, ann);
  assert.equal(a2.last('hub-trade'), undefined);
});
