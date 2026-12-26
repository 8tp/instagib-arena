import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { pause, rawClient, startServer, testEnv, type TestServer } from './helpers/server';

testEnv('presence');
let server: TestServer;
before(async () => { server = await startServer({ MAX_WS_PER_IP: '50' }); });
after(async () => { await server.stop(); });
const online = async () => ((await (await fetch(`${server.http}/api/live`)).json()) as { online: number }).online;

test('a silent background tab stays connected, is not counted online, and gets no lobby traffic', { timeout: 30_000 }, async () => {
  const front = await rawClient(server);
  const back = await rawClient(server);
  for (const c of [front, back]) c.send({ type: 'list' });
  await back.wait('presence');
  let closed = false;
  back.ws.on('close', () => { closed = true; });
  assert.equal(await online(), 2);
  back.send({ type: 'visible', on: false });
  await pause(400);
  assert.equal(await online(), 1);
  assert.equal(front.last('presence').online, 1);
  const seen = back.messages.length;
  const keepAlive = setInterval(() => front.send({ type: 'ping', ts: 1 }), 1_000);
  await pause(16_000); // past the 10 s silence limit, with a sweep to spare
  clearInterval(keepAlive);
  assert.equal(closed, false);
  assert.equal(back.messages.length, seen);
  back.send({ type: 'visible', on: true });
  back.send({ type: 'list' });
  await pause(400);
  assert.equal(await online(), 2);
  assert.ok(back.messages.length > seen);
  front.ws.close(); back.ws.close();
});
