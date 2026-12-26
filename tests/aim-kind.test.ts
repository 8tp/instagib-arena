// Who plays with a controller: found out without flickering, told once, shown to everybody.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { AimWatch } from '../src/game/aim-kind';
import type { RankedLine } from '../src/game/ranked-line';
import { account, createRoom, pause, player, rawClient, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('aim-kind');
let server: TestServer;
before(async () => { server = await startServer({ MAX_WS_PER_IP: '80' }); });
after(async () => { await server.stop(); });

test('the mouse counts at once, a controller after three seconds of nothing else', () => {
  const w = new AimWatch();
  for (let t = 1000; t < 3900; t += 100) w.pad(t);
  assert.equal(w.kind, 'keys');
  w.other(3900); // a key in between: from the start again
  for (let t = 4000; t < 7000; t += 100) w.pad(t);
  assert.equal(w.kind, 'keys');
  w.pad(7000);
  assert.equal(w.kind, 'pad');
  w.other(7100); // a line in the chat, typed: still a controller
  w.pad(7200);
  assert.deepEqual([w.kind, w.otherAt], ['pad', 7100]);
  w.mouse(7300);
  assert.equal(w.kind, 'keys');
  assert.equal(new AimWatch('pad').kind, 'pad'); // pressed Play with it
});

test('everybody in the match sees it, on the board and on the killcam, and never on a bot', { timeout: 60_000 }, async () => {
  const roomId = await createRoom(server, { isPublic: true, mapId: 'reactor' });
  const a = await player(server, roomId, await account('pad-ann', 'PadAnn'));
  const b = await player(server, roomId, await account('pad-ben', 'PadBen'));
  const of = (id: string) => b.net.roster().find((r) => r.id === id)?.aim ?? 'keys';
  assert.equal(of(a.net.clientId!), 'keys');
  a.net.setAim('pad');
  await until('ben to see it', () => of(a.net.clientId!) === 'pad' && b.net.remotes.get(a.net.clientId!)?.aim === 'pad');
  assert.equal(a.net.localAim, 'pad');
  assert.deepEqual(b.net.roster().filter((r) => r.bot && r.aim), []);
  a.net.setLocalCard({ name: 'x', level: 1, style: 'card.slate', stats: [], aim: 'touch' });
  a.approach = b.net.clientId;
  b.approach = a.net.clientId;
  const kill = await until('a frag', () => { a.shootAt(b.net.clientId!); return b.kills.find((k) => k.killerId === a.net.clientId); }, 30_000);
  assert.equal(kill.killerCard?.aim, 'pad'); // the server's word, not the card's
  a.net.refreshIdentity(); // the line drops: the next one says it again
  await until('ann to be back', () => a.joins === 2, 6_000);
  await until('ben to see it again', () => of(a.net.clientId!) === 'pad');
  a.net.setAim('keys');
  await until('the mouse, at once', () => of(a.net.clientId!) === 'keys');
  a.dispose(); b.dispose();
});

test('nonsense is mouse and keys, and nobody makes the room busy with it', { timeout: 30_000 }, async () => {
  const roomId = await createRoom(server);
  const [a, b] = [await rawClient(server), await rawClient(server)];
  for (const c of [a, b]) { c.send({ type: 'join', roomId }); await c.wait('joined'); }
  await pause(300);
  const news = () => b.messages.filter((m) => m.type === 'meta').length;
  const was = news();
  for (const kind of ['mouse', 7, null, {}]) a.send({ type: 'aim', kind });
  await pause(200);
  assert.equal(news(), was);
  for (let i = 0; i < 20; i++) a.send({ type: 'aim', kind: i % 2 ? 'keys' : 'pad' });
  await pause(300);
  assert.ok(news() - was <= 2, `${news() - was}`);
});

test('match found: with what the other one searches', { timeout: 30_000 }, async () => {
  const [a, b] = [await rawClient(server, await account('pad-cat', 'PadCat')), await rawClient(server, await account('pad-dot', 'PadDot'))];
  a.send({ type: 'ranked-queue', ready: true, aim: 'pad' } satisfies Parameters<Parameters<RankedLine['open']>[0]>[0]);
  b.send({ type: 'ranked-queue', ready: true });
  const [forA, forB] = [await a.wait('ranked-found', 8_000), await b.wait('ranked-found', 8_000)];
  assert.deepEqual([forA.opponent.aim ?? 'keys', forB.opponent.aim], ['keys', 'pad']);
});
