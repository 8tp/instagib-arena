// A run on tape is the same run again, wherever it is played, and nothing else is.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { RAIL_COOLDOWN, TICK_DT } from '../src/game/constants';
import { TRAINING } from '../src/game/maps/training';
import { Player } from '../src/game/player';
import type { DrillId } from '../src/game/training/hud';
import { Session } from '../src/game/training/session';
import { aimAt } from '../src/game/training/shots';
import { BadTape, playTape, Tape } from '../src/game/training/tape';
import { medalOf, TAPE_RULES } from '../src/game/training/weekly';
import type { Vec3 } from '../src/game/types';
import { restless, still, taped, type Hands } from './helpers/taped-player';

const result = (s: Session) => ({ phase: s.phase, score: s.score, shots: s.shots, landed: s.landed, lost: s.lost, t: s.t, perHit: s.perHit, duel: s.duel.join(':'), falls: s.falls });
const flick = taped('flick', 5, 1, restless(3));
const bad = (tape: Uint8Array, why: string) => assert.throws(() => playTape(tape, 'flick', 5, 1), (e) => e instanceof BadTape && e.message === why, why);

test('every drill plays back to the same result, to the last bit', () => {
  for (const id of ['flick', 'strafe', 'air', 'doors', 'behind', 'heads', 'duel'] as DrillId[]) {
    const { run, tape } = taped(id, 11, 3, restless(4));
    const again = playTape(tape, id, 11, 3);
    assert.equal(again.parted, null, id);
    assert.deepEqual(result(again.run), result(run), id);
    assert.ok(run.landed > 0, `${id}: nobody was hit, so nothing was compared`);
    assert.ok(tape.length < 25_000, `${id}: ${tape.length} bytes`);
  }
});

// What the hands of a simulated player did, tick by tick (tests/fixtures): one run
// falls once, the other never. The weekly's star and gold on the course are set by them.
const course = (file: string) => {
  const keys: number[] = JSON.parse(readFileSync(new URL(`./fixtures/${file}.json`, import.meta.url), 'utf8'));
  let i = 0;
  let yaw = 0;
  let pitch = 0;
  const hands: Hands = (_run, p, input) => {
    p.yaw = (yaw += keys[i++]) / 262144;
    p.pitch = (pitch += keys[i++]) / 262144;
    const k = keys[i++];
    input.forward = true;
    input.jumpPressed = !!(k & 1);
    input.dashPressed = !!(k & 2);
    if (k & 4) {
      input.boostPressed = true;
      input.boostAim = { yaw: keys[i++] / 262144, pitch: keys[i++] / 262144 };
    }
    return false;
  };
  const { run, tape } = taped('course', 1, 1, hands);
  const again = playTape(tape, 'course', 1, 1);
  assert.equal(again.parted, null);
  assert.deepEqual(result(again.run), result(run));
  return `${run.phase} ${run.t.toFixed(3)}, falls ${run.falls}, medal ${medalOf('course', run.t)}`;
};
test('the course too: the run without a fall is a star, the one with a fall gold', () => {
  assert.equal(course('course-clean'), 'done 18.016, falls 0, medal 4');
  assert.equal(course('course-run'), 'done 20.828, falls 1, medal 3');
});

// Tapes from before are played with the rules of today. If this is red, movement,
// robots, the drill or the range changed: raise TAPE_RULES and write the new line in,
// or runs that are on their way get another result than the player saw.
test('the rules are still the ones with this number', () => {
  const { run } = playTape(flick.tape, 'flick', 5, 1);
  assert.equal(`${TAPE_RULES}: ${run.score} of ${run.shots}, ${run.perHit?.toFixed(9)} s`, '1: 24 of 32, 0.317968750 s');
});

test('a tape is worth nothing on another seed', () => {
  for (const seed of [6, 7, 8]) {
    const other = playTape(flick.tape, 'flick', seed, 1);
    assert.equal(other.parted, 32 * Math.round(other.parted! / 32));
    assert.ok(other.run.score < flick.run.score / 3, `seed ${seed}: ${other.run.score} of ${flick.run.score}`);
  }
});

// A tape made by a program: fires every tick, once from its own feet and once from
// the middle of the range, always right at a robot.
test('shots faster than the gun, or from where you never were, change nothing', () => {
  const forged = (from: Vec3 | null) => {
    const run = new Session('flick', 5, 1);
    const p = new Player(run.mark().pos);
    const tape = new Tape(run);
    let hits = 0;
    while (run.phase !== 'done') {
      const input = still();
      tape.hands(input, p);
      p.step(input, TICK_DT, TRAINING);
      run.step(TICK_DT, { pos: p.pos, yaw: 0, pitch: 0, onGround: true, gun: 0 });
      run.events.length = 0;
      const robot = run.actors()[0];
      if (robot) tape.shot(p.pos, from ?? p.pos, aimAt(from ?? p.pos, robot.pos));
      if (robot) hits++;
    }
    return { played: playTape(tape.end(), 'flick', 5, 1), hits };
  };
  const fast = forged(null);
  assert.ok(fast.hits > 300, 'it fired all the time');
  assert.ok(fast.played.run.shots <= 34, `${fast.played.run.shots} shots in 40 s, with ${RAIL_COOLDOWN} s between two`);
  // As if it had stood at your mark, aiming from somewhere else.
  assert.ok(forged({ x: -20, y: 5, z: 0 }).played.run.score < 5);
});

test('broken tapes are refused, whatever is in them', () => {
  const t = flick.tape;
  bad(new Uint8Array(0), 'size');
  bad(new Uint8Array(300_000), 'size');
  bad(Uint8Array.from([TAPE_RULES + 1, ...t.subarray(1)]), 'rules');
  bad(t.subarray(0, t.length - 40), 'short');
  bad(Uint8Array.from([...t, 0]), 'rest');
  const cut = Uint8Array.from(t);
  new DataView(cut.buffer).setUint32(1, 0, true);
  bad(cut, 'length');
  new DataView(cut.buffer).setUint32(1, 0xffffffff, true);
  bad(cut, 'length');
  // Any single byte changed: an error of ours or another run, never a crash or a hang.
  for (let k = 5; k < t.length; k += 997) {
    const x = Uint8Array.from(t);
    x[k] ^= 0x55;
    try {
      const { run } = playTape(x, 'flick', 5, 1);
      assert.ok(Number.isFinite(run.t) && run.score <= 40);
    } catch (e) {
      assert.ok(e instanceof BadTape, String(e));
    }
  }
});
