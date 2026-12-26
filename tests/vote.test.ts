// Who voted for which map, as every screen in the room shows it.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { BREAK_MOST_SEC } from '../server/match-rules';
import { createRoom, pause, player, rawClient, startServer, testEnv, until, type Player, type RawClient, type TestServer } from './helpers/server';

testEnv('vote');
let server: TestServer;
before(async () => { server = await startServer({ MAX_WS_PER_IP: '80', MATCH_TIME_LIMIT_SEC: '2' }); });
after(async () => { await server.stop(); });

const picks = (p: Player | RawClient) => ('messages' in p
  ? p.last('vote-update') ?? p.last('vote-start')
  : p.events.findLast((e) => e.type === 'vote')?.data)?.by;
const over = (p: Player) => p.events.some((e) => e.type === 'vote-start');

// Each in its own room, so they can run side by side.
describe('votes', { concurrency: true }, () => {
  test('every vote has its voter: for late arrivals, after a reconnect, and gone when they leave', { timeout: 60_000 }, async () => {
    const roomId = await createRoom(server, { mapId: 'reactor' });
    const [a, b, c] = [await player(server, roomId), await player(server, roomId), await player(server, roomId)];
    for (const p of [a, b, c]) p.approach = 'nearest';
    await until('the match to end', () => { for (const p of [a, b, c]) p.shootAt(); return over(a); }, 40_000);
    const [x, y] = a.events.find((e) => e.type === 'vote-start')!.data.options as string[];
    const id = (p: Player) => p.net.clientId!;

    a.net.sendVote(x);
    b.net.sendVote(y);
    await until('both votes', () => Object.keys(picks(c) ?? {}).length === 2, 2_000);
    assert.deepEqual(picks(c), { [id(a)]: x, [id(b)]: y });

    // Somebody arrives, and somebody only watches (whose vote is nobody's).
    const late = await rawClient(server);
    late.send({ type: 'join', roomId });
    assert.deepEqual((await late.wait('vote-start')).by, picks(c));
    const watcher = await rawClient(server);
    watcher.send({ type: 'spectate', roomId });
    assert.deepEqual((await watcher.wait('vote-start')).by, picks(c));
    watcher.send({ type: 'vote', mapId: x });

    // A reconnect: a new id, the same vote.
    const was = id(a);
    a.net.refreshIdentity();
    await until('ann under her new id', () => id(a) !== was && picks(c)?.[id(a)] === x, 4_000);
    assert.deepEqual(picks(c), { [id(a)]: x, [id(b)]: y });
    assert.deepEqual(a.events.findLast((e) => e.type === 'vote-start')!.data.by, picks(c));

    (b.net as any).send({ type: 'leave' });
    await until('the vote to go with its voter', () => Object.keys(picks(c)).length === 1, 2_000);
    assert.deepEqual(picks(c), { [id(a)]: x });
    assert.deepEqual(late.last('vote-update').counts, { ...Object.fromEntries((late.last('vote-start').options as string[]).map((o) => [o, 0])), [x]: 1 });

    // Whoever drops and stays away doesn't hold up the vote, nor the next match.
    c.net.sendVote(x);
    late.ws.terminate();
    const next = await until('the next map', () => c.events.find((e) => e.type === 'vote-result')?.data, 3_000);
    assert.equal(next.mapId, x);
    await pause(200);
    assert.deepEqual(c.net.roster().map((r) => r.id), [id(a)]);
    for (const p of [a, b, c]) p.dispose();
    watcher.ws.close();
  });

  test('the last person drops during the vote: nothing plays on without them', { timeout: 60_000 }, async () => {
    const roomId = await createRoom(server, { mapId: 'reactor', isPublic: true });
    const a = await player(server, roomId);
    a.approach = 'nearest';
    await until('the match to end', () => { a.shootAt(); return over(a); }, 40_000);
    const lobby = await rawClient(server);
    lobby.send({ type: 'list' });
    const listed = () => lobby.last('rooms')?.rooms.some((r: { id: string }) => r.id === roomId);
    await until('the room in the list', listed, 2_000);
    (a.net as any).reconnectTimer = 1; // no coming back
    (a.net as any).ws.terminate();
    await until('the room to go', () => !listed(), BREAK_MOST_SEC * 1000); // their place is kept until the vote closes
  });
});
