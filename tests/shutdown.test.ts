// A deploy: the server is asked to stop in the middle of matches, and another
// one takes its place.
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { after, test } from 'node:test';
import { account, createRoom, ORIGIN, pause, player, rawClient, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('shutdown');
const { sqlite, databasePath } = await import('../server/sqlite');
const { LobbyClient } = await import('../src/game/net');
let server: TestServer;
let lobby: InstanceType<typeof LobbyClient> | undefined;
after(async () => { lobby?.dispose(); await server?.stop(); });

const stats = (id: string) => sqlite.prepare('SELECT total_kills AS kills, total_deaths AS deaths, total_wins AS wins, total_games AS games FROM instagib_stats WHERE player_id = ?').get(id) as { kills: number; deaths: number; wins: number; games: number };
const rows = (event: string) => sqlite.prepare('SELECT COUNT(*) FROM instagib_audit WHERE event = ?').pluck().get(event) as number;

test('matches are settled, queued rows written, and everybody is back in the same room by themselves', { timeout: 70_000 }, async () => {
  const [ann, bob, cat, dan] = [await account('ann', 'AnnStops'), await account('bob', 'BobStops'), await account('cat', 'CatStops'), await account('dan', 'DanStops')];
  server = await startServer({ MAX_WS_PER_IP: '80' });
  const { port } = new URL(server.http);
  const roomId = await createRoom(server, { mode: 'ffa', mapId: 'causeway' });
  const invite = await createRoom(server, { mode: 'tdm', mapId: 'reactor' }); // sent to a friend, nobody in it yet
  const hill = await createRoom(server, { mode: 'hill', mapId: 'nuketown' });
  const a = await player(server, roomId, ann);
  const b = await player(server, roomId, bob);
  const guests = await Promise.all(Array.from({ length: 5 }, () => player(server, roomId)));
  const lone = await player(server, await createRoom(server, { mode: 'ffa', mapId: 'reactor', isPublic: true }));

  // In line for ranked, on the client's own lobby connection.
  const status: string[] = [];
  const line = lobby = new LobbyClient(server.ws, 'Cat');
  line.onRankedStatus = (s) => { status.push(s.state); };
  const connect = line.connect.bind(line);
  const { WebSocket } = await import('ws');
  line.connect = () => {
    (globalThis as any).WebSocket = class extends WebSocket { constructor(url: string) { super(url, { origin: ORIGIN, headers: { Cookie: `igsession=${cat}` } }); } };
    connect();
  };
  let lobbyUp = false;
  line.onStatus = (s) => { lobbyUp = s === 'open'; };
  line.connect();
  await until('the lobby', () => lobbyUp);
  line.rankedQueue();
  await until('a place in the queue', () => status.at(-1) === 'searching');

  const played = (name: string) => a.kills.some((k) => k.killerName === name || k.victimName === name);
  for (const p of [b, ...guests]) p.approach = a.net.clientId;
  await until('a frag by or on an account', () => { a.shootAt(); for (const p of [b, ...guests]) p.shootAt(a.net.clientId!); return played('AnnStops') || played('BobStops'); }, 25_000);
  await pause(300);
  await fetch(`${server.http}/api/telemetry`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN }, body: JSON.stringify({ step: 'menu' }) });
  assert.equal(rows('funnel'), 0); // waiting for the match to end

  const t0 = Date.now();
  const gone = new Promise<number | null>((resolve) => server.child.once('exit', resolve));
  server.child.kill('SIGTERM');
  assert.equal(await gone, 0);
  assert.ok(Date.now() - t0 < 3_000, `took ${Date.now() - t0} ms to stop`);
  for (const [id, name] of [['ann', 'AnnStops'], ['bob', 'BobStops']].filter(([, n]) => played(n))) {
    const count = (who: 'killerName' | 'victimName') => a.kills.filter((k) => k[who] === name).length;
    assert.deepEqual(stats(id), { kills: count('killerName'), deaths: count('victimName'), wins: 0, games: 1 });
  }
  assert.equal(rows('funnel'), 1);
  assert.equal(statSync(`${databasePath}-wal`).size, 0);

  await pause(500);
  server = await startServer({ MAX_WS_PER_IP: '80', PORT: port });
  await until('everybody back', () => [a, b, ...guests].every((p) => p.joins === 2), 8_000);
  assert.equal(a.events.findLast((e) => e.type === 'joined')?.data.roomId, roomId);
  assert.equal(a.mapId, 'causeway');
  await until('each other', () => a.net.roster().length === 6 && b.net.roster().length === 6);
  await until('a new match, from zero', () => a.net.localFrags === 0, 1_000);
  await until('the lone player and new bots', () => lone.joins === 2 && lone.net.roster().filter((r) => r.bot).length === 4, 8_000);
  assert.deepEqual([...a.fails, ...b.fails, ...guests.flatMap((g) => g.fails), ...lone.fails], []);
  await until('back in the ranked queue', () => status.length >= 2 && status.at(-1) === 'searching', 8_000);

  const friend = await rawClient(server, dan);
  friend.send({ type: 'join', roomId: invite });
  assert.equal((await friend.wait('joined')).mode, 'tdm');
  friend.send({ type: 'join', roomId: hill });
  await until('the hill', () => friend.last('joined').mode === 'hill' && friend.last('hill')?.hill);
  const stranger = await rawClient(server);
  stranger.send({ type: 'join', roomId: 'ZZZZZ' });
  assert.equal((await stranger.wait('join-failed')).reason, 'gone');
});
