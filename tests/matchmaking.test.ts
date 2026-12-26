import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { pickQuickRoom, type QuickRoom } from '../server/matchmaking';
import { rawClient, startServer, testEnv, type TestServer } from './helpers/server';

testEnv('match');
let server: TestServer;
before(async () => { server = await startServer({ MAX_WS_PER_IP: '50' }); });
after(async () => { await server.stop(); });

const room = (id: string, o: Partial<QuickRoom>): QuickRoom & { id: string } => ({
  id, isPublic: true, mode: 'ffa', state: 'active', humans: 1, capacity: 8, openSlots: 7, reserved: false, createdAt: 0, ...o,
});

test('quick match goes where the people are', () => {
  const rooms = [room('quiet', { humans: 1 }), room('vote', { humans: 3, state: 'voting' }), room('tdm', { humans: 2, mode: 'tdm' })];
  assert.equal(pickQuickRoom(rooms, 'any')?.id, 'vote');
  assert.equal(pickQuickRoom(rooms, 'tdm')?.id, 'tdm');
  assert.equal(pickQuickRoom([room('voting', { humans: 2, state: 'voting', createdAt: 1 }), room('live', { humans: 2, createdAt: 2 })], 'any')?.id, 'live');
});

test('quick match skips private, full and abandoned rooms', () => {
  assert.equal(pickQuickRoom([room('p', { isPublic: false }), room('f', { openSlots: 0 }), room('e', { humans: 0 })], 'any'), null);
  assert.equal(pickQuickRoom([room('r', { humans: 0, reserved: true })], 'any')?.id, 'r');
});

test('a player who quick matches during a map vote joins that room', async () => {
  const a = await rawClient(server);
  a.send({ type: 'create', mode: 'duel', isPublic: true });
  const { roomId } = await a.wait('created');
  const b = await rawClient(server);
  a.send({ type: 'join', roomId });
  await a.wait('joined');
  b.send({ type: 'join', roomId });
  await b.wait('joined');
  b.send({ type: 'leave' }); // a casual duel ends on a forfeit and opens the vote
  await a.wait('vote-start');
  const c = await rawClient(server);
  c.send({ type: 'quickmatch', mode: 'any' });
  assert.equal((await c.wait('matched')).roomId, roomId);
  c.send({ type: 'join', roomId });
  assert.equal((await c.wait('joined')).state, 'voting');
  for (const x of [a, b, c]) x.ws.close();
});
