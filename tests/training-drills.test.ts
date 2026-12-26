// The drills, played: the same seed is the same drill, they end when they should,
// better players score more, and the warm-up goes through its three parts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TICK_DT as DT } from '../src/game/constants';
import { DRILLS, LENGTH, WARMUP, type DrillId } from '../src/game/training/drills';
import { LIMITS, medalFor } from '../src/game/training/medals';
import { DUEL_LEVELS, Session, duelSkill } from '../src/game/training/session';
import type { Me } from '../src/game/training/robots';
import { PEOPLE, play } from './helpers/aim-player';

const AIM = ['flick', 'strafe', 'air', 'doors', 'behind', 'heads'] as const;
const stand = (s: Session): Me => ({ pos: { ...s.mark().pos }, yaw: s.mark().yaw, pitch: 0, onGround: true, gun: 0 });
const trace = (id: DrillId, seed: number) => {
  const s = new Session(id, seed);
  const me = stand(s);
  const out: string[] = [];
  for (let i = 0; i < 12 / DT; i++) {
    s.step(DT, me);
    if (i % 16 === 0) out.push(s.actors().map((a) => `${a.pos.x.toFixed(2)},${a.pos.y.toFixed(2)},${a.pos.z.toFixed(2)}`).join(' '));
  }
  return out.join('|');
};
for (const id of [...AIM, 'warmup', 'duel'] as const) {
  test(`${id}: the same seed is the same drill, another one is not`, () => {
    assert.equal(trace(id, 5), trace(id, 5));
    assert.notEqual(trace(id, 5), trace(id, 6));
  });
}

test('aim drills last as long as they say, and nobody scores after the end', () => {
  for (const id of AIM) {
    const s = new Session(id, 3);
    const me = stand(s);
    let t = 0;
    while (s.phase !== 'done' && t < 80) {
      s.step(DT, me);
      t += DT;
    }
    assert.ok(Math.abs(s.t - LENGTH[id]) < 0.1, `${id} took ${s.t}`);
    assert.equal(s.shoot(me.pos, me, [{ id: 'r0', head: true }]).length, 0);
    assert.equal(s.score, 0);
  }
});

const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
for (const id of AIM) {
  test(`${id}: better people score more`, () => {
    const of = (who: keyof typeof PEOPLE) => median(Array.from({ length: 15 }, (_, k) => play(new Session(id, 40 + k), PEOPLE[who], 900 + k).score));
    const [a, b, c] = [of('new'), of('fair'), of('good')];
    assert.ok(a > 0 && a < b && b < c, `${a}, ${b}, ${c}`);
    // The medals were set by these players: a change that moves them far needs new limits.
    assert.ok(Math.abs(b - LIMITS[id][1]) <= Math.max(4, LIMITS[id][1] * 0.25), `a fair player gets ${b}, silver is ${LIMITS[id][1]}`);
  });
}

test('the warm-up: flicks from the line, then moving, then somebody who shoots back', () => {
  const s = new Session('warmup', 9, 4);
  const seen: string[] = [];
  const me = stand(s);
  let end = 0;
  for (; end < 100 && s.phase !== 'done'; end += DT) {
    s.step(DT, me);
    if (seen.at(-1) !== s.now()) seen.push(s.now());
    for (const e of s.events.splice(0)) if (e.kind === 'back') me.pos = { ...e.pos };
  }
  assert.deepEqual(seen, ['flick', 'roam', 'duel']);
  assert.ok(Math.abs(s.t - WARMUP.reduce((n, w) => n + w.seconds, 0)) < 0.1);
});

test('a duel goes to five, and a higher level is a better bot', () => {
  const s = new Session('duel', 2, 10);
  const me = stand(s);
  for (let t = 0; t < 200 && s.phase !== 'done'; t += DT) {
    s.step(DT, me);
    for (const e of s.events.splice(0)) if (e.kind === 'back') me.pos = { ...e.pos };
  }
  assert.deepEqual(s.duel, [0, 5], 'who stands still loses');
  for (let l = 2; l <= DUEL_LEVELS; l++) assert.ok(duelSkill(l) > duelSkill(l - 1));
});

test('medals: every limit is harder than the one before', () => {
  for (const id of DRILLS) {
    const l = LIMITS[id];
    for (let i = 1; i < 4; i++) assert.ok(id === 'course' ? l[i] < l[i - 1] : l[i] > l[i - 1], `${id} ${l}`);
    assert.deepEqual(l.map((x) => medalFor(id, x)), [1, 2, 3, 4]);
    assert.equal(medalFor(id, id === 'course' ? l[0] + 1 : 0), 0);
  }
});
