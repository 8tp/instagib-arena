// Every way into a room, once with today's own client code and once with a tab from
// before the new maps (it names none): the first gets in, the second is kept off a map
// it would draw as Causeway.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { WebSocket as WsSocket } from 'ws';
import { FIRST_MAP_ID, ONLINE_MAP_POOL } from '../src/game/arena-data';
import type { LobbyRoom } from '../src/game/net';
import { account, createRoom, ORIGIN, player, rawClient, startServer, testEnv, until, type Player, type RawClient, type TestServer } from './helpers/server';

testEnv('ways-in');
const NEW = 'deepend';
let server: TestServer;
const cookies: Record<string, string> = {};
before(async () => {
  for (const n of ['ann', 'bob', 'cat', 'dan']) cookies[n] = await account(n, `${n}WaysIn`);
  server = await startServer({ MAX_WS_PER_IP: '80' });
});
const menus: { dispose: () => void }[] = [];
after(async () => { for (const m of menus) m.dispose(); await server.stop(); });

// The menu's connection.
type Resolved = { roomId: string; mapId: string };
async function menu(cookie = '') {
  const { LobbyClient } = await import('../src/game/net');
  const { RankedLine } = await import('../src/game/ranked-line');
  const lobby = new LobbyClient(server.ws, 'x', new RankedLine()); // each menu is a page of its own
  menus.push(lobby);
  const seen = { rooms: [] as LobbyRoom[], matched: null as Resolved | null };
  let open = false;
  lobby.onStatus = (s) => { open = s === 'open'; };
  lobby.onRooms = (r) => { seen.rooms = r; };
  lobby.onResolved = (r) => { seen.matched = r; };
  (globalThis as any).WebSocket = class extends WsSocket {
    constructor(url: string) { super(url, { origin: ORIGIN, headers: cookie ? { Cookie: `igsession=${cookie}` } : {} }); }
  };
  lobby.connect();
  await until('the menu to connect', () => open);
  return { lobby, seen };
}
const gotIn = (p: Player, mapId: string) => assert.deepEqual([p.fails, p.joins, p.mapId], [[], 1, mapId]);
const oldTab = (cookie = '') => rawClient(server, cookie, null);
const refused = async (c: RawClient, ask: object) => {
  c.send(ask);
  const answer = await until('an answer', () => c.messages.find((m) => ['joined', 'spectating', 'join-failed', 'spectate-failed'].includes(m.type)));
  assert.match(answer.type, /-failed$/, JSON.stringify(ask));
};

describe('ways into a room on a new map', { concurrency: true }, () => {
  test('Play', async () => {
    const roomId = await createRoom(server, { mode: 'tdm', mapId: NEW, isPublic: true });
    const host = await player(server, roomId);
    const { lobby, seen } = await menu();
    lobby.quickMatch('tdm');
    assert.equal((await until('a match', () => seen.matched)).roomId, roomId);
    const p = await player(server, roomId);
    gotIn(p, NEW);

    const old = await oldTab();
    old.send({ type: 'quickmatch', mode: 'tdm' });
    const theirs = await old.wait('matched');
    assert.notEqual(theirs.roomId, roomId);
    assert.notEqual(theirs.mapId, NEW);
    old.send({ type: 'join', roomId: theirs.roomId });
    await old.wait('joined');
    for (const x of [host, p]) x.dispose();
    old.ws.close();
  });

  test('Play opens the map it shows', async () => {
    const { lobby, seen } = await menu();
    lobby.quickMatch('ffa', FIRST_MAP_ID);
    const { roomId, mapId } = await until('a match', () => seen.matched);
    assert.equal(mapId, FIRST_MAP_ID);
    const p = await player(server, roomId);
    gotIn(p, FIRST_MAP_ID);
    p.dispose();
  });

  test('an invite link, to every online map', async () => {
    await Promise.all(ONLINE_MAP_POOL.map(async (mapId) => {
      const p = await player(server, await createRoom(server, { mapId }));
      gotIn(p, mapId);
      p.dispose();
    }));
    await refused(await oldTab(), { type: 'join', roomId: await createRoom(server, { mapId: NEW }) });
  });

  test('the list of open matches', async () => {
    const roomId = await createRoom(server, { mode: 'duel', mapId: NEW, isPublic: true });
    const host = await player(server, roomId);
    const { lobby, seen } = await menu();
    const listed = await until('it in the list', () => { lobby.refresh(); return seen.rooms.find((r) => r.id === roomId); });
    await refused(await oldTab(), { type: 'join', roomId: listed.id });
    const p = await player(server, listed.id);
    gotIn(p, NEW);
    for (const x of [host, p]) x.dispose();
  });

  test('ranked', { timeout: 30_000 }, async () => {
    // Ranked has maps of its own, and of those Overdue is the new one. Bob's client has nothing
    // but that, Dan's one more: what they get says what Ann's and Cat's have.
    const NEWEST = 'library';
    const { lobby, seen } = await menu(cookies.ann);
    const bob = await rawClient(server, cookies.bob, [NEWEST]);
    lobby.rankedQueue();
    bob.send({ type: 'ranked-queue' });
    const { roomId, mapId } = await until('a duel', () => seen.matched, 10_000);
    assert.equal(mapId, NEWEST);
    const p = await player(server, roomId, cookies.ann);
    gotIn(p, NEWEST);

    const cat = await oldTab(cookies.cat);
    const dan = await rawClient(server, cookies.dan, [NEWEST, 'derrick']);
    cat.send({ type: 'ranked-queue' });
    dan.send({ type: 'ranked-queue' });
    assert.equal((await cat.wait('matched', 10_000)).mapId, 'derrick');
    p.dispose();
    for (const c of [bob, cat, dan]) c.ws.close();
  });

  test('watching', async () => {
    const roomId = await createRoom(server, { mapId: NEW });
    const host = await player(server, roomId);
    const w = await player(server, roomId, '', true);
    assert.deepEqual([w.fails, w.events.map((e) => e.type), w.mapId], [[], ['spectating'], NEW]);
    await refused(await oldTab(), { type: 'spectate', roomId });
    for (const x of [host, w]) x.dispose();
  });

  test('a dropped connection coming back', async () => {
    const roomId = await createRoom(server, { mapId: NEW });
    const p = await player(server, roomId);
    p.net.refreshIdentity(); // drops and reconnects
    await until('them back', () => p.joins === 2 || p.fails.length > 0);
    assert.deepEqual([p.fails, p.mapId], [[], NEW]);
    await refused(await oldTab(), { type: 'resume', token: 'from another room', roomId });
    p.dispose();
  });

  test('the map vote', async () => {
    // A duel on Derrick votes between the other three: Container Yard, Deep End and Overdue.
    const roomId = await createRoom(server, { mode: 'duel', mapId: 'derrick' });
    const [a, b] = [await player(server, roomId), await player(server, roomId)];
    (b.net as any).send({ type: 'leave' });
    const vote = await until('the vote', () => a.events.find((e) => e.type === 'vote-start')?.data);
    assert.deepEqual([...vote.options].sort(), ['containeryard', NEW, 'library']);
    a.net.sendVote(NEW);
    await until('the room to move', () => a.events.some((e) => e.type === 'vote-result'), 40_000);
    assert.equal(a.mapId, NEW);
    a.net.refreshIdentity();
    await until('them back on the new map', () => a.joins === 2 || a.fails.length > 0);
    assert.deepEqual([a.fails, a.mapId], [[], NEW]);

    const old = await oldTab();
    const other = await rawClient(server);
    old.send({ type: 'create', mode: 'duel', mapId: 'derrick', isPublic: false });
    const theirs = (await old.wait('created')).roomId;
    for (const c of [old, other]) { c.send({ type: 'join', roomId: theirs }); await c.wait('joined'); }
    other.send({ type: 'leave' });
    const offered: string[] = (await old.wait('vote-start')).options;
    assert.ok(!offered.includes(NEW) && !offered.includes('library'), String(offered));
    for (const x of [a, b]) x.dispose();
    for (const c of [old, other]) c.ws.close();
  });
});
