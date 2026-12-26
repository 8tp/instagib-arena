// The aim assist of a stick: a small share of how an enemy moves, and all it must never do.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ArenaMap } from '../src/game/arena-map-data';
import { HIT_HEIGHT } from '../src/game/constants';
import { mayHelp, Nearby, type Moment } from '../src/game/nearby';
import { NO_PULL, PULL, PULL_MAX, type Strength } from '../src/game/pull';
import { Assist, type Mark, type Near, type Place } from '../src/pad/assist';

const DEG = Math.PI / 180;
type Setup = {
  who: (t: number) => Mark[];
  eye?: (t: number) => Place;
  aim?: number; // the right stick …
  walk?: number; // … and the left one, how far
  strength?: Strength;
  sees?: (m: Mark, t: number) => boolean;
  view?: (t: number) => number; // where the hands point it, on top of what the help does
  secs?: number;
  fps?: number;
};
// Yaw to the right and pitch down that the help alone made, and each frame's part of it.
function run(o: Setup) {
  const help = new Assist();
  const fps = o.fps ?? 144;
  const each: number[] = [];
  let [yaw, pitch, was, right, down] = [0, 0, 0, 0, 0];
  for (let f = 0; f < (o.secs ?? 1) * fps; f++) {
    const t = f / fps;
    const marks = o.who(t);
    const near: Near = { eye: o.eye?.(t) ?? { x: 0, y: 1.6, z: 0 }, yaw, pitch, marks, n: marks.length, strength: o.strength ?? PULL, sees: (m) => o.sees?.(m, t) ?? true };
    const hand = (o.view?.(t) ?? 0) - was;
    was += hand;
    help.step(near, hand, 0, o.aim ?? 1, o.walk ?? 0, 1 / fps);
    each.push(help.yaw - hand);
    right += help.yaw - hand;
    down += help.pitch;
    yaw -= help.yaw;
    pitch -= help.pitch;
  }
  return { right, down, each };
}
const at = (deg: number, far = 15, id = 'a', y = 0): Mark => ({ id, x: Math.sin(deg * DEG) * far, y, z: -Math.cos(deg * DEG) * far });
const runs = (from: number, speed: number, far = 15, id = 'a') => (t: number) => at(from + speed * t, far, id); // °/s

test('the view goes along with a fifth of how they move, and only while they are there', () => {
  const one = run({ who: (t) => [runs(-1, 12)(t)], view: (t) => (-1 + 12 * t) * DEG * 0.8, secs: 0.8 });
  assert.ok(one.right > 0.8 * 12 * 0.8 * DEG * 0.12 && one.right < 0.8 * 12 * DEG * 0.2, `${one.right / DEG}°`);
  const other = run({ who: (t) => [runs(1, -12)(t)], view: (t) => (1 - 12 * t) * DEG * 0.8, secs: 0.8 });
  assert.ok(Math.abs(one.right + other.right) < 1e-3, 'to the left as to the right');
  // They run through and off: it stops, and nothing brings the view back to them.
  const gone = run({ who: (t) => [runs(-2, 30)(t)], secs: 1 });
  assert.ok(gone.right < 1.5 * DEG, `${gone.right / DEG}°`);
  assert.deepEqual(gone.each.slice(-40).filter((v) => v !== 0), []);
});

test('with the sticks at rest nothing turns, with only the left one less than half', () => {
  const follow = (o: Partial<Setup>) => run({ who: (t) => [runs(-1, 12)(t)], secs: 0.3, ...o }).right;
  assert.equal(follow({ aim: 0, walk: 0 }), 0);
  const [walking, aiming] = [follow({ aim: 0, walk: 1 }), follow({ aim: 1 })];
  assert.ok(walking > 0 && walking < aiming * 0.5, `${walking} ${aiming}`);
  assert.equal(follow({ strength: NO_PULL }), 0);
});

test('somebody who stands still never moves the view, however you run past, turn or jump', () => {
  const o = { who: () => [at(0)], eye: (t: number) => ({ x: 3 * Math.sin(t * 2), y: 1.6 + Math.abs(Math.sin(t * 5)), z: -2 * t }), walk: 1, secs: 2 };
  for (const view of [undefined, (t: number) => 0.05 * Math.sin(t * 9)]) {
    const still = run({ ...o, view });
    assert.deepEqual([still.right, still.down], [0, 0]);
  }
});

test('never faster than 18 degrees a second, and never pulled up to the head', () => {
  const near = run({ who: (t) => [{ id: 'a', x: -1.2 + 9 * t, y: 0, z: -3 }], view: (t) => Math.atan2(-1.2 + 9 * t, 3), secs: 0.27 });
  assert.ok(Math.max(...near.each) * 144 <= PULL_MAX + 1e-9);
  assert.ok(Math.max(...near.each) * 144 > PULL_MAX * 0.8, 'that was a quick one');
  // Aiming at their feet or their chest: running on flat ground moves it up or down by nothing.
  const flat = run({ who: (t) => [{ id: 'a', x: -1 + 5 * t, y: 1.6 - HIT_HEIGHT / 2, z: -15 }], secs: 0.4 });
  assert.ok(Math.abs(flat.down) < 0.02 * DEG, `${flat.down / DEG}°`);
});

test('one who runs through in front takes nothing along, and a new one begins softly', () => {
  const slow = runs(-1, 5);
  const alone = run({ who: (t) => [slow(t)], secs: 0.5 });
  const crossed = run({ who: (t) => [runs(12, -60, 8, 'b')(t), slow(t)], secs: 0.5 });
  assert.ok(Math.abs(alone.right - crossed.right) < 1e-9, 'the first one keeps it');
  // The first one falls: the other has it, and from nothing on.
  const falls = run({ who: (t) => (t < 0.25 ? [slow(t), runs(1, -8, 8, 'b')(t)] : [runs(1, -8, 8, 'b')(t)]), secs: 0.5 });
  let most = 0;
  for (let i = 1; i < falls.each.length; i++) most = Math.max(most, Math.abs(falls.each[i] - falls.each[i - 1]) * 144);
  assert.ok(most < 1.6 * DEG, `a jump of ${most / DEG}°/s between two frames`);
  // Somebody shows up somewhere else (a door, a spawn) with the same id: no turn at all.
  // A hop of the line, 40 cm: a tenth of a degree, and once.
  assert.equal(run({ who: (t) => [t < 0.25 ? at(0, 4) : at(9, 4)], secs: 0.5 }).right, 0);
  const hop = run({ who: (t) => [t < 0.25 ? at(0) : at(1.5)], secs: 0.5 });
  assert.ok(hop.right <= PULL_MAX / 144 + 1e-9 && hop.each.filter((v) => v !== 0).length === 1);
});

test('less with distance, nothing from 65 m on, and nothing beside them', () => {
  const at15 = run({ who: (t) => [runs(-0.5, 5)(t)], secs: 0.2 }).right;
  const at45 = run({ who: (t) => [runs(-0.5, 5, 45)(t)], secs: 0.2 }).right;
  assert.ok(at45 > 0 && at45 < at15 * 0.7, `${at45} ${at15}`);
  assert.equal(run({ who: (t) => [runs(-0.2, 2, 65)(t)], secs: 0.2 }).right, 0);
  assert.equal(run({ who: (t) => [runs(5, 5)(t)], secs: 1 }).right, 0);
});

test('the same help at 30 frames as at 360, robots included, who only move 64 times a second', () => {
  const map = { boxes: [] } as unknown as ArenaMap;
  const all = [30, 60, 144, 360].map((fps) => {
    const near = new Nearby();
    const help = new Assist();
    let [owed, step, yaw, right] = [0, 0, 0, 0];
    for (let f = 0; f < fps * 0.8; f++) {
      const t = f / fps;
      near.look(map, { x: 0, y: 0, z: 0 }, yaw, 0, PULL);
      near.robots(owed * 64);
      const hand = (12 * DEG * 0.8) / fps;
      help.step(near, hand, 0, 1, 0, 1 / fps);
      yaw -= help.yaw;
      right += help.yaw - hand;
      for (owed += 1 / fps; owed >= 1 / 64; owed -= 1 / 64) {
        near.step();
        near.body('r', runs(-1, 12)(++step / 64));
      }
      assert.ok(t < 1);
    }
    return right / DEG;
  });
  for (const v of all) assert.ok(Math.abs(v - all[2]) < 0.12 * all[2], all.map((x) => x.toFixed(2)).join(' '));
});

// ── Who counts ──
const wall = { boxes: [{ min: { x: -3, y: 0, z: -6 }, max: { x: 3, y: 4, z: -5 } }] } as unknown as ArenaMap;
const open = { boxes: [] } as unknown as ArenaMap;
const pull = (map: ArenaMap, o: { invulnMs?: number; team?: number; mine?: number | null; gone?: boolean }) => {
  const near = new Nearby();
  const help = new Assist();
  let right = 0;
  for (let f = 0; f < 60; f++) {
    const p = runs(-0.5, 5, 15)(f / 144);
    near.look(map, { x: 0, y: 0, z: 0 }, 0, 0, PULL);
    near.others(new Map(o.gone ? [] : [['a', { pos: p, invulnMs: o.invulnMs ?? 0, team: o.team }]]), o.mine ?? null);
    help.step(near, 0, 0, 1, 0, 1 / 144);
    right += help.yaw;
  }
  return right;
};
test('nobody behind a wall, with a spawn shield, of your team or down', () => {
  assert.ok(pull(open, {}) > 0);
  assert.equal(pull(wall, {}), 0);
  assert.equal(pull(open, { invulnMs: 400 }), 0);
  assert.equal(pull(open, { team: 1, mine: 1 }), 0);
  assert.ok(pull(open, { team: 0, mine: 1 }) > 0);
  assert.ok(pull(open, { team: 0, mine: null }) > 0);
  assert.equal(pull(open, { gone: true }), 0);
  // A wall in between for a moment, and then again: it starts from nothing.
  const peek = run({ who: (t) => [runs(-0.5, 5)(t)], sees: (_m, t) => t < 0.2 || t > 0.3, secs: 0.4 });
  assert.equal(peek.each[Math.round(0.25 * 144)], 0);
  assert.ok(peek.each[Math.round(0.31 * 144)] < peek.each[Math.round(0.19 * 144)] * 0.4);
});

test('not in ranked, not where a best is kept, not for three seconds after the mouse or a key', () => {
  const yes: Moment = { strength: PULL, aim: 'pad', sinceOther: 3000, ranked: false, counted: false, watching: false };
  assert.equal(mayHelp(yes), true);
  for (const no of [{ strength: NO_PULL }, { aim: 'keys' }, { aim: 'touch' }, { sinceOther: 2999 }, { ranked: true }, { counted: true }, { watching: true }] as Partial<Moment>[]) assert.equal(mayHelp({ ...yes, ...no }), false, JSON.stringify(no));
});
