// The weekly challenge, week by week: which one it is, and that its medals are fair.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FIRST, MEDALS, medalOf, PASSED, pointsFor, TURN, weeklyOf, weekOf, type WeeklyId } from '../src/game/training/weekly';
import { LIVES, Session } from '../src/game/training/session';
import { playTape } from '../src/game/training/tape';
import { unfair } from './helpers/fair-week';
import { restless, taped } from './helpers/taped-player';

test('each week has the next challenge, and nobody has to do anything for it', () => {
  assert.equal(weekOf(Date.UTC(2026, 11, 21)), FIRST);
  for (let i = 0; i < 30; i++) assert.equal(weeklyOf(FIRST + i).id, TURN[i % TURN.length]);
  assert.equal(new Set(Array.from({ length: 200 }, (_, i) => weeklyOf(FIRST + i).seed)).size, 200);
});

// All of them take two minutes: ALL_WEEKS=1. What found the seeds: scripts/weekly-seeds.ts.
test('a beginner gets bronze, an average player no gold, somebody good does', () => {
  const weeks = process.env.ALL_WEEKS ? PASSED.length : 2 * TURN.length;
  for (let week = FIRST; week < FIRST + weeks; week++) assert.equal(unfair(weeklyOf(week)), '', `week ${week}, ${weeklyOf(week).id}`);
  assert.ok(PASSED.length >= 104);
});

test('medals: every limit is harder than the one before, and more points are a better run', () => {
  for (const id of TURN) {
    const l = MEDALS[id];
    assert.deepEqual(l.map((x) => medalOf(id, x)), [1, 2, 3, 4], id);
    const at = (score: number, t: number, perHit: number) => pointsFor(id, id === 'course' ? { score: 0, t: score, perHit: null } : { score, t, perHit });
    assert.ok(at(l[1], 100, 0.5) > at(l[0], 10, 0.1), id);
    if (id !== 'course') assert.ok(at(l[0], 50, 0.4) > at(l[0], 60, 0.5), id);
  }
});

// Stands there and does nothing, or shoots into the sky.
const alone = (id: WeeklyId, shoot = false) => {
  const w = weeklyOf(FIRST + TURN.indexOf(id));
  const s = new Session(w.drill, w.seed, w.level, undefined, w.rule);
  const m = s.mark();
  const me = { pos: { ...m.pos }, yaw: m.yaw, pitch: 0, onGround: true, gun: 0 };
  // The bots of some weeks need 100 s for the three lives of somebody who stands still.
  for (let i = 0; i < 64 * 200 && s.phase !== 'done'; i++) {
    s.step(1 / 64, me);
    for (const e of s.events.splice(0)) if (e.kind === 'back') me.pos = { ...e.pos };
    if (shoot && s.canFire) s.shoot(me.pos, { yaw: 0, pitch: 1.5 }, [], { x: 0, y: 90, z: 0 });
  }
  return s;
};
test('no miss ends with the first miss, or the first robot that gets away', () => {
  const missed = alone('nomiss', true);
  assert.deepEqual([missed.phase, missed.shots > 0, missed.score, missed.lost], ['done', true, 0, 0]);
  const slept = alone('nomiss');
  assert.deepEqual([slept.phase, slept.shots, slept.lost], ['done', 0, 1]);
});
test('climb and three strikes end when the third life is gone', () => {
  for (const id of ['climb', 'strikes'] as const) {
    const s = alone(id);
    assert.deepEqual([s.phase, s.lost, s.lives, s.score], ['done', LIVES, 0, 0], id);
  }
});

test('every challenge plays back from its tape to the same end', () => {
  for (const id of TURN) {
    if (id === 'course') continue; // tests/tape.test.ts has two runs of it
    const w = weeklyOf(FIRST + TURN.indexOf(id));
    const { run, tape } = taped(w.drill, w.seed, w.level, restless(4), w.rule);
    const again = playTape(tape, w.drill, w.seed, w.level, w.rule);
    assert.deepEqual([again.parted, again.run.score, again.run.lost, again.run.t], [null, run.score, run.lost, run.t], id);
    assert.equal(run.phase, 'done', id);
  }
});
