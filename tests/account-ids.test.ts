// Boards and replies carry account IDs. They tell players apart and open nothing:
// not in place of a name, not as a session, not as a seat in a match.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { account, createRoom, ORIGIN, rawClient, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('account-ids');
const { createGuest } = await import('../server/guests');

const RED = '11111111-aaaa-4aaa-8aaa-111111111111', BLUE = '22222222-bbbb-4bbb-8bbb-222222222222';
const GUEST = createGuest('Visitor');
let server: TestServer;
let red: string, blue: string;
before(async () => {
  server = await startServer();
  red = await account(RED, 'Red');
  blue = await account(BLUE, 'Blue');
});
after(() => server?.stop());

const ask = async (path: string, cookie = '', body?: object): Promise<{ status: number; json: any }> => {
  const res = await fetch(`${server.http}/api${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Cookie: `igsession=${cookie}` },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
};
const spellings = [BLUE, GUEST, `guest:${GUEST}`, `guest:${BLUE}`];

test('an ID in place of a name finds nobody', async () => {
  assert.equal((await ask('/players/Blue/card')).status, 200, 'the name does');
  for (const id of spellings) {
    const there = encodeURIComponent(id);
    assert.equal((await ask(`/players/${there}/card`)).status, 404, `card of ${id}`);
    assert.equal((await ask(`/players/${there}/inventory`, red)).status, 404, `inventory of ${id}`);
    assert.match((await ask('/friends/add', red, { name: id })).json.error, /^(not_found|bad_request)$/, `friend ${id}`);
    const offer = await ask('/trades/offer', red, { to: id, giveItems: [], giveCredits: 1, getItems: [], getCredits: 0 });
    assert.equal(offer.json.error, 'no_player', `trade with ${id}`);
    assert.notEqual((await ask('/auth/login', '', { username: id, password: '' })).json.ok, true, `sign in as ${id}`);
  }
});

test('an ID is no session', async () => {
  assert.equal((await ask('/auth/me', blue)).json.user.username, 'Blue', 'the session is');
  for (const id of spellings) {
    const me = await ask('/auth/me', encodeURIComponent(id));
    assert.ok(!me.json.user, `signed in with ${id}`);
    assert.equal((await ask('/friends', encodeURIComponent(id))).status, 401);
  }
});

test('an ID takes over no seat in a match', async () => {
  const roomId = await createRoom(server);
  const theirs = await rawClient(server, blue);
  const { resumeToken } = await theirs.wait('welcome');
  theirs.send({ type: 'join', roomId, name: 'x' });
  await theirs.wait('joined');
  theirs.ws.terminate(); // the seat is held for them now
  // No such room: only a token that opens the seat gets in.
  const back = async (cookie: string, token: string): Promise<string> => {
    const c = await rawClient(server, cookie);
    c.send({ type: 'resume', token, roomId: 'nowhere', name: 'x' });
    const reply = await until('an answer', () => c.last('joined') ?? c.last('join-failed'));
    if (reply.type !== 'joined') c.ws.terminate();
    return reply.type;
  };
  for (const cookie of ['', red, blue]) for (const token of [BLUE, theirs.id]) assert.equal(await back(cookie, token), 'join-failed');
  assert.equal(await back(blue, resumeToken), 'joined', 'the token does');
});
