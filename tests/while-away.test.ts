import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { EffectsManager } from '../src/game/effects';
import { getFxContext } from '../src/game/fx-pool';
import { mapById } from '../src/game/map';
import { MatchRecorder } from '../src/game/replay-recorder';
import { Railgun } from '../src/game/weapon';
import { goesOnWithoutYou } from '../src/game/while-away';
import type { ReplayPose } from '../src/game/replay';

test('only a match with other people goes on while the mouse is free', () => {
  const paused = { online: true, bots: false, playing: false, watching: false };
  assert.equal(goesOnWithoutYou(paused), true);
  assert.equal(goesOnWithoutYou({ ...paused, playing: true }), false, 'the simulation does it');
  assert.equal(goesOnWithoutYou({ ...paused, watching: true }), false, 'the simulation does it');
  assert.equal(goesOnWithoutYou({ ...paused, bots: true }), false, 'alone in the room, against bots: it waits');
  assert.equal(goesOnWithoutYou({ ...paused, online: false, bots: true }), false);
  assert.equal(goesOnWithoutYou({ ...paused, online: false }), false, 'training');
});

// A full match around somebody in the pause menu: four rails and a kill a second.
function paused(sec: number, stepped: boolean) {
  const scene = new THREE.Scene();
  const effects = new EffectsManager();
  const gun = new Railgun();
  const map = mapById('lounge');
  const fx = getFxContext(scene);
  const count = () => ({ pieces: fx.pool.live.length, beams: fx.railBeams?.slots.filter((s) => s.active).length ?? 0 });
  let most = { pieces: 0, beams: 0 };
  const run = (frames: number, shooting: boolean) => {
    for (let i = 0; i < frames; i++) {
      const at = new THREE.Vector3((i % 7) - 3, 1.2, (i % 5) - 2);
      if (shooting && i % 15 === 0) gun.spawnBeam(at, new THREE.Vector3(8, 1.5, 0), scene, 0xffffff, 0x99ddff, map);
      if (shooting && i % 60 === 0) effects.spawnKillBurst(scene, at, false, 'pulse');
      if (stepped) effects.step(1 / 60, scene);
      const n = count();
      most = { pieces: Math.max(most.pieces, n.pieces), beams: Math.max(most.beams, n.beams) };
    }
  };
  run(sec * 60, true);
  const during = most;
  run(6 * 60, false);
  const after = count();
  effects.dispose(scene);
  return { during, after };
}

test('beams and pieces of a match that goes on stay few, and end by themselves', () => {
  const [ten, sixty] = [paused(10, true), paused(60, true)];
  assert.ok(ten.during.beams > 0 && ten.during.pieces > 0);
  assert.ok(sixty.during.beams <= ten.during.beams + 1, `${sixty.during.beams} beams after a minute, ${ten.during.beams} after 10 s`);
  assert.ok(sixty.during.pieces <= ten.during.pieces * 1.5, `${sixty.during.pieces} pieces after a minute, ${ten.during.pieces} after 10 s`);
  for (const { after } of [ten, sixty]) assert.deepEqual(after, { pieces: 0, beams: 0 });
  const still = paused(10, false);
  assert.ok(still.after.beams > ten.during.beams && still.after.pieces > 0, 'what it was: they hang there');
});

const pose = (x: number): ReplayPose => ({ x, y: 0, z: 0, yaw: 0, pitch: 0, visible: true });
const names = { killerName: 'A', victimName: 'V' };

// A kill, a hidden minute with a triple by the same player and others after it, then playing
// again. `follow`: the clock went on.
function withHiddenMinute(follow: boolean): MatchRecorder {
  const rec = new MatchRecorder();
  const play = (sec: number) => {
    for (let i = 0; i < sec * 60; i++) rec.tick(1 / 60, () => ({ a: pose(i / 60), v: pose(0) }));
  };
  play(10);
  rec.logKill({ killerId: 'a', victimId: 'v', headshot: false, st: 9_900, ...names });
  let last = 0;
  for (const sec of [2, 20, 22, 24, 35, 45, 60]) {
    if (follow) rec.skip(sec - last);
    last = sec;
    if (sec === 60) break; // back
    rec.logKill({ killerId: sec < 30 ? 'a' : 'b', victimId: 'v', headshot: false, st: 10_000 + sec * 1000, ...names });
  }
  play(20);
  return rec;
}

test('a hidden minute is never replayed: nothing of it was seen', () => {
  const seen = { starId: 'a', times: [9_900] };
  const hidden = { starId: 'a', times: [30_000, 32_000, 34_000] };
  const over = { starId: 'a', times: [9_900, 12_000] };
  assert.equal(withHiddenMinute(false).selectPlay(hidden, false)?.kills.length, 3, 'what it was: three kills in one instant');
  const rec = withHiddenMinute(true);
  assert.equal(rec.selectPlay(hidden, false), null);
  assert.equal(rec.selectPlay(over, false), null, 'half of it seen is not a play either');
  assert.equal(rec.selectPlay(seen, false)?.kills.length, 1);
  assert.equal(rec.selectFinale(), null);
  for (const late of [0, 0.3]) rec.logKill({ killerId: 'a', victimId: 'v', headshot: false, st: 90_000 + late * 1000, ...names }, late);
  assert.equal(rec.selectPlay({ starId: 'a', times: [90_000, 90_300] }, true)?.kills.length, 2, 'the frames of the last shot are still to come');
  assert.ok(Math.abs(rec.durationSec - 90) < 0.1);
});
