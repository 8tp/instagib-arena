// What the range tells you must be true: where a shot went, the one word about
// your misses, the sensitivity tip, and what the browser remembers.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, save, better } from '../src/game/training/bests';
import { luck, pattern } from '../src/game/training/pattern';
import { keepFlicks, sensitivityTip } from '../src/game/training/sens';
import { Session } from '../src/game/training/session';
import { aimAt, landed, type Flick } from '../src/game/training/shots';
import { PEOPLE, play, type Person } from './helpers/aim-player';

test('a shot lands where it went: metres beside the robot and above its feet', () => {
  const me = { x: 0, y: 5, z: 20 };
  const robot = { x: 6, y: 8, z: 0 };
  const hit = landed(me, aimAt(me, robot, 1.05), robot);
  assert.ok(Math.abs(hit.x) < 1e-6 && Math.abs(hit.y - 1.05) < 1e-6);
  const d = Math.hypot(6, 20);
  const right = landed(me, { ...aimAt(me, robot, 1.05), yaw: aimAt(me, robot).yaw - Math.atan(0.8 / d) }, robot);
  assert.ok(Math.abs(right.x - 0.8) < 0.01, `${right.x}`);
  assert.ok(Math.abs(landed(me, aimAt(me, robot, 2.2), robot).y - 2.2) < 1e-6);
});

const words = (drill: 'flick' | 'strafe', who: Person, n: number) => {
  const out: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const w = pattern(drill, play(new Session(drill, 300 + i), who, 70 + i).marks)?.word ?? 'none';
    out[w] = (out[w] ?? 0) + 1;
  }
  return out;
};
test('the word: nothing for somebody who misses to all sides', () => {
  assert.equal(words('strafe', { ...PEOPLE.fair, lag: 0 }, 10).none ?? 0, 10);
  assert.equal(words('flick', PEOPLE.fair, 10).none ?? 0, 10);
});
test('the word: late for who shoots behind, early for who shoots ahead', () => {
  const late = words('strafe', { ...PEOPLE.fair, lag: 0.09 }, 8); // much later than that and a robot that turned back is on the other side
  const early = words('strafe', { ...PEOPLE.fair, lag: -0.12 }, 8);
  assert.ok((late.late ?? 0) >= 6 && !late.early, JSON.stringify(late));
  assert.ok((early.early ?? 0) >= 6 && !early.late, JSON.stringify(early));
});
test('a coin is lucky as often as it should be', () => {
  assert.equal(luck(0, 5), 1);
  assert.equal(luck(5, 5), 1 / 32);
  assert.ok(Math.abs(luck(3, 4) - 5 / 16) < 1e-12);
});

const tip = (who: Person, seed: number, runs = 6): number | null => {
  let f: Flick[] = [];
  for (let i = 0; i < runs; i++) {
    f = keepFlicks(f, play(new Session('flick', seed * 50 + i), who, seed * 977 + i).flicks);
    const t = sensitivityTip(f);
    if (t !== null) return t;
  }
  return null;
};
test('the sensitivity tip: silent for the right one, the right way for a wrong one', () => {
  for (let k = 0; k < 6; k++) assert.equal(tip(PEOPLE.fair, k), null);
  const slow = Array.from({ length: 6 }, (_, k) => tip({ ...PEOPLE.new, gain: 0.88 }, k));
  const fast = Array.from({ length: 6 }, (_, k) => tip({ ...PEOPLE.new, gain: 1.15 }, k));
  assert.ok(slow.filter((t) => t !== null && t > 0.03).length >= 5, `${slow}`);
  assert.ok(fast.filter((t) => t !== null && t < -0.03).length >= 5, `${fast}`);
});
test('the tip: never before thirty flicks', () => {
  assert.equal(sensitivityTip(Array.from({ length: 29 }, () => ({ size: 30, got: 0.8, hit: false }))), null);
  assert.ok(sensitivityTip(Array.from({ length: 30 }, (_, i) => ({ size: 30, got: 0.84 + (i % 5) * 0.01, hit: i % 2 === 0 })))! > 0.1);
});

const memory = (start: Record<string, string>) => {
  const m = new Map(Object.entries(start));
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) };
  return m;
};
test('bests of the old range go once, new ones stay', () => {
  const m = memory({ 'instagib-training-v3': '{"flick":{"score":99}}', other: 'x' });
  const s = load();
  assert.deepEqual(s.best, {});
  assert.deepEqual([...m.keys()], ['other']);
  s.best.flick = { score: 21, perHit: 0.8, at: 1 };
  save(s);
  assert.equal(load().best.flick?.score, 21);
});
test('broken storage is a clean start, piece by piece', () => {
  memory({ 'instagib-training-v4': '{"best":{"flick":{"score":"many"},"air":{"score":9,"at":1}},"level":99,"ghost":{"step":0,"xyz":[1]},"flicks":[{"size":1}]}' });
  const s = load();
  assert.equal(s.best.flick, undefined);
  assert.equal(s.best.air?.score, 9);
  assert.equal(s.level, 10);
  assert.equal(s.ghost, null);
  assert.deepEqual(s.flicks, []);
  memory({ 'instagib-training-v4': 'not json' });
  assert.deepEqual(load().best, {});
});
test('better: more hits, or as many in less time; the course the other way round', () => {
  const run = (score: number, perHit: number | null = 1) => ({ score, perHit, at: 0 });
  assert.ok(better('flick', run(20), run(19)) && !better('flick', run(19), run(20)) && better('flick', run(20, 0.8), run(20, 0.9)));
  assert.ok(better('course', run(24, null), run(25, null)) && !better('course', run(26, null), run(25, null)));
});
