import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { BREAK_MOST_SEC, BREAK_SEC, clearLeader, newMatch, setFighters, voteMs, winnerOf } from '../server/match-rules';
import { POST_MATCH_RESET_SEC } from '../src/game/arena-data';
import { GOOD_PLAY } from '../src/game/replay-pick';
import { REPLAYS_SEC, RESULTS_SEC, replaysSec } from '../src/game/replay-program';
import { createRoom, player, rawClient, startServer, testEnv, until, type TestServer } from './helpers/server';

testEnv('match');
let server: TestServer;
before(async () => { server = await startServer({ MAX_WS_PER_IP: '80', MATCH_TIME_LIMIT_SEC: '7' }); });
after(async () => { await server.stop(); });

const sides = (...n: number[]) => n.map((score, i) => ({ key: String(i), score }));
const MIN = 60_000;

test('first to 25, or to 15 with three fighters or fewer', () => {
  assert.equal(newMatch('ffa', 5, 0).limit, 25);
  assert.equal(newMatch('ffa', 3, 0).limit, 15);
  assert.equal(newMatch('tdm', 6, 0).limit, 40);
  assert.equal(newMatch('duel', 2, 0).limit, 15);
  const m = newMatch('ffa', 5, 0);
  assert.equal(winnerOf(m, sides(24, 3), 1), null);
  assert.equal(winnerOf(m, sides(3, 25), 1), '1');
  // People leave: nearer, but never already behind somebody.
  setFighters(m, 'ffa', 3, sides(18, 2), 1);
  assert.equal(m.limit, 19);
  // More people come late: the line stays; early: it moves out.
  setFighters(m, 'ffa', 6, sides(18, 2), 1);
  assert.equal(m.limit, 19);
  const early = newMatch('ffa', 2, 0);
  setFighters(early, 'ffa', 5, sides(4, 2), 1);
  assert.equal(early.limit, 25);
});

test('five minutes; on a tie the next kill that breaks it wins', () => {
  const m = newMatch('ffa', 5, 0);
  assert.equal(winnerOf(m, sides(7, 6, 6), 5 * MIN - 1), null);
  assert.equal(winnerOf(m, sides(7, 6, 6), 5 * MIN), '0');
  const tie = newMatch('ffa', 5, 0);
  assert.equal(winnerOf(tie, sides(7, 7, 5), 5 * MIN), null);
  assert.equal(tie.overtime, true);
  assert.equal(winnerOf(tie, sides(7, 7, 6), 5 * MIN + 1), null); // not by somebody else's kill
  assert.equal(winnerOf(tie, sides(7, 8, 6), 5 * MIN + 2), '1');
});

test('the clock stops while there is nobody to play against', () => {
  const m = newMatch('ffa', 2, 0);
  setFighters(m, 'ffa', 1, sides(3), 4.5 * MIN);
  assert.equal(m.endsAt, 0);
  assert.equal(winnerOf(m, sides(3), 9 * MIN), null);
  setFighters(m, 'ffa', 2, sides(3, 0), 10 * MIN);
  assert.equal(m.endsAt, 11 * MIN); // half a minute was left: they get a whole one
  assert.equal(newMatch('ffa', 1, 0).endsAt, 0);
});

test('a match cut short has a winner only if somebody was clearly ahead', () => {
  assert.equal(clearLeader(sides(3, 9, 4), 9), '1');
  assert.equal(clearLeader(sides(3, 8, 4), 9), null); // too early to say
  assert.equal(clearLeader(sides(9, 9, 4), 9), null);
  assert.equal(clearLeader(sides(0, 0), 0), null);
  assert.equal(clearLeader([], 5), null);
});

test('the break is 24 s, and up to 27 only for replays that would eat the results', () => {
  const break_ = (replays: number) => voteMs(replays) / 1000 + POST_MATCH_RESET_SEC;
  const times = (n: number, gap: number) => Array.from({ length: n }, (_, i) => 100 + i * gap);
  const one = replaysSec(true, { times: times(1, 0), good: false });
  const most = replaysSec(true, { times: times(5, 2.9), good: true });
  assert.equal(break_(0), BREAK_SEC);
  assert.equal(break_(one), 24);
  assert.equal(most, REPLAYS_SEC);
  assert.equal(break_(most), 27);
  assert.equal(voteMs(most) / 1000 - most, 8);
  assert.equal(break_(99), BREAK_MOST_SEC);
  // Whatever was played, the results stand their time, and nobody waits for more.
  for (let n = 1; n <= 6; n++) for (let gap = 0.4; gap < 3.5; gap += 0.1) for (const good of [true, false]) for (const kill of [true, false]) {
    const sec = replaysSec(kill, { times: times(n, gap), good });
    const vote = voteMs(sec) / 1000;
    assert.ok(sec <= REPLAYS_SEC && vote - sec >= RESULTS_SEC - 0.001, `${n} kills ${gap.toFixed(1)} s apart: ${vote} s for ${sec}`);
    assert.ok(vote === BREAK_SEC - POST_MATCH_RESET_SEC || vote - sec < RESULTS_SEC + 0.001);
  }
});

// The match itself is 10 s. One in four ends in a tie and goes on until the next kill (or
// the next point on the hill), which has no limit: on a busy machine it once took 25 s, on a hill 56.
const TIE_MS = 75_000;
// Each in its own room, so they can run side by side.
describe('whole matches', { concurrency: true }, () => {
  test('time runs out, the vote takes no longer than the break, and the next map starts with bots', { timeout: 240_000 }, async () => {
    const roomId = await createRoom(server, { isPublic: true, mapId: 'reactor' });
    const a = await player(server, roomId);
    assert.equal(a.net.match?.fragLimit, 25);
    const left = a.net.match!.endsAtClient! - Date.now();
    assert.ok(left > 8_500 && left < 10_500, `${left} ms on the clock`); // 3 s get-ready + 7 s
    const vote = await until('the match to end', () => { a.shootAt(); return a.events.find((e) => e.type === 'vote-start')?.data; }, TIE_MS);
    const endedAt = Date.now();
    assert.ok(vote.winnerId, 'nobody won');
    // As long as the replays of this very match need, and the same for whoever comes in during it.
    const need = voteMs(replaysSec(true, { times: vote.play.times.map((t: number) => t / 1000), good: vote.play.times.length > 1 || vote.play.score >= GOOD_PLAY }));
    assert.equal(vote.durationMs, need);
    assert.ok(vote.endsAtClient - endedAt < need + 300);
    const late = await rawClient(server);
    late.send({ type: 'join', roomId });
    const told = await late.wait('vote-start');
    assert.equal(told.durationMs, need);
    assert.ok(Math.abs(told.endsAt - Date.now() - (vote.endsAtClient - Date.now())) < 300);
    late.send({ type: 'leave' });
    // Nobody votes.
    const next = await until('the next map', () => a.events.find((e) => e.type === 'vote-result')?.data, need + 2_000);
    assert.ok(next.resumeAtClient - endedAt <= need + POST_MATCH_RESET_SEC * 1000 + 500, `a break of ${next.resumeAtClient - endedAt} ms`);
    assert.notEqual(next.mapId, 'reactor');
    await until('a clean score and four bots', () => a.net.roster().length === 4 && a.net.roster().every((r) => r.bot && r.frags === 0), 1_500);
    await until('a full clock', () => a.net.match!.endsAtClient! > next.resumeAtClient + 6_000, 500);
    // They play on: somebody scores on the new map. (If it is King of the Hill, that alone took up to 56 s.)
    await until('a frag on the new map, or somebody on its hill', () => { a.shootAt(); return a.net.hill?.by || a.net.localFrags + a.net.roster().reduce((n, r) => n + r.frags, 0) > 0; }, 90_000);
    a.dispose();
  });

  test('one vote is everyone’s vote when the rest are bots', { timeout: 90_000 }, async () => {
    const a = await player(server, await createRoom(server, { isPublic: true, mapId: 'reactor' }));
    const vote = await until('the match to end', () => { a.shootAt(); return a.events.find((e) => e.type === 'vote-start')?.data; }, TIE_MS);
    a.net.sendVote(vote.options[0]);
    const next = await until('the next map', () => a.events.find((e) => e.type === 'vote-result')?.data, 1_500);
    assert.equal(next.mapId, vote.options[0]);
    a.dispose();
  });

  test('a vote can change the mode, and the one after it offers the room’s own again', { timeout: 240_000 }, async () => {
    const a = await player(server, await createRoom(server, { isPublic: true, mode: 'hill', mapId: 'nuketown' }));
    const votes = () => a.events.filter((e) => e.type === 'vote-start').map((e) => e.data);
    const first = await until('the end', () => votes()[0], TIE_MS);
    assert.deepEqual([...first.modes].sort(), ['ffa', 'hill', 'hill']);
    a.net.sendVote(first.options[first.modes.indexOf('ffa')]);
    await until('a free-for-all', () => a.net.mode === 'ffa' && a.net.hill === null && a.net.match?.fragLimit === 25, 3_000);
    const second = await until('its end', () => { a.shootAt(); return votes()[1]; }, 24_000 + TIE_MS);
    assert.deepEqual([...second.modes].sort(), ['ffa', 'hill', 'hill']);
    a.net.sendVote(second.options[second.modes.indexOf('hill')]);
    await until('a hill', () => a.net.mode === 'hill' && a.net.hill?.hill, 3_000);
    a.dispose();
  });
});
