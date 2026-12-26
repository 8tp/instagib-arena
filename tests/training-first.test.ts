// The first minute, played by somebody who has never played: slow to turn, holds
// W, presses one key at a time and only what the board in front of them shows.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TICK_DT as DT } from '../src/game/constants';
import { TRAINING } from '../src/game/maps/training';
import { Player } from '../src/game/player';
import { FirstMinute } from '../src/game/training/first';
import { FIRST } from '../src/game/training/layout';
import { aimAt, between, wrap } from '../src/game/training/shots';
import type { ArenaMap } from '../src/game/arena-map-data';
import type { InputState } from '../src/game/types';

const KEYS: InputState = {
  forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false,
  boost: false, boostPressed: false, fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0,
};
const map: ArenaMap = { ...TRAINING, boxes: TRAINING.boxes.filter((b) => b.max.x > -2 && b.max.z > 20) };
const EAST = -Math.PI / 2;

function play(turn: number, wait: number, what: { boost?: boolean; dash?: boolean } = { boost: true, dash: true }) {
  const first = new FirstMinute();
  const p = new Player({ ...FIRST.start.pos });
  p.yaw = FIRST.start.yaw;
  const steps: Record<string, number> = { look: 0 };
  let falls = 0;
  let known = 0; // s this step has been on
  let quiet = 0; // s until the next key
  for (let t = 0; t < 90; t += DT) {
    known += DT;
    quiet -= DT;
    const s = first.step;
    // Where they look: the robot, the way ahead, or the ring on the floor.
    const at = s === 'look' || s === 'shoot' ? aimAt(p.pos, first.robots[0].pos) : s === 'boost' && p.onGround ? aimAt(p.pos, FIRST.ring, 0) : { yaw: EAST, pitch: 0 };
    const off = wrap(at.yaw - p.yaw);
    p.yaw += Math.sign(off) * Math.min(Math.abs(off), turn * DT);
    p.pitch += Math.sign(at.pitch - p.pitch) * Math.min(Math.abs(at.pitch - p.pitch), turn * DT);
    const there = between(p, at) < 1.5;
    const input = { ...KEYS };
    if (known > wait) {
      if (s === 'shoot' && there && quiet <= 0) {
        first.hit(first.robots[0].id);
        quiet = 1.2;
      }
      if (s === 'jump') {
        input.forward = true;
        input.jumpPressed = input.jump = p.onGround && p.pos.x > 7;
      }
      if (s === 'boost') {
        input.forward = p.pos.x < 11.2 || !p.onGround;
        input.boostPressed = input.boost = what.boost !== false && there && p.onGround && p.pos.x > 11 && quiet <= 0;
        if (input.boostPressed) quiet = 1.5;
      }
      if (s === 'dash') {
        input.forward = true;
        input.dashPressed = input.dash = what.dash !== false && p.onGround && p.pos.x > 17.5;
        input.jumpPressed = input.jump = what.dash === false && p.onGround && p.pos.x > 19.2;
      }
    }
    p.step(input, DT, map);
    first.update(DT, { pos: p.pos, yaw: p.yaw, pitch: p.pitch, onGround: p.onGround, gun: 0 });
    for (const e of first.events.splice(0)) {
      if (e.kind === 'step') {
        steps[e.step] = t;
        known = 0;
      }
      if (e.kind === 'back') {
        falls++;
        p.pos = { ...e.pos };
        p.resetMotion();
        known = 0;
      }
    }
    if (first.step === 'go') break;
  }
  return { steps, falls, step: first.step };
}

test('somebody new gets through it in well under a minute, one thing after the other', () => {
  const r = play(2, 1.6);
  assert.deepEqual(Object.keys(r.steps), ['look', 'shoot', 'jump', 'boost', 'dash', 'go']);
  assert.ok(r.steps.go < 45, `took ${r.steps.go.toFixed(1)} s`);
  assert.equal(r.falls, 0);
});

test('the block needs the boost and the gap needs the dash', () => {
  assert.equal(play(2, 0.5, { boost: false }).step, 'boost');
  const jumper = play(2, 0.5, { dash: false });
  assert.equal(jumper.step, 'dash');
  assert.ok(jumper.falls > 3, 'puts them back on the block each time');
});

test('whoever runs ahead is not held up', () => {
  const first = new FirstMinute();
  first.update(DT, { pos: { x: 16, y: FIRST.back.dash.y, z: 32 }, yaw: EAST, pitch: 0, onGround: true, gun: 0 });
  assert.equal(first.step, 'dash');
  assert.equal(first.robots.length, 0);
  first.update(DT, { pos: { x: 42, y: FIRST.back.go.y, z: 24 }, yaw: EAST, pitch: 0, onGround: true, gun: 0 });
  assert.ok(!first.events.some((e) => e.kind === 'left'), 'not over yet');
});

test('the lane is one floor with the hub: no slot a beginner could step into', () => {
  for (let x = -6; x <= 19.9; x += 0.2)
    for (let z = 26; z <= 31; z += 0.2) {
      const floor = Math.max(...TRAINING.boxes.slice(2).filter((b) => x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z && b.min.y < 1).map((b) => b.max.y));
      assert.ok(floor >= FIRST.start.pos.y - 0.1, `a hole at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
});
