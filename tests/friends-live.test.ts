// Friends over the socket: who comes, goes, plays, and where one could join them.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Friend, FriendsList } from '../src/game/friends';
import { account, createRoom, ORIGIN, pause, player, rawClient, startServer, testEnv, until, type RawClient, type TestServer } from './helpers/server';

testEnv('friends-live');
const { sqlite } = await import('../server/sqlite');
let server: TestServer;
const cookies: Record<string, string> = {};
const names: Record<string, string> = { ann: 'AnnReg', bob: 'BobReg', cat: 'CatReg', dan: 'DanReg', eve: 'EveReg', fay: 'FayReg', gus: 'GusReg' };
before(async () => {
  server = await startServer();
  for (const [id, name] of Object.entries(names)) cookies[id] = await account(id, name);
  const row = sqlite.prepare("INSERT INTO instagib_friends VALUES (?, ?, 'friend', 0)");
  for (const [a, b] of [['ann', 'bob'], ['ann', 'cat'], ['ann', 'dan'], ['ann', 'fay'], ['ann', 'gus']]) { row.run(a, b); row.run(b, a); }
});
after(async () => { await server.stop(); });

const post = async (who: string, action: string, body: object) => (await fetch(`${server.http}/api/friends/${action}`, {
  method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Cookie: `igsession=${cookies[who]}` }, body: JSON.stringify(body),
})).json();
const list = async (who: string): Promise<FriendsList> => (await fetch(`${server.http}/api/friends`, { headers: { Cookie: `igsession=${cookies[who]}` } })).json();
const row = async (who: string, friend: string) => (await list(who)).friends.find((f) => f.name === names[friend]) as Friend;
const state = ({ online, inMatch, join }: Friend) => ({ online, inMatch, join });
const menu = async (who: string) => {
  const c = await rawClient(server, cookies[who]);
  c.send({ type: 'list' });
  await c.wait('friends');
  return c;
};
const news = (c: RawClient, friend: string) => c.messages.filter((m) => m.type === 'friend' && m.name === names[friend]).map(({ online, inMatch, join }) => ({ online, inMatch, join }));
// The socket said it last, and a fresh read says the same.
const told = async (c: RawClient, friend: string, want: object, ms = 3_000) => {
  await until(`${friend}: ${JSON.stringify(want)}`, () => JSON.stringify(news(c, friend).at(-1)) === JSON.stringify(want), ms);
  assert.deepEqual(state(await row('ann', friend)), want);
};
const ONLINE = { online: true, inMatch: false, join: null };
const PLAYING = { online: true, inMatch: true, join: null };
const OFFLINE = { online: false, inMatch: false, join: null };

test('a request and its answer arrive at once', { timeout: 20_000 }, async () => {
  const ann = await menu('ann'), eve = await menu('eve');
  assert.deepEqual(ann.last('friends'), { type: 'friends', requests: 0 });
  await post('eve', 'add', { name: 'annreg' });
  await until('the request', () => ann.last('friends').requests === 1);
  assert.deepEqual(ann.last('friends'), { type: 'friends', requests: 1, event: 'request', name: 'EveReg' });
  await post('eve', 'cancel', { name: 'AnnReg' });
  await until('it gone', () => ann.last('friends').requests === 0);
  assert.deepEqual(ann.last('friends'), { type: 'friends', requests: 0 });
  await post('eve', 'add', { name: 'AnnReg' });
  await post('ann', 'accept', { name: 'EveReg' });
  await until('the answer', () => eve.last('friends').event);
  assert.deepEqual(eve.last('friends'), { type: 'friends', requests: 0, event: 'accepted', name: 'AnnReg' });
  assert.deepEqual((await list('eve')).friends.map((f) => [f.name, f.online]), [['AnnReg', true]]);
  await post('ann', 'block', { name: 'EveReg' });
  await until('no word why', () => !eve.last('friends').event);
  // Declined and blocked look the same from there: nothing arrives, on either side.
  const seen = [ann.messages, eve.messages].map((m) => m.filter((x) => x.type.startsWith('friend')).length);
  assert.equal((await post('eve', 'add', { name: 'AnnReg' })).result, 'sent');
  await pause(400);
  assert.deepEqual([ann.messages, eve.messages].map((m) => m.filter((x) => x.type.startsWith('friend')).length), seen);
  for (const c of [ann, eve]) c.ws.close();
});

test('only the people concerned hear of it, guests nothing at all', { timeout: 20_000 }, async () => {
  const guest = await rawClient(server);
  guest.send({ type: 'list' });
  await guest.wait('presence');
  const ann = await menu('ann'), eve = await menu('eve'), bob = await menu('bob');
  await told(ann, 'bob', ONLINE);
  await pause(300);
  assert.deepEqual([guest.messages, eve.messages].map((m) => m.filter((x) => x.type === 'friend').length), [0, 0]);
  assert.equal(guest.messages.filter((m) => m.type === 'friends').length, 0);
  assert.deepEqual(state(await row('bob', 'ann')), ONLINE); // she was there before him: he reads it
  for (const c of [guest, ann, eve, bob]) c.ws.close();
});

test('coming, changing pages, leaving', { timeout: 30_000 }, async () => {
  const ann = await menu('ann');
  assert.deepEqual(state(await row('ann', 'fay')), OFFLINE);
  let fay = await menu('fay');
  await told(ann, 'fay', ONLINE);
  fay.ws.close();
  await pause(1_000);
  fay = await menu('fay'); // reloaded the page
  await pause(4_500);
  assert.deepEqual(news(ann, 'fay'), [ONLINE]);
  fay.ws.close();
  await told(ann, 'fay', OFFLINE, 7_000);
  assert.deepEqual(news(ann, 'fay'), [ONLINE, OFFLINE]);
  ann.ws.close();
});

test('Join only where there is a seat, in a public match that is not ranked', { timeout: 60_000 }, async (t) => {
  const ann = await menu('ann');
  await t.test('public', async () => {
    const roomId = await createRoom(server, { isPublic: true });
    const bob = await player(server, roomId, cookies.bob);
    await told(ann, 'bob', { ...PLAYING, join: roomId });
    const { join } = await row('ann', 'bob');
    const visit = await player(server, join!, cookies.ann); // and it lets her in
    await until('Ann in the match', () => visit.joins === 1);
    visit.dispose(); bob.dispose();
  });
  await t.test('link-only', async () => {
    const roomId = await createRoom(server, { isPublic: false });
    const cat = await player(server, roomId, cookies.cat);
    await told(ann, 'cat', PLAYING);
    assert.ok(!JSON.stringify([ann.messages, await list('ann')]).includes(roomId));
    cat.dispose();
  });
  await t.test('full, and with room again', async () => {
    const roomId = await createRoom(server, { isPublic: true, mode: 'duel', mapId: 'causeway', capacity: 2 });
    const cat = await player(server, roomId, cookies.cat);
    await told(ann, 'cat', { ...PLAYING, join: roomId });
    const other = await player(server, roomId, cookies.eve);
    await told(ann, 'cat', PLAYING);
    const visit = await player(server, roomId, cookies.ann); // too late: the server says so
    await until('the refusal', () => visit.fails.length > 0);
    assert.deepEqual(visit.fails, ['full']);
    visit.dispose(); other.dispose();
    await told(ann, 'cat', { ...PLAYING, join: roomId }, 20_000);
    cat.dispose();
  });
  await t.test('ranked', async () => {
    const queue = [await menu('bob'), await menu('dan')];
    for (const c of queue) c.send({ type: 'ranked-queue' });
    const { roomId } = await queue[0].wait('matched', 10_000);
    const duel = [await player(server, roomId, cookies.bob)];
    await told(ann, 'bob', PLAYING); // even while the other seat is empty
    duel.push(await player(server, roomId, cookies.dan));
    await told(ann, 'dan', PLAYING);
    assert.ok(!JSON.stringify([ann.messages.filter((m) => m.type === 'friend'), await list('ann')]).includes(roomId));
    for (const p of duel) p.dispose();
    for (const c of queue) c.ws.close();
  });
  ann.ws.close();
});

test('appearing offline', { timeout: 30_000 }, async () => {
  const ann = await menu('ann'), gus = await menu('gus');
  await told(ann, 'gus', ONLINE);
  const presence = () => ann.last('presence');
  await until('Gus in the public list', () => presence().players.some((p: { name: string }) => p.name === 'GusReg'));
  const { online } = presence();
  await post('gus', 'settings', { appearOffline: true });
  await told(ann, 'gus', OFFLINE, 1_000);
  await until('Gus out of the public list', () => !JSON.stringify(presence()).includes('GusReg'));
  assert.equal(presence().online, online);
  const match = await player(server, await createRoom(server, { isPublic: true }), cookies.gus);
  await pause(1_000);
  assert.deepEqual(state(await row('ann', 'gus')), OFFLINE);
  assert.deepEqual(news(ann, 'gus'), [ONLINE, OFFLINE]);
  match.dispose();
  const again = await rawClient(server, cookies.gus); // also on a new connection
  await pause(500);
  assert.ok(!JSON.stringify(presence()).includes('GusReg'));
  await post('gus', 'settings', { appearOffline: false });
  await told(ann, 'gus', ONLINE);
  for (const c of [ann, gus, again]) c.ws.close();
});
