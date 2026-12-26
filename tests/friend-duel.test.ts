// "Duel" on a friend: a minute for a yes, and then both are in a private one. What the
// one who asks can never tell apart: no answer, appearing offline, no friend, nobody.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { WebSocket as WsSocket } from 'ws';
import { DUEL_ASK_MS, FriendDuels } from '../server/friend-duel';
import { LobbyClient } from '../src/game/net';
import { RankedLine, type RankedTo } from '../src/game/ranked-line';
import { pairs } from './helpers/ranked';
import { account, createRoom, ORIGIN, pause, player, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('friend-duel');
const { sqlite } = await import('../server/sqlite');
await import('../server/db');
await import('../server/friends');
let server: TestServer;
before(async () => { server = await startServer({ MAX_WS_PER_IP: '80' }); });
after(async () => { for (const l of lobbies) l.dispose(); await server.stop(); });
const lobbies: LobbyClient[] = [];

function table() {
  const inbox = new Map<string, any[]>();
  const friends = new Set(['ann bob', 'bob ann', 'ann cat', 'cat ann']);
  const hidden = new Set<string>();
  const away = new Set<string>(); // no page open
  const started: string[][] = [];
  let can = true;
  const d = new FriendDuels({
    send: (id, m) => {
      if (away.has(id)) return false;
      inbox.set(id, [...(inbox.get(id) ?? []), m]);
      return true;
    },
    nameOf: (id) => id.toUpperCase(),
    reach: (from, name) => (friends.has(`${from} ${name.toLowerCase()}`) && !hidden.has(name.toLowerCase()) ? name.toLowerCase() : null),
    friends: (a, b) => friends.has(`${a} ${b}`),
    start: (_id, players) => { if (can) started.push(players.map((p) => p.conn)); return can; },
  });
  const p = (id: string, n = 1) => ({ id, conn: `${id}-${n}` });
  const last = (id: string) => inbox.get(id)?.at(-1);
  return { d, inbox, friends, hidden, away, started, p, last, cannot: () => { can = false; } };
}

test('asked, and yes: both go, from the page that said it', () => {
  const t = table();
  t.d.ask(t.p('ann'), 'BOB', 1_000);
  const q = t.last('bob');
  assert.deepEqual([q.type, q.name, q.until], ['duel-asked', 'ANN', 1_000 + DUEL_ASK_MS]);
  assert.deepEqual(t.last('ann'), { type: 'duel-waiting', id: q.id, name: 'BOB', until: q.until });
  t.d.reply(t.p('cat'), q.id, true, 0); // not theirs to answer
  assert.equal(t.started.length, 0);
  t.d.reply(t.p('bob', 2), q.id, true, 0);
  assert.deepEqual(t.started, [['ann-1', 'bob-2']]);
  t.d.reply(t.p('bob', 1), q.id, true, 0); // the other tab, a moment later
  t.d.tick(1e9);
  assert.equal(t.started.length, 1);
});

test('no, too late, taken back, asked somebody else, and both at once', () => {
  const t = table();
  t.d.ask(t.p('ann'), 'bob', 0);
  t.d.reply(t.p('bob'), t.last('bob').id, false, 0);
  assert.deepEqual([t.last('ann').why, t.last('bob').why], ['no', 'no']);
  t.d.ask(t.p('bob'), 'ann', 0); // Bob, who said no, may ask any time
  t.d.cancel('bob', 0);
  t.d.ask(t.p('ann'), 'bob', 0);
  t.d.tick(DUEL_ASK_MS);
  assert.equal(t.last('ann').type, 'duel-waiting'); // a yes may still be on its way
  t.d.tick(DUEL_ASK_MS + 400);
  assert.deepEqual([t.last('ann').why, t.last('bob').why], ['late', 'late']);
  const now = DUEL_ASK_MS + 400;
  t.d.ask(t.p('ann'), 'bob', now);
  t.d.ask(t.p('ann'), 'cat', now);
  assert.deepEqual([t.last('bob').why, t.last('cat').type], ['gone', 'duel-asked']);
  t.d.cancel('ann', now);
  assert.equal(t.last('cat').why, 'gone');
  t.d.ask(t.p('ann'), 'bob', now);
  t.d.ask(t.p('bob'), 'ann', now); // Bob asks too: that is a yes
  assert.deepEqual(t.started, [['ann-1', 'bob-1']]);
  // Five a minute.
  for (let i = 0; i < 2; i++) t.d.ask(t.p('ann'), 'cat', now);
  assert.equal(t.last('ann').type, 'duel-waiting');
  t.inbox.get('cat')!.length = 0;
  t.d.ask(t.p('ann'), 'cat', now);
  assert.deepEqual([t.last('ann').why, t.last('cat')], ['often', undefined]);
});

test('after a no, or two without an answer, their questions don’t arrive for five minutes', () => {
  const MIN = 60_000;
  const asks = (t: ReturnType<typeof table>, now: number) => { // does Bob hear it, and what does Ann see?
    const before = t.inbox.get('bob')?.filter((m) => m.type === 'duel-asked').length ?? 0;
    t.d.ask(t.p('ann'), 'bob', now);
    assert.equal(t.last('ann').type, 'duel-waiting');
    return (t.inbox.get('bob')?.filter((m) => m.type === 'duel-asked').length ?? 0) > before;
  };
  const runOut = (t: ReturnType<typeof table>, now: number) => { t.d.tick(now + DUEL_ASK_MS + 400); assert.equal(t.last('ann').why, 'late'); };

  const no = table();
  assert.ok(asks(no, 0));
  no.d.reply(no.p('bob'), no.last('bob').id, false, 0);
  assert.ok(!asks(no, 1 * MIN));
  runOut(no, 1 * MIN); // to Ann it is somebody who doesn't answer
  assert.ok(!asks(no, 4.9 * MIN)); // and asking on doesn't make it longer
  no.d.cancel('ann', 4.9 * MIN);
  no.d.ask(no.p('ann'), 'cat', 4.9 * MIN); // it is between those two only
  assert.equal(no.last('cat').type, 'duel-asked');
  assert.ok(asks(no, 5.1 * MIN));

  const quiet = table();
  assert.ok(asks(quiet, 0));
  runOut(quiet, 0);
  assert.ok(asks(quiet, 2 * MIN)); // once can happen
  quiet.d.cancel('ann', 2 * MIN); // taken back: it was on the screen all the same
  assert.ok(!asks(quiet, 3 * MIN));
  assert.deepEqual([quiet.last('bob').type, quiet.started.length], ['duel-answer', 0]);
  quiet.d.ask(quiet.p('bob'), 'ann', 3 * MIN); // Bob wants one now, and Ann still waits
  assert.deepEqual(quiet.started, [['ann-1', 'bob-1']]);
  assert.ok(asks(quiet, 3.1 * MIN));
  quiet.d.ask(quiet.p('ann'), 'bob', 3.1 * MIN); // pressed twice is one question
  runOut(quiet, 3.1 * MIN);
  assert.ok(asks(quiet, 5 * MIN));

  const yes = table(); // a yes in between: from the start again
  for (const at of [0, 2 * MIN]) {
    assert.ok(asks(yes, at));
    runOut(yes, at);
    assert.ok(asks(yes, at + 1.1 * MIN));
    yes.d.reply(yes.p('bob'), yes.last('bob').id, true, at + 1.1 * MIN);
  }
  const gone = table(); // no page open: nothing they left unanswered
  gone.away.add('bob');
  for (const at of [0, 1.1 * MIN]) { gone.d.ask(gone.p('ann'), 'bob', at); runOut(gone, at); }
  gone.away.delete('bob');
  assert.ok(asks(gone, 2.2 * MIN));
});

test('nobody, hidden, no friend: the same as no answer', () => {
  const said = (set: (t: ReturnType<typeof table>) => void, name: string) => {
    const t = table();
    set(t);
    t.d.ask(t.p('ann'), name, 0);
    for (let s = 1; s <= 62; s++) t.d.tick(s * 1000);
    const heard = [...t.inbox.keys()].filter((id) => id !== 'ann');
    return { ann: t.inbox.get('ann')!.map((m) => ({ ...m, id: '' })), heard };
  };
  const quiet = said(() => {}, 'bob');
  assert.deepEqual(quiet.heard, ['bob']);
  for (const [set, name] of [[(t) => t.hidden.add('bob'), 'bob'], [(t) => { t.friends.delete('ann bob'); t.friends.delete('bob ann'); }, 'bob'], [() => {}, 'zed']] as [(t: ReturnType<typeof table>) => void, string][]) {
    const got = said(set, name);
    assert.deepEqual([got.ann.map((m) => ({ ...m, name: '' })), got.heard], [quiet.ann.map((m) => ({ ...m, name: '' })), []]);
  }
});

test('friends no more, or one of them can’t: it is off for both. An account that goes takes its question along', () => {
  const t = table();
  t.d.ask(t.p('ann'), 'bob', 0);
  t.friends.delete('ann bob');
  t.d.reply(t.p('bob'), t.last('bob').id, true, 0);
  assert.deepEqual([t.started.length, t.last('ann').why, t.last('bob').why], [0, 'gone', 'gone']);
  t.d.ask(t.p('ann'), 'cat', 0);
  t.cannot();
  t.d.reply(t.p('cat'), t.last('cat').id, true, 0);
  assert.equal(t.last('ann').why, 'gone');
  t.d.ask(t.p('ann'), 'cat', 0);
  t.inbox.clear();
  t.d.tell('ann'); t.d.tell('cat'); // a page that has just opened
  assert.deepEqual([t.last('ann').type, t.last('cat').type], ['duel-waiting', 'duel-asked']);
  t.d.forget('cat');
  assert.equal(t.last('ann').why, 'gone');
});

const befriend = (a: string, b: string) => { for (const [x, y] of [[a, b], [b, a]]) sqlite.prepare("INSERT INTO instagib_friends (player_id, target_id, state, at) VALUES (?, ?, 'friend', 0)").run(x, y); };
function page() {
  const line = new RankedLine();
  const did: (RankedTo | 'saved')[] = [];
  line.beforeLeaving(() => { did.push('saved'); });
  line.go = (to) => { did.push(to); };
  return { line, did };
}
async function menu(cookie: string, line: RankedLine): Promise<LobbyClient> {
  const l = new LobbyClient(server.ws, 'x', line);
  lobbies.push(l);
  (globalThis as any).WebSocket = class extends WsSocket { constructor(url: string) { super(url, { origin: ORIGIN, headers: { Cookie: `igsession=${cookie}` } }); } };
  let up = false;
  l.onStatus = (s) => { up = s === 'open'; };
  l.connect();
  await until('the menu', () => up);
  return l;
}

test('from a match with others into a duel, with the real client', { timeout: 60_000 }, async () => {
  const [mia, ned, out] = [await account('mia', 'MiaDuels'), await account('ned', 'NedDuels'), await account('out', 'OutsideR')];
  befriend('mia', 'ned');
  const m = page(), n = page();
  const lobby = await menu(mia, m.line);
  const roomId = await createRoom(server, { isPublic: true, mapId: 'reactor' });
  const [host, pn] = [await player(server, roomId), await player(server, roomId, ned, false, n.line)];
  m.line.duel.ask('nedduels');
  const q = await until('the question', () => n.line.duel.now.asked[0]);
  assert.equal(q.name, 'MiaDuels');
  assert.ok(Math.abs(q.endsAt - Date.now() - DUEL_ASK_MS) < 1_500);
  assert.equal(m.line.duel.now.waiting?.id, q.id);
  // Reloading the menu doesn't lose it.
  m.line.duel.now = { waiting: null, asked: [], why: null };
  lobby.refresh();
  await until('it again', () => m.line.duel.now.waiting);
  n.line.duel.reply(q.id, true);
  await until('both to go', () => m.did.length === 2 && n.did.length === 2);
  assert.deepEqual([m.did[0], n.did], ['saved', m.did]);
  assert.deepEqual([m.line.duel.now, n.line.duel.now], [{ waiting: null, asked: [], why: null }, { waiting: null, asked: [], why: null }]);
  await until('the seat to be free', () => !host.net.roster().some((r) => r.name === 'NedDuels'), 1_500);
  await pause(200);
  assert.equal(sqlite.prepare("SELECT total_games FROM instagib_stats WHERE player_id = 'ned'").pluck().get() ?? 0, 0); // not a lost match
  const to = m.did[1] as RankedTo;
  pn.dispose(); lobby.dispose();
  const [a, b] = [await player(server, to.roomId, mia), await player(server, to.roomId, ned)];
  const joined = a.events.find((e) => e.type === 'joined')!.data;
  assert.deepEqual([joined.mode, joined.ranked, a.mapId], ['duel', false, to.mapId]);
  await until('both there', () => a.net.remotes.size === 1 && b.net.remotes.size === 1);
  const third = await player(server, to.roomId, out);
  assert.deepEqual(third.fails, ['full']);
  for (const p of [host, a, b, third]) p.dispose();
});

test('somebody in a ranked match isn’t asked: a yes would lose it', { timeout: 30_000 }, async () => {
  const m = await pairs(() => server)();
  const pal = await account('pal', 'PalAsks');
  befriend('pal', m.a.id);
  const p = page(), a = page();
  await menu(pal, p.line);
  const [pa, pb] = [await player(server, m.roomId, m.a.cookie, false, a.line), await player(server, m.roomId, m.b.cookie)];
  p.line.duel.ask(m.a.name);
  await until('it to be asked', () => p.line.duel.now.waiting);
  await pause(300);
  assert.deepEqual([a.line.duel.now.asked.length, p.line.duel.now.why], [0, null]);
  for (const x of [pa, pb]) x.dispose();
});

test('appearing offline: they aren’t asked, and the one who asks only sees no answer', { timeout: 20_000 }, async () => {
  const [kim, lee] = [await account('kim', 'KimAsks'), await account('lee', 'LeeHides')];
  befriend('kim', 'lee');
  const hide = await fetch(`${server.http}/api/friends/settings`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Cookie: `igsession=${lee}` }, body: JSON.stringify({ appearOffline: true }) });
  assert.equal(hide.status, 200);
  const k = page(), l = page();
  await menu(kim, k.line); await menu(lee, l.line);
  k.line.duel.ask('LeeHides');
  await until('it to be asked', () => k.line.duel.now.waiting);
  await pause(500);
  assert.deepEqual([l.line.duel.now.asked.length, k.line.duel.now.why], [0, null]);
  k.line.duel.cancel();
  assert.equal(k.line.duel.now.waiting, null);
});
