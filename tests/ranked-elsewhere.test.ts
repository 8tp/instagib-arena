// In the queue while doing something else: found in a match with others, while watching,
// while training; and what being called away does to the match left behind.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { WebSocket as WsSocket } from 'ws';
import { LobbyClient } from '../src/game/net';
import { RankedLine, type RankedFound, type RankedTo } from '../src/game/ranked-line';
import { rankedKey } from '../src/use-ranked';
import { account, createRoom, ORIGIN, pause, player, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('ranked-elsewhere');
const { sqlite } = await import('../server/sqlite');
await import('../server/db');
let server: TestServer;
before(async () => { server = await startServer({ MAX_WS_PER_IP: '80' }); });
after(async () => { for (const l of lines) l.dispose(); await server.stop(); });
const lines: LobbyClient[] = [];

const stats = (id: string) => sqlite.prepare('SELECT total_kills AS kills, total_games AS games, total_wins AS wins FROM instagib_stats WHERE player_id = ?').get(id) as { kills: number; games: number; wins: number } | undefined;
// A page: what it was called into, and what it saved before.
function page() {
  const line = new RankedLine();
  line.asks = true;
  const did: (RankedTo | 'saved')[] = [];
  line.beforeLeaving(() => { did.push('saved'); });
  line.go = (to) => { did.push(to); };
  return { line, did };
}
// Training's own quiet line.
async function quiet(cookie: string, line: RankedLine): Promise<LobbyClient> {
  const l = new LobbyClient(server.ws, 'Player', line, true);
  lines.push(l);
  const connect = l.connect.bind(l);
  l.connect = () => {
    (globalThis as any).WebSocket = class extends WsSocket { constructor(url: string) { super(url, { origin: ORIGIN, headers: { Cookie: `igsession=${cookie}` } }); } };
    connect();
  };
  let up = false;
  l.onStatus = (s) => { up = s === 'open'; };
  l.connect();
  await until('the quiet line', () => up);
  return l;
}
let turn: Promise<unknown> = Promise.resolve(); // one pair at a time, or the wrong two meet
const meet = (x: RankedLine, y: RankedLine): Promise<void> => {
  const now = turn.then(async () => {
    x.join(); y.join();
    await until('both to be found', () => x.now.found && y.now.found, 6_000);
  });
  turn = now.catch(() => {});
  return now;
};

test('from a match with others: nothing is lost, and a bot has the seat at once', { timeout: 60_000 }, async () => {
  const [me, other, foe] = [await account('called', 'CalledAway'), await account('stays', 'StaysHere'), await account('foe', 'TheFoe')];
  const roomId = await createRoom(server, { isPublic: true, mapId: 'reactor' });
  const a = page(), f = page();
  const [pa, pb] = [await player(server, roomId, me, false, a.line), await player(server, roomId, other)];
  await quiet(foe, f.line);
  pa.approach = pb.net.clientId; // both walk, it is a big map
  pb.approach = pa.net.clientId;
  await until('a frag on a person', () => { pa.shootAt(pb.net.clientId!); return pa.kills.some((k) => k.killerId === pa.net.clientId && k.victimId === pb.net.clientId); }, 30_000);
  const bots = () => pb.net.roster().filter((r) => r.bot).length;
  await until('two people and three bots', () => pb.net.roster().length === 4 && bots() === 3, 30_000); // the one too many goes when it dies
  await meet(a.line, f.line);
  assert.equal(a.line.now.found!.opponent.name, 'TheFoe');
  a.line.ready();
  await pause(500);
  assert.deepEqual([a.did, pa.net.roster().length, a.line.now.going], [[], 4, null]); // plays on until the other has pressed too
  f.line.ready();
  const to = await until('both to be called', () => f.line.now.going && a.line.now.going);
  assert.deepEqual([a.did, a.line.now.found!.they], [['saved'], true]); // saved at once, and a moment to see it
  a.line.cancel(); // too late
  await until('the seat to be taken', () => !pb.net.roster().some((r) => r.name === 'CalledAway') && bots() === 4, 900); // not the 10 s of any other
  await until('both to go', () => a.did.length === 2 && f.did.length === 2);
  assert.deepEqual([a.did[1], f.did[1], a.line.now.going, a.line.now.found], [to, to, null, null]);
  const left = stats('called')!;
  assert.ok(left.kills >= 1);
  assert.deepEqual([left.games, left.wins], [0, 0]); // the kills count, a match lost it is not
  const paid = await until('XP', () => pa.events.find((e) => e.type === 'progression')?.data);
  assert.ok(paid.xpGained > 0 && paid.partial);
  // Into the ranked one, on a connection of its own; the old one stays away.
  pa.dispose();
  const [ra, rf] = [await player(server, to.roomId, me), await player(server, to.roomId, foe)];
  await until('both there', () => ra.net.remotes.size === 1 && rf.net.remotes.size === 1);
  await pause(500);
  assert.equal(stats('called')!.games, 0);
  for (const p of [pb, ra, rf]) p.dispose();
});

test('while watching, and while training; the place goes along from page to page', { timeout: 30_000 }, async () => {
  const [watcher, trainer] = [await account('watcher', 'WatcherOne'), await account('trainer', 'TrainerOne')];
  const roomId = await createRoom(server, { isPublic: true, mapId: 'reactor' });
  const host = await player(server, roomId);
  const w = page(), t = page();
  const menu = await quiet(watcher, w.line);
  w.line.join();
  await until('searching', () => w.line.now.searching);
  const since = w.line.now.searching!.since;
  menu.dispose(); // the menu closes, the match opens
  const pw = await player(server, roomId, watcher, true, w.line);
  await until('still searching', () => w.line.now.searching && w.line.seeking);
  await pause(300);
  assert.ok(Math.abs(w.line.now.searching!.since - since) < 300, 'a new place');
  await quiet(trainer, t.line);
  t.line.join();
  await until('both to be found', () => w.line.now.found && t.line.now.found, 6_000);
  w.line.ready(); t.line.ready();
  await until('both to go', () => w.did.length === 2 && t.did.length === 2);
  assert.deepEqual(w.did, t.did);
  for (const p of [pw, host]) p.dispose();
});

test('a menu that can’t ask leaves the queue when it closes', { timeout: 20_000 }, async () => {
  const cookie = await account('plain', 'PlainMenu');
  const line = new RankedLine(); // no found screen
  const menu = await quiet(cookie, line);
  line.join();
  await until('searching', () => line.now.searching);
  menu.dispose();
  assert.deepEqual([line.seeking, line.now.searching], [false, null]);
  const p = await player(server, await createRoom(server, { isPublic: true, mapId: 'reactor' }), cookie, false, line);
  await pause(300);
  assert.deepEqual([line.seeking, line.now.searching], [false, null]);
  p.dispose();
});

test('keys: Enter is Ready, the digits strike, and what is being written stays written', () => {
  const found = { maps: ['x', 'y', 'z'], you: false } as unknown as RankedFound;
  const on = (tag: string | null) => ({ closest: (list: string) => (tag && list.split(', ').includes(tag) ? {} : null) });
  const key = (code: string, o: object = {}) => ({ code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, target: on(null), ...o });
  for (const caught of [true, false]) {
    assert.equal(rankedKey(key('Enter'), found, caught), 'ready');
    assert.deepEqual(rankedKey(key('Digit2'), found, caught), { strike: 'y' });
    assert.equal(rankedKey(key('Enter'), null, caught), null);
    // The match's chat: a field with the focus, the mouse still caught.
    assert.equal(rankedKey(key('Enter', { target: on('input') }), found, caught), null);
    assert.equal(rankedKey(key('Digit1', { target: on('input') }), found, caught), null);
    // Chat bound to Enter: Ready first; once it is pressed the chat has its key back.
    assert.equal(rankedKey(key('Enter'), { ...found, you: true }, caught), null);
    assert.deepEqual(rankedKey(key('Digit3'), { ...found, you: true }, caught), { strike: 'z' });
  }
  assert.equal(rankedKey(key('Digit4'), found, true), null); // there are three
  assert.equal(rankedKey(key('KeyW'), found, true), null);
  assert.equal(rankedKey(key('Enter', { repeat: true }), found, true), null);
  assert.equal(rankedKey(key('Enter', { target: on('button') }), found, false), null); // presses that button
  assert.deepEqual(rankedKey(key('Digit1', { target: on('button') }), found, false), { strike: 'x' }); // the found screen's focus is on Ready
  assert.equal(rankedKey(key('Enter', { target: on('button') }), found, true), 'ready'); // which nobody can see
});
