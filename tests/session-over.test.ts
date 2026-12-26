// A connection belongs to the session it came with. When that one is over (signed out, a new
// password, too many newer ones), it is out of the Drive-in at once and nothing it still sends
// counts; a match that is running goes on to its end.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';
import { WebSocketServer } from 'ws';
import type { HubPerson } from '../src/game/hub/protocol';
import { ORIGIN, pause, rawClient, testEnv, until, type RawClient, type TestServer } from './helpers/server';

testEnv('session-over');
const { attachInstagibWs } = await import('../server/instagib-game');
const { authRouter } = await import('../server/auth');
const { passwordRouter, makeLink } = await import('../server/password-reset');
const db = await import('../server/db');
const { createGuest } = await import('../server/guests');
const { deleteAccount } = await import('../server/account-delete');
const { sqlite } = await import('../server/sqlite');
const { cookies, coinsOf, enter, lock, nameOf, next, ownerOf, post, sitDown, thing, trader } = await import('./helpers/hub');

let server: TestServer;
let game: ReturnType<typeof attachInstagibWs>;
const http = createServer(express().use(cookieParser(), express.json()).use('/api', authRouter).use('/api', passwordRouter));
before(async () => {
  game = attachInstagibWs(new WebSocketServer({ server: http }));
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  const { port } = http.address() as AddressInfo;
  server = { ws: `ws://127.0.0.1:${port}`, http: `http://127.0.0.1:${port}` } as TestServer;
});
after(() => { game.close(); http.closeAllConnections(); http.close(); setTimeout(() => process.exit(), 200).unref(); });

const signIn = (id: string): string => {
  const token = randomBytes(32).toString('base64url');
  db.createSession(token, id, Date.now());
  return token;
};
const closed = (c: RawClient): Promise<unknown> => until('the line is cut', () => c.ws.readyState === c.ws.CLOSED);
const play = async (id: string, roomId?: string): Promise<RawClient> => { // into a match: a new one, or that one
  const c = await rawClient(server, cookies[id]);
  if (!roomId) c.send({ type: 'create', mode: 'ffa', isPublic: false, bots: false });
  c.send({ type: 'join', roomId: roomId ?? (await c.wait('created')).roomId });
  await c.wait('joined');
  return c;
};
const isOpen = (c: RawClient): boolean => c.ws.readyState === c.ws.OPEN;
const here = async (): Promise<string[]> => { // who is in the Plaza, as somebody new sees it
  const c = await enter(server);
  const names = (c.last('meta').players as HubPerson[]).filter((p) => p.id !== c.id).map((p) => p.name);
  c.ws.close();
  return names;
};

test('signed out on one page: the other one is out of a trade that was agreed to, and says nothing any more', { timeout: 30_000 }, async () => {
  const [ann, bob] = [await trader(), await trader()];
  const hat = thing(ann);
  const [a, b] = [await enter(server, ann), await enter(server, bob)];
  const menu = await rawClient(server, cookies[ann]);
  const phone = await rawClient(server, signIn(ann)); // she is signed in there too
  const id = await sitDown(a, b);
  const no = await lock(a, b, id, [hat], [], 300);
  b.send({ type: 'hub-confirm', id, no });
  await next(a, 'hub-trade', (m) => m.they.confirmed);

  assert.equal((await post(server, ann, 'auth/logout', {})).status, 200);
  a.send({ type: 'hub-confirm', id, no });
  assert.deepEqual([(await next(b, 'hub-trade-end')).why, (await next(a, 'hub-out')).why], ['left', 'closed']);
  await next(b, 'peer-left', (m) => m.clientId === a.id);
  await Promise.all([closed(a), closed(menu)]);
  assert.deepEqual([ownerOf(hat), coinsOf(ann), coinsOf(bob), isOpen(phone), isOpen(b)], [ann, 1000, 1000, true, true]);
  // The browser comes back with the cookie it had: nobody.
  const back = await enter(server, ann);
  assert.equal((back.last('meta').players as HubPerson[]).find((p) => p.id === back.id)?.guest, true);
  for (const c of [b, back, phone]) c.ws.close();
});

test('what was sent before the line is cut is not read after it', { timeout: 30_000 }, async () => {
  const [ann, bob] = [await trader(), await trader()];
  const hat = thing(ann);
  const [a, b] = [await enter(server, ann), await enter(server, bob)];
  const id = await sitDown(a, b);
  const no = await lock(a, b, id, [hat], []);
  b.send({ type: 'hub-confirm', id, no });
  await next(a, 'hub-trade', (m) => m.they.confirmed);
  // In the same moment, in both orders the server could read them.
  for (let i = 0; i < 20; i++) a.send({ type: 'chat', text: 'x' });
  db.deleteSession(cookies[ann]);
  a.send({ type: 'hub-confirm', id, no });
  a.send({ type: 'hub-enter' });
  await closed(a);
  assert.deepEqual([ownerOf(hat), a.messages.filter((m) => m.type === 'joined').length], [ann, 1]);
  assert.deepEqual((await here()).filter((n) => n === nameOf(ann)), []);
  b.ws.close();
});

test('a match that is running goes on as it is, and nothing after it', { timeout: 30_000 }, async () => {
  const [ann, bob, cat] = [await trader(), await trader(), await trader()];
  const a = await play(ann);
  const room = a.last('joined').roomId as string;
  const [b, c] = [await play(bob, room), await play(cat, room)];
  assert.equal(b.last('joined').state, 'active');
  db.deleteSession(cookies[ann]);
  db.deleteSession(cookies[cat]);
  a.send({ type: 'chat', text: 'still here' });
  const said = await next(b, 'chat', (m) => m.text === 'still here');
  assert.deepEqual([said.name, isOpen(a), isOpen(c)], [nameOf(ann), true, true]);
  // From the match straight into the Drive-in: not as Ann.
  a.send({ type: 'hub-enter' });
  await closed(a);
  assert.deepEqual([a.last('joined').roomId, (await here()).includes(nameOf(ann))], [room, false]);
  // Or out of it, and then something else.
  c.send({ type: 'leave' });
  c.send({ type: 'list' });
  await closed(c);
  assert.equal(c.last('rooms'), undefined);
  b.ws.close();
});

test('the match is over while nobody says anything: the line goes with the next look round', { timeout: 30_000 }, async () => {
  const ann = await trader();
  const a = await play(ann);
  db.deleteSession(cookies[ann]);
  a.send({ type: 'leave' });
  await until('cut', () => !isOpen(a), 7_000);
});

test('a guest who signs up stays connected, and is out when that session ends', { timeout: 30_000 }, async () => {
  const guest = createGuest('Newbie_S');
  const old = signIn(guest);
  cookies[guest] = old;
  const g = await enter(server, guest);
  const r = await post(server, guest, 'auth/claim', { username: 'Signed_S', password: 'a-good-password' });
  assert.equal(r.status, 200, await r.clone().text());
  cookies[guest] = /igsession=([^;]+)/.exec(r.headers.getSetCookie().join(';'))![1];
  await pause(200);
  assert.deepEqual([isOpen(g), g.last('hub-out'), db.userIdFromSession(old)], [true, undefined, '']);
  await post(server, guest, 'auth/logout', {});
  await closed(g);
});

test('the ninth sign-in ends the first session, and with it its connections', { timeout: 30_000 }, async () => {
  const ann = await trader();
  const a = await enter(server, ann);
  for (let i = 0; i < 7; i++) signIn(ann);
  await pause(100);
  assert.ok(isOpen(a));
  signIn(ann);
  assert.equal((await next(a, 'hub-out')).why, 'closed');
  await closed(a);
});

test('a new password: every connection is out at once; an account deleted; a session ended by another process', { timeout: 30_000 }, async () => {
  const [ann, bob, cat] = [await trader(), await trader(), await trader()];
  const [a, a2, b, c] = [await enter(server, ann), await rawClient(server, signIn(ann)), await enter(server, bob), await enter(server, cat)];
  const hat = thing(bob);
  const id = await sitDown(a, b);
  const no = await lock(a, b, id, [], [hat]);
  a.send({ type: 'hub-confirm', id, no });
  await next(b, 'hub-trade', (m) => m.they.confirmed);
  const r = await fetch(`${server.http}/api/auth/reset`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify({ token: makeLink(ann, Date.now()), password: 'another-password' }) });
  assert.equal(r.status, 200, await r.text());
  b.send({ type: 'hub-confirm', id, no });
  assert.equal((await next(b, 'hub-trade-end')).why, 'left');
  await Promise.all([closed(a), closed(a2)]);
  assert.equal(ownerOf(hat), bob);

  assert.equal(await deleteAccount(bob), 'ok');
  await closed(b);
  assert.deepEqual((await here()).filter((n) => [nameOf(ann), nameOf(bob)].includes(n)), []);

  sqlite.prepare('DELETE FROM instagib_sessions WHERE user_id = ?').run(cat); // as scripts/set-password.ts does, beside the server
  await until('the next look round', () => c.last('hub-out'), 7_000);
  await closed(c);
});
