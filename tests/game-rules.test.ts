import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fragWeight, PAIR_DAILY_CAP, PairLedger } from '../server/frag-value';
import { MAX_REWIND_MS, rewindCap } from '../server/rewind-cap';
import { ARENA_NET } from '../src/game/arena-data';
import { account, createRoom, pause, player, startServer, testEnv, until, type Player, type TestServer } from './helpers/server';

testEnv('rules');
let server: TestServer;
let alice = '';
const { sqlite } = await import('../server/sqlite');
before(async () => {
  alice = await account('alice', 'AliceRules');
  server = await startServer({ MAX_WS_PER_IP: '80' });
});
after(async () => { await server.stop(); });

const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const seenBy = (viewer: Player, who: Player) => viewer.net.remotes.get(who.net.clientId!);

test('frag value: 15 full, then decaying; duels exempt; shared address starts lower; capped per day', () => {
  const ffa = { duel: false, sharedAddress: false, sameNetwork: false };
  assert.equal(fragWeight(1, ffa), 1);
  assert.equal(fragWeight(15, ffa), 1);
  assert.equal(fragWeight(16, ffa), 0.5);
  assert.equal(fragWeight(21, ffa), 0.25);
  assert.equal(fragWeight(40, { ...ffa, duel: true }), 1);
  assert.equal(fragWeight(16, { ...ffa, duel: true, sameNetwork: true }), 0.5);
  assert.equal(fragWeight(1, { duel: false, sharedAddress: true, sameNetwork: true }), 0.5);
  const ledger = new PairLedger();
  let day1 = 0;
  for (let i = 0; i < 500; i++) day1 += ledger.take('a', 'b', 1, 1_000);
  assert.equal(day1, PAIR_DAILY_CAP);
  assert.equal(ledger.take('b', 'a', 1, 1_000), 1); // each direction has its own allowance
  assert.equal(ledger.take('a', 'b', 1, 86_400_000 + 1), 1); // and a new one tomorrow
});

test('a shot may reach back as far as its shooter can really see, and no further', () => {
  assert.equal(rewindCap(null, 0), MAX_REWIND_MS); // nothing measured yet: as before
  assert.ok(rewindCap(20, 0) < 300);
  for (const rtt of [60, 120, 180]) assert.ok(rewindCap(rtt, 0) >= rtt + 220);
  assert.equal(rewindCap(180, 400), MAX_REWIND_MS);
});

test('someone practising alone is where they say they are, and both start from a server spawn', { timeout: 20_000 }, async () => {
  const roomId = await createRoom(server);
  const a = await player(server, roomId);
  // The client's practice bots killed them: they are across the map, at once.
  const far = ARENA_NET.causeway.spawns.reduce((x, y) => (gap(y, a.pos) > gap(x, a.pos) ? y : x));
  a.teleport({ ...far });
  await pause(400);
  const watcher = await player(server, roomId);
  await until('the waiting player to be reseated', () => a.events.some((e) => e.type === 'respawn' && e.data.reason === 'match'));
  await pause(800);
  const r = seenBy(watcher, a);
  assert.ok(r, 'the waiting player is not visible');
  assert.ok(gap(r.pos, a.pos) < 1.3, `seen at ${JSON.stringify(r.pos)}, really at ${JSON.stringify(a.pos)}`);
  for (const p of [a, watcher]) assert.ok(ARENA_NET.causeway.spawns.some((s) => gap(s, p.pos) < 2.5), 'not at a spawn');
  // With company, a jump like that is refused again.
  const near = { ...a.pos };
  a.teleport({ ...ARENA_NET.causeway.spawns.reduce((x, y) => (gap(y, near) > gap(x, near) ? y : x)) });
  await pause(300);
  assert.ok(gap(seenBy(watcher, a)!.pos, near) < 2.5);
  a.dispose(); watcher.dispose();
});

test('shots fired with nobody around do not count towards accuracy', { timeout: 40_000 }, async () => {
  const roomId = await createRoom(server, { mapId: 'reactor' });
  const a = await player(server, roomId, alice);
  const sky = () => a.net.sendShot({ x: a.pos.x, y: a.pos.y + 1.6, z: a.pos.z }, { x: 0, y: 1, z: 0 }, 100);
  await pause(3_100);
  for (let i = 0; i < 2; i++) { sky(); await pause(1_350); }
  const others: Player[] = [];
  for (let i = 0; i < 5; i++) others.push(await player(server, roomId));
  await pause(3_200);
  sky();
  // One death puts the match on record.
  for (const o of others) o.approach = a.net.clientId;
  await until('alice to die', () => { for (const o of others) o.shootAt(a.net.clientId!); return a.kills.some((k) => k.victimId === a.net.clientId); }, 25_000);
  a.dispose();
  const record = () => sqlite.prepare('SELECT * FROM instagib_stats WHERE player_id = ?').get('alice') as Record<string, number> | undefined;
  const stats = await until('her record', () => { const r = record(); return r?.total_deaths ? r : null; });
  assert.equal(stats.total_deaths, 1);
  assert.equal(stats.shots_fired, 1);
  for (const o of others) o.dispose();
});

test('spawn protection survives moving and ends on firing; only the victim learns their next spawn', { timeout: 40_000 }, async () => {
  const roomId = await createRoom(server, { mapId: 'reactor' });
  const ps = [await player(server, roomId), await player(server, roomId)];
  await pause(3_200);
  for (let i = 0; i < 4; i++) ps.push(await player(server, roomId));
  const [a] = ps;
  const [x, y] = ps.slice(-2);
  y.net.sendShot({ x: y.pos.x, y: y.pos.y + 1.6, z: y.pos.z }, { x: 0, y: 1, z: 0 }, 50);
  await pause(700); // both have been swaying since they spawned
  assert.ok((seenBy(a, x)?.invulnMs ?? 0) > 0, 'moving ended spawn protection');
  assert.equal(seenBy(a, y)?.invulnMs, 0, 'firing did not end spawn protection');
  await pause(1_200);
  assert.equal(seenBy(a, x)?.invulnMs, 0, 'spawn protection outlived its 1.5 s');
  for (const p of ps.slice(1)) p.approach = a.net.clientId;
  await until('a frag', () => { for (const p of ps) p.shootAt(); return ps[0].kills.length > 0; }, 20_000);
  const k = ps[0].kills[0];
  const victim = ps.find((p) => p.net.clientId === k.victimId)!;
  const own = await until('the victim to hear', () => victim.kills.find((v) => v.t === k.t && v.victimId === k.victimId));
  for (const p of ps) {
    const heard = p.kills.find((v) => v.t === k.t && v.victimId === k.victimId);
    if (!heard || p === victim) continue;
    assert.deepEqual(heard.respawnPos, heard.victimPos);
  }
  assert.notDeepEqual(own.respawnPos, own.victimPos);
  for (const p of ps) p.dispose();
});
