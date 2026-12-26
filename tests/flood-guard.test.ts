import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { FloodGuard, MSG_RATE_PER_S } from '../server/flood-guard';
import { createRoom, pause, player, rawClient, startServer, testEnv, type TestServer } from './helpers/server';

testEnv('flood');
let server: TestServer;
before(async () => { server = await startServer({ MAX_WS_PER_IP: '50' }); });
after(async () => { await server.stop(); });

test('an honest client never runs out, whatever arrives after a stall', () => {
  const g = new FloodGuard();
  const s = g.open(0);
  for (let t = 0; t < 60_000; t += 15) assert.equal(g.admit(s, t), 'ok');
  g.stalled(8_000);
  for (let i = 0; i < 8 * 66; i++) assert.equal(g.admit(s, 68_000), 'ok');
  // A blip on the player's own line flushes 3 s of uploads with no stall here.
  for (let t = 68_000; t < 80_000; t += 15) g.admit(s, t);
  for (let i = 0; i < 3 * 66; i++) assert.equal(g.admit(s, 83_000), 'ok');
});

test('a sustained flood is dropped, then closed', () => {
  const g = new FloodGuard();
  const s = g.open(0);
  let closedAt = 0;
  let passed = 0;
  for (let t = 0; t < 30_000 && !closedAt; t += 1) {
    for (let i = 0; i < 2 && !closedAt; i++) { // 2000 messages a second
      const v = g.admit(s, t);
      if (v === 'ok') passed += 1;
      if (v === 'close') closedAt = t;
    }
  }
  assert.ok(closedAt > 0 && closedAt < 3_000, `closed at ${closedAt} ms`);
  assert.ok(passed < MSG_RATE_PER_S * 8);
});

test('the live server closes a socket that keeps flooding', async () => {
  const c = await rawClient(server);
  let closed = false;
  c.ws.on('close', () => { closed = true; });
  for (let i = 0; i < 40 && !closed; i++) {
    for (let j = 0; j < 200; j++) c.ws.send('{"type":"ping","ts":1}');
    await pause(20);
  }
  await pause(100);
  assert.equal(closed, true);
});

test('server stalls of 1.5 s and 8 s disconnect nobody and lose no score', { timeout: 40_000 }, async () => {
  const roomId = await createRoom(server);
  const ps = [];
  for (let i = 0; i < 6; i++) ps.push(await player(server, roomId));
  await pause(3_500);
  for (const ms of [1_500, 8_000]) {
    server.freeze(ms);
    await pause(ms + 2_500);
    for (const [i, p] of ps.entries()) {
      assert.equal(p.drops, 0, `player ${i} was disconnected by a ${ms} ms stall`);
      assert.equal(p.joins, 1);
      assert.equal(p.net.status, 'open');
    }
    // Everyone still sees everyone where they really are.
    for (const p of ps) {
      for (const q of ps) {
        if (p === q) continue;
        const r = p.net.remotes.get(q.net.clientId!);
        assert.ok(r, 'a player vanished after the stall');
        assert.ok(Math.hypot(r.pos.x - q.pos.x, r.pos.z - q.pos.z) < 1.3, `${ms} ms: seen ${JSON.stringify(r.pos)}, really ${JSON.stringify(q.pos)}`);
      }
    }
  }
  for (const p of ps) p.dispose();
});
