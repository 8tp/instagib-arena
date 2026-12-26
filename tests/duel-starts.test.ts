// A duel opens from the map's two starting places, one each, to the centimetre.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mapById } from '../src/game/arena-map-data';
import type { Vec3 } from '../src/game/types';
import { createRoom, player, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('duel-starts');
let server: TestServer;
before(async () => { server = await startServer({ MAX_WS_PER_IP: '80' }); });
after(async () => { await server.stop(); });

test('both players begin on the two starting places', { timeout: 60_000 }, async () => {
  const [a, b] = mapById('library').duel!;
  const on = (p: Vec3, s: Vec3) => Math.hypot(p.x - s.x, p.z - s.z) < 0.02 && Math.abs(p.y - s.y) < 0.02;
  const roomId = await createRoom(server, { mode: 'duel', mapId: 'library' });
  const one = await player(server, roomId);
  one.hold = true; // standing still: they sway otherwise, each in its own time
  assert.ok(on(one.pos, a) || on(one.pos, b), JSON.stringify(one.pos));
  const two = await player(server, roomId);
  two.hold = true;
  await until('one on each', () => (on(one.pos, a) && on(two.pos, b)) || (on(one.pos, b) && on(two.pos, a)), 10_000);
  one.dispose();
  two.dispose();
});
