// The games hall and the case battles for those who play on a portal's page, Wavedash's: open
// there too, until the server is told otherwise (CASINO, server/where-open.ts). Then it closes
// them, whatever that page sends, and everybody else in the same lot goes on.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { WebSocketServer } from 'ws';
import { createRoom, pause, rawClient, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('hub-portal');
process.env.WAVEDASH_GAME_CLOUD_IDS = 'ourgame';
const THERE = 'https://ourgame-aabbccdd-3e758e27.builds.wavedashcdn.com';
const { attachInstagibWs } = await import('../server/instagib-game');
const { openFor, whereOpen } = await import('../server/where-open');
const { sqlite } = await import('../server/sqlite');
await import('../server/wavedash');
const { arenaNet, ONLINE_MAP_POOL } = await import('../src/game/arena-data');
const { mapById } = await import('../src/game/arena-map-data');
const { HUB_BATTLE, HUB_MAP } = await import('../src/game/hub/protocol');
const { B } = await import('../src/game/maps/kit');
const { coinsOf, cookies, enter, next, trader } = await import('./helpers/hub');
type Visitor = Awaited<ReturnType<typeof enter>>;

const seats = [0, 1, 2].map((i) => ({ game: 'drop', x: i - 1, y: 0, z: 1.2, yaw: 0 }));
const map = mapById(HUB_MAP);
map.boxes = [B(-20, -1, -20, 20, 0, 20)];
const { spawns } = arenaNet(HUB_MAP);
spawns.splice(0, spawns.length, { x: 0, y: 0.05, z: 0 });
map.hub = { stalls: [], secrets: [], residents: [], board: { x: 0, y: 0, z: 9, yaw: 0 }, seats, statues: { weekly: seats[0], ranked: seats[0], kills: seats[0] }, course: null } as unknown as NonNullable<typeof map.hub>;

let server: TestServer;
let game: ReturnType<typeof attachInstagibWs>;
const http = createServer();
before(async () => {
  game = attachInstagibWs(new WebSocketServer({ server: http }));
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  const { port } = http.address() as AddressInfo;
  server = { ws: `ws://127.0.0.1:${port}`, http: `http://127.0.0.1:${port}` } as TestServer;
});
after(() => { game.close(); http.closeAllConnections(); http.close(); setTimeout(() => process.exit(), 200).unref(); });

const setting = (casino?: string): void => { if (casino === undefined) delete process.env.CASINO; else process.env.CASINO = casino; };
const SHUT = { type: 'hub-corner', open: false };
const corners = (c: Visitor) => c.messages.filter((m) => m.type === 'hub-corner');
const bye = (...all: Visitor[]) => { for (const c of all) c.ws.close(); };
const sits = async (c: Visitor, seat: number): Promise<string> => {
  c.messages.length = 0;
  c.send({ type: 'hub-sit', seat });
  return until('an answer', () => (c.messages.some((m) => m.type === 'hub-corner' && m.seats?.some((s: any) => s.who === c.id)) ? 'yes' : c.messages.find((m) => m.type === 'hub-sit-no')?.why));
};
const bet = { type: 'casino-bet', n: 1, game: 'drop', bet: 5, risk: 'low', rows: 8 };
const battle = async (a: Visitor, b: Visitor): Promise<string> => {
  a.messages.length = b.messages.length = 0;
  a.send({ type: 'hub-ask', to: b.id, kind: 'battle' });
  return until('an answer', () => (b.messages.some((m) => m.type === 'hub-ask') ? 'asked' : a.messages.find((m) => m.type === 'hub-ask-no')?.why));
};

test('the word: everywhere without one, and one nobody knows closes', () => {
  for (const [word, where] of [[undefined, 'all'], ['', 'all'], ['all', 'all'], ['site', 'site'], [' Site ', 'site'], ['off', 'off'], ['OFF', 'off'], ['on', 'off'], ['sites', 'off']] as const) {
    setting(word);
    assert.equal(whereOpen(), where, String(word));
  }
  assert.deepEqual((['all', 'site', 'off'] as const).map((w) => { setting(w); return [openFor(false), openFor(true)]; }), [[true, true], [true, false], [false, false]]);
});

test('without a word it is open there too: they sit, bet, are asked for a battle and see those of others', async () => {
  setting();
  const [ida, idw] = [await trader(), await trader()];
  const [a, w] = [await enter(server, ida), await enter(server, idw, {}, THERE)];
  assert.deepEqual([corners(w)[0].open, typeof corners(w)[0].pots], [true, 'object']);
  assert.equal(((await next(a, 'hub-meta', (m) => m.players[0].id === w.id)).players[0] as { noBattles?: true }).noBattles, undefined);
  assert.equal(await sits(w, 0), 'yes');
  w.send(bet);
  await next(w, 'casino-round');
  w.send({ type: 'hub-stand' });
  await next(w, 'hub-corner', (m) => m.seats?.some((s: any) => s.who === null));
  assert.equal(await battle(a, w), 'asked');
  bye(a, w);
});

test('CASINO=site, from Wavedash: no seat, no bet, no battle, and nothing told of them; the others play on', { timeout: 40_000 }, async () => {
  setting('site');
  const [ida, idb, idw] = [await trader(), await trader(), await trader()];
  const [a, b, w] = [await enter(server, ida), await enter(server, idb), await enter(server, idw, {}, THERE)];
  assert.deepEqual(corners(w), [SHUT]);
  const { open, pots } = corners(a)[0];
  assert.deepEqual([open, typeof pots], [true, 'object']);
  const people = (await next(w, 'meta')).players as { id: string; trades?: true; noBattles?: true }[];
  assert.deepEqual([a.id, w.id].map((id) => people.find((p) => p.id === id)).map((p) => [p?.trades, p?.noBattles]), [[true, undefined], [true, true]]);

  assert.equal(await sits(w, 0), 'closed');
  for (const m of [bet, { type: 'casino' }, { type: 'casino-move', n: 1, step: 0, move: 'back' }]) {
    w.messages.length = 0;
    w.send(m);
    assert.equal((await next(w, 'casino-no')).why, 'seat');
  }
  assert.equal(coinsOf(idw), 1_000);
  assert.equal(sqlite.prepare('SELECT COUNT(*) FROM instagib_casino_accounts WHERE player_id = ?').pluck().get(idw), 0);

  assert.deepEqual([await battle(a, w), await battle(w, a)], ['closed', 'closed']);
  a.send({ type: 'hub-ask', to: w.id });
  assert.equal((await next(w, 'hub-ask')).kind, undefined, 'trading goes on');

  // The others play, and one more battle is shown to the lot.
  w.messages.length = 0;
  assert.equal(await sits(a, 1), 'yes');
  a.send(bet);
  await next(a, 'casino-round');
  a.send({ type: 'hub-stand' });
  await next(a, 'hub-corner', (m) => m.seats?.some((s: any) => s.who === null));
  assert.equal(await battle(a, b), 'asked');
  b.send({ type: 'hub-answer', id: b.last('hub-ask').id, yes: true });
  const { id, no } = await next(a, 'hub-battle');
  await pause(HUB_BATTLE.waitMs + 100);
  for (const [c, mine] of [[a, '0123456789abcdef'], [b, 'fedcba9876543210']] as const) c.send({ type: 'hub-battle-agree', id, no, mine });
  await next(b, 'hub-battle-show');
  await next(b, 'hub-battles');
  await pause(300);
  const heard = new Set(w.messages.map((m) => m.type));
  assert.ok(heard.has('hub-meta') && !heard.has('hub-corner') && !heard.has('hub-battles'), [...heard].join(' '));
  bye(a, b, w);
});

test('it is where they play, not who they are: with Wavedash linked, our own page is open', async () => {
  setting('site');
  const id = await trader();
  sqlite.prepare('INSERT INTO instagib_wavedash_accounts VALUES (?, ?, ?)').run('w-1', id, 1);
  const c = await enter(server, id);
  assert.equal(await sits(c, 0), 'yes');
  // The same account there: the body goes with it, and off the seat.
  const w = await enter(server, id, {}, THERE);
  assert.equal(await sits(w, 0), 'closed');
  c.messages.length = 0;
  c.send(bet);
  assert.equal((await next(c, 'casino-no')).why, 'seat');
  bye(c, w);
});

test('a slot taken back goes by the line it comes on now', async () => {
  setting('site');
  const id = await trader();
  const roomId = await createRoom(server);
  const here = await rawClient(server, cookies[id]);
  here.send({ type: 'join', roomId });
  await here.wait('joined');
  here.ws.terminate();
  const there = await rawClient(server, cookies[id], [...ONLINE_MAP_POOL, 'plaza'], THERE);
  there.send({ type: 'resume', roomId, token: here.last('welcome').resumeToken });
  await there.wait('joined');
  there.send({ type: 'hub-enter' });
  assert.deepEqual(await there.wait('hub-corner'), SHUT);
  there.ws.close();
});

test('the staff open and close it for the others: there it stays closed', async () => {
  setting('site');
  const [a, w] = [await enter(server, await trader()), await enter(server, await trader(), {}, THERE)];
  for (const c of [a, w]) c.messages.length = 0;
  game.casino.setOpen(false);
  assert.deepEqual(await next(a, 'hub-corner'), SHUT);
  a.messages.length = 0;
  game.casino.setOpen(true);
  await next(a, 'hub-corner', (m) => m.open);
  assert.equal(corners(w).length, 0);
  assert.equal(await sits(w, 0), 'closed');
  bye(a, w);
});

test('a yes that comes too late: asked while it was open there, closed since', async () => {
  setting();
  const [a, w] = [await enter(server, await trader()), await enter(server, await trader(), {}, THERE)];
  assert.equal(await battle(a, w), 'asked');
  setting('site');
  w.send({ type: 'hub-answer', id: w.last('hub-ask').id, yes: true });
  assert.equal((await next(a, 'hub-ask-end')).why, 'gone');
  await pause(100);
  assert.ok(![a, w].some((c) => c.messages.some((m) => m.type === 'hub-battle')));
  bye(a, w);
});

test('on the real server, by its environment alone', { timeout: 60_000 }, async () => {
  const [ida, idw] = [await trader(), await trader()];
  for (const [word, here, there] of [['all', 'far', 'far'], ['site', 'far', 'closed'], ['off', 'closed', 'closed']] as const) {
    const real = await startServer({ CASINO: word });
    try {
      const [a, w] = [await enter(real, ida), await enter(real, idw, {}, THERE)];
      assert.deepEqual([corners(a)[0].open, corners(w)[0].open], [here !== 'closed', there !== 'closed'], word);
      assert.deepEqual([a, w].map((c) => c.last('welcome').noHall === true), [here === 'closed', there === 'closed'], word); // so that the menu knows
      assert.deepEqual([await sits(a, 0), await sits(w, 0)], [here, there], word);
      assert.equal(await battle(w, a) === 'closed', there === 'closed', word);
    } finally {
      await real.stop();
    }
  }
});
