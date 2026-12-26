// From "Find a match" to the arena, with the real server and the menu's own client.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { WebSocket as WsSocket } from 'ws';
import { READY_MS } from '../server/ranked-queue';
import { RANKED_MAP_POOL } from '../src/game/arena-data';
import { RankedLine } from '../src/game/ranked-line';
import { answer } from './helpers/ranked';
import { account, ORIGIN, pause, rawClient, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('ranked-ready');
const { sqlite } = await import('../server/sqlite');
const { noteMeeting, worthOf } = await import('../server/ranked-pairs');
let server: TestServer;
before(async () => { server = await startServer(); });
after(async () => { for (const d of open) d(); await server.stop(); });
const open: (() => void)[] = [];

let made = 0;
type Menu = { id: string; name: string; cookie: string; line: RankedLine; went: { roomId: string; mapId: string }[]; drop: () => void; close: () => void };
// Somebody at the menu: the real LobbyClient, on their own cookie.
async function menu(asks = true, who?: Menu): Promise<Menu> {
  const id = who?.id ?? `r${++made}`, name = who?.name ?? `Ready_${made}`;
  const cookie = who?.cookie ?? await account(id, name);
  const sockets: WsSocket[] = [];
  class Socket extends WsSocket {
    constructor(url: string) { super(url, { origin: ORIGIN, headers: { Cookie: `igsession=${cookie}` } }); sockets.push(this); }
  }
  const { LobbyClient } = await import('../src/game/net');
  const line = new RankedLine();
  line.asks = asks;
  const l = new LobbyClient(server.ws, name, line);
  const went: Menu['went'] = [];
  line.go = (to) => { went.push(to); };
  l.onResolved = (m) => { went.push({ roomId: m.roomId, mapId: m.mapId }); };
  const connect = l.connect.bind(l);
  l.connect = () => { (globalThis as any).WebSocket = Socket; connect(); };
  l.connect();
  let up = false;
  l.onStatus = (s) => { up = s === 'open'; };
  await until('the menu', () => up);
  open.push(() => l.dispose());
  return { id, name, cookie, line, went, drop: () => sockets.at(-1)!.terminate(), close: () => l.dispose() };
}
const found = (m: Menu) => until(`an opponent for ${m.name}`, () => m.line.now.found, 6_000);

test('found, struck, ready: both into the same arena, on a map nobody struck', { timeout: 30_000 }, async () => {
  const [a, b] = [await menu(), await menu()];
  a.line.join();
  await until('searching', () => a.line.now.searching);
  assert.ok(Math.abs(a.line.now.searching!.since - Date.now()) < 2_000);
  b.line.join();
  const [f, g] = await Promise.all([found(a), found(b)]);
  assert.deepEqual([f.opponent.name, g.opponent.name, f.opponent.rating, f.counts, f.placement], [b.name, a.name, null, 1, { n: 1, of: 5 }]);
  assert.deepEqual(f.maps, [...RANKED_MAP_POOL]);
  assert.ok(f.endsAt - Date.now() > READY_MS - 2_500 && f.endsAt - Date.now() <= READY_MS + 200);
  a.line.strike(f.maps[0]);
  a.line.strike(f.maps[1]); // changed their mind
  a.line.ready();
  await until('b to see it', () => b.line.now.found?.they);
  assert.deepEqual([a.line.now.found?.you, a.line.now.found?.they, a.went.length], [true, false, 0]);
  a.line.strike(f.maps[0]); // and again, after Ready
  b.line.strike(f.maps[2]);
  await pause(100);
  b.line.ready();
  await until('both to go', () => a.went.length === 1 && b.went.length === 1);
  assert.deepEqual(a.went, b.went);
  assert.equal(a.went[0].mapId, f.maps[1]);
  assert.deepEqual([a.line.now, a.line.seeking], [{ searching: null, found: null, rematch: null, going: null, off: null, why: null, again: null }, false]);
  const seats = await Promise.all([a, b].map((m) => rawClient(server, m.cookie)));
  for (const c of seats) assert.equal(await answer(c, { type: 'join', roomId: a.went[0].roomId }), 'joined');
  assert.equal(seats[0].last('joined').ranked, true);
  a.line.join(); // not while playing
  await until('no', () => a.line.now.why === 'in-match');
  for (const c of seats) c.ws.close();
  a.close(); b.close();
});

test('one doesn’t press: they are out, the other searches on; a reload in between changes nothing', { timeout: 40_000 }, async () => {
  const [a, b] = [await menu(), await menu()];
  a.line.join(); b.line.join();
  const f = await found(a);
  await found(b);
  a.line.ready();
  await until('b to see it', () => b.line.now.found?.they);
  b.drop(); // comes back by itself
  await until('the line to be back', () => b.line.now.found?.id === f.id && b.line.now.found.they, 6_000);
  await until('time to run out', () => b.line.now.off, READY_MS + 2_000);
  assert.deepEqual([b.line.now.off, b.line.now.why, b.line.now.searching, b.line.seeking], ['you', 'not-ready', null, false]);
  await until('a to search on', () => a.line.now.off === 'they' && a.line.now.searching);
  assert.ok(!a.line.now.found && a.went.length === 0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) FROM instagib_ranked WHERE player_id IN (?, ?)').pluck().get(a.id, b.id), 0);
  // Cancelled without a connection: said when it is back.
  a.drop();
  await until('it to be gone', () => (a.line as unknown as { wires: Set<unknown> }).wires.size === 0);
  a.line.cancel();
  await pause(3_000);
  assert.deepEqual([a.line.now.searching, a.line.seeking], [null, false]);
  b.line.join();
  await pause(1_500);
  assert.ok(!b.line.now.found);
  b.line.cancel();
  a.close(); b.close();
});

test('somebody with an older client: they go straight in, you still press Ready', { timeout: 30_000 }, async () => {
  const [a, old] = [await menu(), await menu(false)];
  old.line.join(); a.line.join();
  const f = await found(a);
  await until('they are ready', () => a.line.now.found?.they);
  assert.ok(!old.line.now.found);
  assert.equal(f.you, false);
  a.line.ready();
  await until('both to go', () => a.went.length === 1 && old.went.length === 1);
  assert.deepEqual(a.went, old.went);
  a.close(); old.close();
});

test('unrated today is said before; the message lost with its connection comes again; a deleted account lets go', { timeout: 30_000 }, async () => {
  const [a, b] = [await menu(), await menu()];
  for (let i = 0; i < 3; i++) noteMeeting(a.id, b.id, worthOf(a.id, b.id, Date.now()).day);
  a.line.join(); b.line.join();
  const f = await found(a);
  assert.deepEqual([f.counts, f.placement], [0, undefined]);
  a.line.ready();
  await until('b to see it', () => b.line.now.found?.they);
  a.close(); // gone in the very moment it begins
  await pause(200);
  b.line.ready();
  await until('b to go', () => b.went.length === 1);
  const again = await menu(true, a);
  again.line.join();
  await until('a to go too', () => again.went.length === 1);
  assert.deepEqual(again.went, b.went);
  again.close(); b.close();
});
