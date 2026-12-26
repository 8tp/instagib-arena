import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { pause, rawClient, startServer, testEnv, type TestServer } from './helpers/server';

testEnv('liveness');
let server: TestServer;
before(async () => { server = await startServer({ MAX_WS_PER_IP: '50' }); });
after(async () => { await server.stop(); });

test('a socket that stops answering is still dropped', { timeout: 30_000 }, async () => {
  const dead = await rawClient(server);
  (dead.ws as unknown as { _autoPong: boolean })._autoPong = false;
  let closed = false;
  dead.ws.on('close', () => { closed = true; });
  await pause(17_000);
  assert.equal(closed, true);
});
