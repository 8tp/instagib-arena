// The smaller snapshot says exactly what the old one says: same values, same players,
// also while people come, go and come back.
//   node --import tsx --test tests/snapshot-frame.test.ts
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ONLINE_MAP_POOL } from '../src/game/arena-data';
import { decodeState, encodeState, encodeStateSeats, toView, type BinStatePlayer } from '../src/game/netcodec';
import { account, createRoom, pause, player, rawClient, startServer, testEnv, until, type RawClient, type TestServer } from './helpers/server';

testEnv('snapshot-frame');

const pick = (list: number[]) => list[Math.floor(Math.random() * list.length)];
const seatsOf = (players: BinStatePlayer[]) => new Map(players.map((p) => [p.seat!, p.id]));

test('every value comes out as it does from the old frame', () => {
  for (let round = 0; round < 3_000; round++) {
    const near = () => pick([0, -0.002, 1e-9, 300, -300, NaN, (Math.random() - 0.5) * 80, (Math.random() - 0.5) * 80]);
    const whole = () => pick([0, 1, 127, 128, 16_383, 16_384, 65_535, 70_000, -3, 12.7, Math.floor(Math.random() * 400)]);
    const players = Array.from({ length: Math.floor(Math.random() * 10) }, (_, i): BinStatePlayer => ({
      id: Math.random().toString(36).slice(2, 10), seat: pick([0, 20, 200]) + i, x: near(), y: near(), z: near(), yaw: near(), pitch: near(),
      frags: whole(), deaths: whole(), invulnMs: whole(), ping: whole(),
    }));
    const t = pick([0, 2 ** 32 - 1, 2 ** 32, 1_790_000_000_000, Date.now()]);
    const resumeAt = pick([0, Date.now() + 7_000]);
    const small = encodeStateSeats(t, players, resumeAt);
    assert.deepEqual(decodeState(toView(small), seatsOf(players)), decodeState(toView(encodeState(t, players, resumeAt))));
    for (let cut = 0; cut < small.length; cut++) assert.equal(decodeState(toView(small.slice(0, cut)), seatsOf(players)), null, `cut to ${cut}`);
  }
});

test('a number nobody has is left out, not guessed', () => {
  const row = { x: 1, y: 2, z: 3, yaw: 0, pitch: 0, frags: 1, deaths: 2, invulnMs: 0, ping: 30 };
  const frame = encodeStateSeats(5, [{ ...row, id: 'a', seat: 0 }, { ...row, id: 'b', seat: 1 }], 0);
  assert.deepEqual(decodeState(toView(frame), new Map([[1, 'b']]))!.players.map((p) => p.id), ['b']);
  assert.deepEqual(decodeState(toView(frame))!.players, []);
});

let server: TestServer;
before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

// Somebody watching, with the client of today or the one from before.
type Watcher = RawClient & { frames: Map<number, BinStatePlayer[]>; bytes: number; tags: Set<number> };
async function watcher(roomId: string, seats: boolean): Promise<Watcher> {
  const c = await rawClient(server, '', null) as Watcher;
  c.frames = new Map(); c.bytes = 0; c.tags = new Set();
  const names = new Map<number, string>();
  c.ws.on('message', (raw, binary) => {
    const data = raw as Buffer;
    if (!binary) {
      const m = JSON.parse(data.toString());
      if (m.type !== 'meta') return;
      names.clear();
      for (const p of m.players) names.set(p.seat, p.id);
      assert.equal(names.size, m.players.length, 'a number of their own each');
      return;
    }
    const s = decodeState(toView(data), names)!;
    c.frames.set(s.t, s.players); c.bytes += data.length; c.tags.add(data[0]);
  });
  c.send({ type: 'hello', maps: ONLINE_MAP_POOL, ...(seats && { seats: true }) });
  c.send({ type: 'spectate', roomId });
  await c.wait('spectating');
  return c;
}

test('both clients see the same match, whoever comes and goes', { timeout: 120_000 }, async () => {
  const room = await createRoom(server, { mode: 'ffa', isPublic: true });
  const first = await player(server, room, await account('seat_a', 'SeatA'));
  const [old, now] = [await watcher(room, false), await watcher(room, true)];
  const people = [first];
  for (let i = 0; i < 4; i++) { people.push(await player(server, room, i % 2 ? await account(`seat_${i}`, `Seat${i}`) : '')); await pause(150); }
  people[1].dispose(); // leaves: the number goes to the next one
  await pause(200);
  people.push(await player(server, room));
  const dropped = people[2];
  const before = dropped.net.clientId;
  (dropped.net as unknown as { ws: { close: () => void } }).ws.close(); // and this one comes back under a new id
  await until('back in the match', () => dropped.joins > 1 && dropped.net.clientId && dropped.net.clientId !== before);
  first.approach = 'nearest';
  for (let i = 0; i < 40; i++) { first.shootAt(); await pause(50); }
  // Its own client places everybody where the server says they are.
  await until('every name on a body', () => first.net.remotes.size >= 5 && [...first.net.remotes.values()].every((r) => r.name));

  const common = [...now.frames.keys()].filter((t) => old.frames.has(t));
  assert.ok(common.length > 60, `${common.length} frames to compare`);
  const all = new Set<string>();
  for (const t of common) { assert.deepEqual(now.frames.get(t), old.frames.get(t)); for (const p of now.frames.get(t)!) all.add(p.id); }
  assert.ok(all.size >= 8, `${all.size} different players in them`);
  assert.deepEqual([[...old.tags], [...now.tags]], [[3], [5]]);
  const each = (c: Watcher) => c.bytes / c.frames.size;
  assert.ok(each(now) < each(old) * 0.62, `${each(now)} bytes a frame against ${each(old)}`);
});
