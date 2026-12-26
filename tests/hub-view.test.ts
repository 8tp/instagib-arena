import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAPS } from '../src/game/arena-map-data';
import { EYE_HEIGHT, TICK_DT } from '../src/game/constants';
import { room, Shoulder, underCrosshair } from '../src/game/hub/shoulder';
import { Player } from '../src/game/player';
import type { AABB, InputState, Vec3 } from '../src/game/types';

const LENS = 0.1; // createCamera's near plane
const inside = (p: Vec3, b: AABB, grow: number) =>
  p.x > b.min.x - grow && p.x < b.max.x + grow && p.y > b.min.y - grow && p.y < b.max.y + grow && p.z > b.min.z - grow && p.z < b.max.z + grow;
const chance = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const NONE: InputState = {
  forward: false, back: false, left: false, right: false, jump: false, jumpPressed: false, dash: false, dashPressed: false, boost: false, boostPressed: false,
  fire: false, firePressed: false, zoom: false, scoreboard: false, chatPressed: false, yawDelta: 0, pitchDelta: 0,
};

// Somebody runs, jumps, boosts and turns about on every map, for a minute each.
function* run(id: string, seconds: number) {
  const { map } = MAPS.find((m) => m.id === id)!;
  const rnd = chance(7 + id.length * 31);
  const player = new Player(map.spawn);
  const s = new Shoulder();
  s.on = true;
  let turn = 0;
  let input = NONE;
  for (let i = 0; i < seconds / TICK_DT; i++) {
    if (i % 40 === 0) {
      turn = (rnd() - 0.5) * 8;
      input = { ...NONE, forward: rnd() < 0.8, back: rnd() < 0.15, left: rnd() < 0.3, right: rnd() < 0.3 };
      player.pitch = (rnd() - 0.6) * 1.6;
      if (rnd() < 0.1) player.pos = { ...map.spawns[Math.floor(rnd() * map.spawns.length)] };
    }
    player.yaw += turn * TICK_DT;
    player.step({ ...input, jumpPressed: i % 23 === 0, boostPressed: i % 97 === 0 }, TICK_DT, map);
    const eye = { ...player.pos, y: player.pos.y + EYE_HEIGHT };
    s.place(eye, player.vel, player.yaw, player.pitch, TICK_DT, map.boxes);
    yield { map, player, s, eye };
  }
}

test('the camera is never in a wall nor behind one, on every map', () => {
  for (const { id } of MAPS) {
    let far = 0, n = 0;
    for (const { map, s, eye } of run(id, 60)) {
      for (const b of map.boxes) assert.ok(!inside(s.at, b, LENS), `${id}: in ${JSON.stringify(b)} from ${JSON.stringify(eye)}`);
      n++;
      if (Math.hypot(s.at.x - eye.x, s.at.z - eye.z) > 1.2) far++;
    }
    assert.ok(far / n > 0.4, `${id}: mostly it has room, ${far / n}`);
  }
});

test('it slides: no jumps while you run about', () => {
  for (const id of ['nuketown', 'backrooms']) {
    const steps: number[] = [];
    let was: Vec3 | null = null;
    for (const { s, player, eye } of run(id, 60)) {
      const at = { x: s.at.x - eye.x, y: s.at.y - eye.y, z: s.at.z - eye.z };
      if (was) steps.push(Math.max(0, Math.hypot(at.x - was.x, at.y - was.y, at.z - was.z) - Math.hypot(player.vel.x, player.vel.y, player.vel.z) * TICK_DT));
      was = at;
    }
    steps.sort((a, b) => a - b);
    const most = (part: number) => steps[Math.floor(steps.length * part)];
    assert.ok(most(0.95) < 0.25, `${id}: 19 of 20 frames ${most(0.95)}`);
  }
});

test('it goes out and comes back within half a second, and at once with reduced effects', () => {
  const s = new Shoulder();
  const eye = { x: 0, y: 1.6, z: 0 };
  const still = { x: 0, y: 0, z: 0 };
  s.on = true;
  for (let i = 0; i < 30; i++) s.place(eye, still, 0, 0, 1 / 60, []);
  assert.ok(s.out === 1 && s.seen && s.at.z > 2.2 && s.at.x > 0.4, JSON.stringify(s.at));
  s.on = false;
  for (let i = 0; i < 30; i++) s.place(eye, still, 0, 0, 1 / 60, []);
  assert.ok(!s.active && !s.seen);
  assert.deepEqual([s.at.x, s.at.y, s.at.z].map((v) => Math.abs(Math.round(v * 1e6) / 1e6)), [0, 1.6, 0]);
  s.on = true;
  s.place(eye, still, 0, 0, 1 / 60, [], false, true);
  assert.equal(s.out, 1);
});

test('with your back to a wall it looks over you, never at the inside of your robot', () => {
  const s = new Shoulder();
  s.on = true;
  const wall: AABB[] = [{ min: { x: -9, y: 0, z: 0.41 }, max: { x: 9, y: 6, z: 1 } }];
  for (let i = 0; i < 90; i++) s.place({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: 0 }, 0, 0, 1 / 60, wall);
  assert.ok(s.at.z < 0.2 && s.at.y > 2, JSON.stringify(s.at));
  const corner = [...wall, { min: { x: 0.41, y: 0, z: -9 }, max: { x: 1, y: 6, z: 9 } }, { min: { x: -9, y: 1.81, z: -9 }, max: { x: 9, y: 3, z: 9 } }];
  for (let i = 0; i < 90; i++) s.place({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: 0 }, 0, 0, 1 / 60, corner);
  assert.equal(s.seen, false, 'under a low ceiling in a corner there is no room for it');
});

test('all of you is in the picture or nothing, and in the open it is always all', () => {
  const still = { x: 0, y: 0, z: 0 }, eye = { x: 0, y: 1.6, z: 0 };
  const floor: AABB = { min: { x: -20, y: -1, z: -20 }, max: { x: 20, y: 0, z: 20 } };
  // Where the neck is in the picture, up and down: 1 is its edge.
  const neck = (s: Shoulder, pitch: number) => {
    const y = 1.5 - s.at.y, z = -s.at.z; // (yaw 0: it looks along -z)
    const ahead = y * Math.sin(pitch) - z * Math.cos(pitch);
    return ahead > 0 ? (y * Math.cos(pitch) + z * Math.sin(pitch)) / ahead / 0.7 : -Infinity;
  };
  for (const far of [0.41, 0.6, 0.8, 1, 1.2, 1.5, 2, 9]) {
    const wall: AABB = { min: { x: -9, y: 0, z: far }, max: { x: 9, y: 6, z: far + 1 } };
    for (let pitch = -1.2; pitch <= 1.2; pitch += 0.2) {
      const s = new Shoulder();
      s.on = true;
      for (let i = 0; i < 90; i++) s.place(eye, still, 0, pitch, 1 / 60, [floor, wall]);
      const at = neck(s, pitch);
      if (s.seen) assert.ok(Math.abs(at) < 1, `wall ${far} m, pitch ${pitch.toFixed(1)}: a piece of you, ${at.toFixed(2)}`);
      if (far > 5 && Math.abs(pitch) < 0.9) assert.ok(s.seen, `in the open, pitch ${pitch.toFixed(1)}`);
      if (far < 0.5 && Math.abs(pitch) < 0.3) assert.ok(s.at.y > 2.8 && !s.seen, `over the head: ${s.at.y}`);
    }
  }
  // Turning about beside a wall it does not come and go all the time.
  const s = new Shoulder();
  s.on = true;
  let changes = 0, was = false;
  for (let i = 0; i < 60 * 20; i++) {
    s.place(eye, still, Math.sin(i / 60) * 0.4, Math.sin(i / 37) * 0.25, 1 / 60, [floor, { min: { x: -9, y: 0, z: 1.3 }, max: { x: 9, y: 6, z: 2 } }]);
    if (s.seen !== was) changes++;
    was = s.seen;
  }
  assert.ok(changes < 16, `${changes} times in 20 s`);
});

test('a thin pole may stand in the way, the camera only never in it', () => {
  const pole: AABB = { min: { x: -0.1, y: 0, z: 1 }, max: { x: 0.1, y: 5, z: 1.2 } };
  const o = { x: 0, y: 1.6, z: 0 }, back = { x: 0, y: 0, z: 1 };
  assert.equal(room(o, back, 2.7, [pole]), 2.7);
  assert.ok(room(o, back, 1.1, [pole]) < 0.79);
  assert.ok(room(o, back, 2.7, [{ min: { x: -1, y: 0, z: 1 }, max: { x: 1, y: 5, z: 1.2 } }]) < 0.79);
});

test('a shot goes from the eye to what is in the middle of the picture', () => {
  const wall: AABB = { min: { x: -20, y: -5, z: -11 }, max: { x: 20, y: 9, z: -10 } };
  const eye = { x: 0, y: 1.6, z: 0 }, camera = { x: 0.55, y: 1.8, z: 2.7 };
  const d = underCrosshair(camera, eye, 0, 0, [wall]);
  const t = -10 / d.z;
  assert.ok(Math.abs(eye.x + d.x * t - 0.55) < 1e-6 && Math.abs(eye.y + d.y * t - 1.8) < 1e-6, 'lands where the camera looks');
  const beside: AABB = { min: { x: 0.3, y: 0, z: 0.5 }, max: { x: 0.8, y: 3, z: 0.9 } };
  assert.deepEqual(underCrosshair(camera, eye, 0, 0, [beside, wall]), d, 'what stands between the camera and you is not aimed at');
});
