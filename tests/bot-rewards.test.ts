// What the server's own bots are worth: one test per line of the table in
// server/bot-worth.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { testEnv } from './helpers/server';

testEnv('bot-rewards');
const { sqlite } = await import('../server/sqlite');
const db = await import('../server/db');
const { KillXp } = await import('../src/game/kill-xp');
const { earnedOf } = await import('../server/achievements');
const { DAILY_CHALLENGES, WEEKLY_CHALLENGES } = await import('../src/game/challenges');
const { BOT_MATCHES_A_DAY, METER } = await import('../src/game/economy-numbers');
type Delta = Parameters<typeof db.recordMatch>[0];

const NOW = Date.UTC(2027, 0, 6, 12); // a Wednesday
let made = 0;
const account = (): string => {
  const id = `p${made++}`;
  db.createUser({ id, username: id, usernameLower: id, pwHash: '00', pwSalt: 'x', email: null, createdAt: NOW });
  // Past the first days: First Steps have their own test.
  assert.equal(sqlite.prepare('UPDATE instagib_stats SET first_steps = 31 WHERE player_id = ?').run(id).changes, 1);
  return id;
};
// Five minutes with bots, played to the end. `only`: nobody real was there.
const match = (playerId: string, only: boolean, bots: Partial<NonNullable<Delta['bots']>> = {}, more: Partial<Delta> = {}): Delta => ({
  playerId, userName: 'Bo', kills: 0, deaths: 0, wins: 0, bestStreak: 0, headshots: 0, shotsFired: 0, shotsHit: 0, accuracy: 0, offline: false, now: NOW,
  presence: 1, finished: true, presentMs: 300_000, matchMs: 300_000,
  bots: { only, kills: 0, headshots: 0, won: false, fired: 40, streak: 0, ...bots },
  deeds: { m: { metres: 900 }, mapId: 'causeway', mode: 'ffa', behind: 0, byOne: false, people: only ? 1 : 2, rivals: only ? [] : ['r'] },
  ...more,
});
const col = (id: string, name: string) => (sqlite.prepare(`SELECT ${name} v FROM instagib_stats WHERE player_id = ?`).get(id) as { v: number }).v;
const xpOf = (r: ReturnType<typeof db.recordMatch>, key: string) => r.xpLines.find((l) => l.key === key)?.xp ?? 0;
const goals = (id: string) =>
  new Map((sqlite.prepare('SELECT challenge c, progress p FROM instagib_challenges WHERE player_id = ?').all(id) as { c: string; p: number }[]).map((r) => [r.c, r.p]));

test('XP: a frag on a bot pays 3, a real one at least three times that', () => {
  const r = db.recordMatch(match(account(), false, { kills: 10 }));
  assert.equal(xpOf(r, 'bots'), 30);
  const paid = new KillXp();
  paid.kill(1, { headshot: false });
  const real = db.recordMatch(match(account(), false, {}, { kills: 1, bestStreak: 1, earned: paid }));
  assert.ok(xpOf(real, 'kills') + xpOf(real, 'streak') >= 3 * 3);
});

test('XP: alone with bots 30% of everything, no first-win bonus, out of the daily practice allowance', () => {
  const id = account();
  const r = db.recordMatch(match(id, true, { kills: 20, headshots: 5, won: true }));
  assert.equal(r.xpLines.filter((l) => l.key !== 'challenge').reduce((n, l) => n + l.xp, 0), Math.floor((25 + 200 + 50 + 60) * 0.3));
  assert.equal(xpOf(r, 'firstWin'), 0);
  for (let i = 0; i < 40; i++) db.recordMatch(match(id, true, { kills: 25, headshots: 25, won: true }));
  assert.equal(col(id, 'offline_xp'), 1500);
  const mixed = db.recordMatch(match(id, false, { kills: 25 }, { kills: 1 }));
  assert.equal(xpOf(mixed, 'bots'), 0);
  assert.ok(xpOf(mixed, 'kills') > 0, 'the real frag still pays');
});

test('what the screen says a frag pays is what the results pay', () => {
  const xp = new KillXp();
  let said = 0;
  let t = 0;
  for (let i = 0; i < 23; i++) said += xp.killBot((t += 2), { headshot: i % 3 === 0 }).reduce((n, p) => n + p.xp, 0);
  const r = db.recordMatch(match(account(), false, { kills: 23, headshots: 8 }, { earned: xp }));
  assert.equal(xpOf(r, 'bots'), said);
});

test('medals: a chain over bots is shown and pays nothing; a real frag in it pays its own', () => {
  const xp = new KillXp();
  xp.killBot(1, { headshot: false, firstBlood: true });
  const second = xp.killBot(3, { headshot: false });
  assert.deepEqual(second.map((p) => [p.why, p.xp]), [['kill', 3], ['double-kill', 0]]);
  const real = xp.kill(5, { headshot: false });
  assert.deepEqual(real.map((p) => [p.why, p.xp]), [['kill', 10], ['streak', 4], ['multi-kill', 0]]);
  assert.equal(xp.paid.medals, 0);
  assert.equal(xp.bestStreak, 3);
});

test('goals: every daily and weekly one moves on with nobody but bots there', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const id = account();
    db.recordMatch(match(id, true, { kills: 12, headshots: 3, won: true, streak: 5 }, { place: 1, players: 5 }));
    const g = goals(id);
    assert.equal(g.size, 5, 'three daily, two weekly');
    for (const [c, p] of g) {
      assert.ok(p > 0, c);
      seen.add(c);
    }
  }
  assert.equal(seen.size, DAILY_CHALLENGES.length + WEEKLY_CHALLENGES.length);
});

test('goals: a top 3 over bots is enough, frags on bots count in a match with people', () => {
  const top3 = Array.from({ length: 12 }, account).map((id) => {
    db.recordMatch(match(id, true, { kills: 5 }, { place: 3, players: 5 }));
    return goals(id).get('daily:wins');
  });
  assert.ok(top3.includes(1));
  const frags = Array.from({ length: 12 }, account).map((id) => {
    db.recordMatch(match(id, false, { kills: 5 }, { kills: 4 }));
    return goals(id).get('daily:kills');
  });
  assert.ok(frags.includes(9));
});

test('goals and the meter: the first six matches of a day alone with bots, then people only', () => {
  const id = account();
  let cases = 0;
  const play = (i: number, only = true, day = 0) => {
    const r = db.recordMatch(match(id, only, { kills: 1 }, { now: NOW + day * 86_400_000 + i * 330_000 }));
    cases += r.meter?.cases ?? 0;
    return r;
  };
  for (let i = 0; i < BOT_MATCHES_A_DAY; i++) assert.equal(play(i).meter?.counted, true);
  assert.equal(cases, BOT_MATCHES_A_DAY / METER.of);
  const before = [...goals(id)];
  const over = play(BOT_MATCHES_A_DAY);
  assert.equal(over.meter?.counted, false);
  assert.deepEqual([...goals(id)], before);
  assert.ok(over.xpGained > 0, 'XP goes on');
  assert.equal(play(BOT_MATCHES_A_DAY + 1, false).meter?.counted, true, 'a match with a real opponent always counts');
  assert.equal(play(0, true, 1).meter?.counted, true, 'and tomorrow starts afresh');
});

test('the meter: only for a match that was played', () => {
  const id = account();
  assert.equal(db.recordMatch(match(id, true, { fired: 3 })).meter?.counted, false);
  assert.equal(db.recordMatch(match(id, true, {}, { finished: false })).meter?.counted, false);
  assert.equal(db.recordMatch(match(id, true, {}, { deeds: { ...match(id, true).deeds!, m: { metres: 5 } } })).meter?.counted, false);
  assert.equal(db.recordMatch(match(id, true)).meter?.counted, true);
});

test('First Steps: all four can be done on bots', () => {
  const id = `p${made++}`;
  db.createUser({ id, username: id, usernameLower: id, pwHash: '00', pwSalt: 'x', email: null, createdAt: NOW });
  const r = db.recordMatch(match(id, true, { kills: 10 }, { boosts: 1 }));
  assert.equal(r.xpLines.filter((l) => l.key === 'steps').length, 4);
});

test('achievements: starters, tricks, movement and having played; nothing about beating people', () => {
  const id = account();
  const day = (d: number, more: Partial<Delta> = {}) =>
    db.recordMatch(
      match(id, true, { kills: 30, headshots: 9, won: true, streak: 12 }, {
        now: NOW + d * 86_400_000, place: 1, players: 5,
        deeds: { m: { metres: 900, speed: 21, wallJumps: 2 }, tricks: { far: 9, divebomb: 1 }, mapId: `m${d}`, mode: 'ffa', behind: 6, byOne: true, people: 1, rivals: [] },
        ...more,
      }),
    );
  for (let d = 0; d < 5; d++) day(d);
  const got = earnedOf(id);
  for (const yes of ['first_frag', 'first_head', 'streak_3', 'match_1', 'far_1', 'odd_dive', 'wall_1', 'speed_15', 'speed_20', 'days_5', 'maps_3', 'match_5']) assert.ok(got.has(yes), yes);
  for (const no of ['frags_10', 'heads_50', 'streak_5', 'far_200', 'win_1', 'podium_1', 'comeback_1', 'odd_byone', 'house_1', 'acc_35', 'odd_deja']) assert.ok(!got.has(no), no);
});

test('achievements: "top 3" wants a real opponent', () => {
  const id = account();
  db.recordMatch(match(id, false, { kills: 5 }, { place: 3, players: 5 }));
  assert.ok(earnedOf(id).has('podium_1'));
});

test('career, leaderboards and accuracy: people only', () => {
  const id = account();
  const alone = db.recordMatch(match(id, true, { kills: 20, headshots: 5, won: true, streak: 9 }));
  assert.deepEqual([alone.stats.totalKills, alone.stats.totalWins, alone.stats.totalGames, alone.stats.bestKillStreak, alone.stats.bestAccuracy], [0, 0, 0, 0, 0]);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM instagib_period_stats WHERE player_id = ?').pluck().get(id), 0);
  const mixed = db.recordMatch(match(id, false, { kills: 10, streak: 8 }, { kills: 5, bestStreak: 2, wins: 1 }));
  assert.deepEqual([mixed.stats.totalKills, mixed.stats.totalWins, mixed.stats.totalGames, mixed.stats.bestKillStreak], [5, 1, 1, 2]);
});
