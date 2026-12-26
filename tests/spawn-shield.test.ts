// The 1.5 seconds nobody can be hit in after appearing. Before a match the countdown holds
// everybody still, so they start when it ends, whoever loaded first.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { decodeState, toView } from '../src/game/netcodec';
import { pairs } from './helpers/ranked';
import { createRoom, rawClient, startServer, testEnv, until, type RawClient, type TestServer } from './helpers/server';

testEnv('spawn-shield');
let server: TestServer;
before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });
const pair = pairs(() => server);

const SHIELD = 1_500;
type Sees = RawClient & { shields: Map<string, number> }; // id → when it ends, on the server's clock, as the newest frame has it
function sees(c: RawClient): Sees {
  const s = Object.assign(c, { shields: new Map<string, number>() });
  c.ws.on('message', (raw, binary) => {
    if (!binary) return;
    const f = decodeState(toView(raw as Buffer))!;
    s.shields = new Map(f.players.map((p) => [p.id, p.invulnMs && f.t + p.invulnMs]));
  });
  return s;
}
async function join(roomId: string, cookie = '', ask: object = { type: 'join' }): Promise<{ c: Sees; at: number; resumeAt: number; token: string }> {
  const c = sees(await rawClient(server, cookie));
  const { resumeToken: token } = await c.wait('welcome');
  c.send({ roomId, ...ask });
  const { resumeAt } = await c.wait('joined');
  return { c, at: Date.now(), resumeAt, token };
}
const shield = (by: Sees, of: Sees) => until('the shield in a frame', () => by.shields.get(of.id));

test('the first one in a room with bots has the whole shield after the countdown', async () => {
  const a = await join(await createRoom(server, { bots: true }));
  assert.ok(a.resumeAt > a.at, 'a countdown');
  assert.equal(await shield(a.c, a.c), a.resumeAt + SHIELD);
  const b = await join(a.c.last('joined').roomId); // a moment later, still in it
  assert.equal(b.resumeAt, a.resumeAt);
  assert.equal(await shield(a.c, b.c), a.resumeAt + SHIELD, 'and so has the next one');
  a.c.ws.close(); b.c.ws.close();
});

for (const [what, start] of [
  ['a duel', async () => { const roomId = await createRoom(server, { mode: 'duel', capacity: 2 }); return [roomId, '', '']; }],
  ['a ranked duel', async () => { const { roomId, a, b } = await pair(); return [roomId, a.cookie, b.cookie]; }],
] as const) {
  test(`${what}: both shields end together, also after a lost connection`, async () => {
    const [roomId, one, two] = await start();
    const a = await join(roomId, one);
    const b = await join(roomId, two);
    assert.ok(b.resumeAt > b.at, 'a countdown');
    const end = b.resumeAt + SHIELD;
    for (const by of [a.c, b.c]) assert.deepEqual([await shield(by, b.c), by.shields.get(a.c.id)], [end, end]);
    b.c.ws.terminate();
    const back = await join(roomId, two, { type: 'resume', token: b.token });
    assert.ok(back.resumeAt === b.resumeAt && back.at < back.resumeAt, 'back in the same countdown');
    assert.deepEqual([await shield(a.c, back.c), a.c.shields.get(a.c.id)], [end, end]);
    a.c.ws.close(); back.c.ws.close();
  });
}

test('into a match that runs, and back into it, the shield counts from that moment', { timeout: 20_000 }, async () => {
  const roomId = await createRoom(server);
  const a = await join(roomId);
  const b = await join(roomId);
  await until('the start', () => Date.now() > b.resumeAt + SHIELD, 8_000);
  await until('no shields left', () => a.c.shields.get(a.c.id) === 0 && a.c.shields.get(b.c.id) === 0);
  const late = await join(roomId);
  assert.ok(late.resumeAt < late.at, 'no new countdown');
  const from = (await shield(a.c, late.c)) - SHIELD;
  assert.ok(from <= late.at + 5 && from > late.at - 1_000, `${from - late.at} ms from the answer`);
  assert.equal(a.c.shields.get(a.c.id), 0, 'nobody else gets one');
  late.c.ws.terminate();
  const back = await join(roomId, '', { type: 'resume', token: late.token });
  const again = (await shield(a.c, back.c)) - SHIELD;
  assert.ok(again > from && again <= back.at + 5 && again > back.at - 1_000, `${again - back.at} ms from the answer`);
  for (const x of [a, b, back]) x.c.ws.close();
});
