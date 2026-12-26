// The page where a controller is set up: its spot to try it out, and one setup for each kind.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { mapById, rayAabb } from '../src/game/map';
import { stickLook, stickState } from '../src/game/stick-look';
import { Assist } from '../src/pad/assist';
import type { PadGame } from '../src/pad/now';
import { cleanPad, decodePad, DEFAULT_PAD, encodePad, kindOf, lastKind, lessPad, PAD_KINDS, padSettings, savePad } from '../src/pad/settings';
import { EYE, struck, TRACKS, tryout } from '../src/pad/tryout';
import { MAP_ID } from '../src/screens/stage/places';

const DT = 1 / 60;
const RAD = Math.PI / 180;

test('the robots run on free ground and are seen all the way', () => {
  const map = mapById(MAP_ID);
  const free = (x: number, y: number, z: number, way: THREE.Vector3) => Math.min(60, ...map.boxes.map((b) => rayAabb(new THREE.Vector3(x, y, z), way, b) ?? Infinity).filter((t) => t > 0.01));
  const floor = (x: number, z: number) => 4 - free(x, 4, z, new THREE.Vector3(0, -1, 0));
  assert.ok(Math.abs(floor(EYE.x, EYE.z)) < 0.05);
  for (const { deg, far, half } of TRACKS) {
    const [ax, az] = [-Math.sin(deg * RAD), -Math.cos(deg * RAD)];
    for (let t = -1; t <= 1; t += 0.25) {
      const [x, z] = [EYE.x + ax * far + az * half * t, EYE.z + az * far - ax * half * t];
      assert.ok(Math.abs(floor(x, z)) < 0.05, `${deg}° at ${t}: the ground is at ${floor(x, z).toFixed(2)}`);
      const to = new THREE.Vector3(x - EYE.x, 0, z - EYE.z);
      const way = to.clone().normalize();
      for (const y of [0.35, 1, 1.7]) assert.ok(free(EYE.x, y, EYE.z, way) > to.length() + 0.3, `${deg}° at ${t}: something stands before it`);
    }
  }
});

test('what is under the crosshair is hit, the nearest one, and it comes back', () => {
  const hits: (number | null)[] = [];
  const g = tryout((hit) => hits.push(hit));
  const aim = (i: number) => {
    const [dx, dz] = [g.targets[i].x - EYE.x, g.targets[i].z - EYE.z];
    g.yaw = Math.atan2(-dx, -dz);
    g.pitch = Math.atan2(-0.6, Math.hypot(dx, dz));
  };
  const wait = (s: number) => { for (let i = 0; i < s / DT; i++) g.step(DT, null, null); };
  aim(3);
  assert.equal(struck(g.yaw, g.pitch, g.targets), 3);
  g.press('fire', true);
  g.press('fire', true); // still loading: like in a match
  assert.deepEqual(hits, [3]);
  assert.equal(struck(g.yaw, g.pitch, g.targets), null);
  wait(1.4);
  assert.ok(g.targets[3].gone > 0);
  wait(0.2);
  assert.equal(g.targets[3].gone, 0);
  g.pitch = 1;
  g.press('fire', true);
  assert.deepEqual([hits.at(-1), g.hits], [null, 1]);
});

test('it turns exactly as in a match', () => {
  for (const [x, y] of [[0.6, 0], [0.3, -0.4], [1, 0.02]]) {
    const g = tryout(() => undefined);
    const st = stickState();
    let [yaw, pitch] = [EYE.yaw as number, EYE.pitch as number];
    for (let i = 0; i < 40; i++) {
      g.step(DT, null, { x, y, s: DEFAULT_PAD });
      stickLook(st, x, y, DEFAULT_PAD, 0, DT);
      yaw -= st.yaw;
      pitch -= st.pitch;
    }
    assert.ok(Math.abs(g.yaw - yaw) < 1e-9 && Math.abs(g.pitch - pitch) < 1e-9);
    assert.notEqual(g.yaw, EYE.yaw);
  }
  // The controller itself comes in through the same door as in a match.
  const g = tryout(() => undefined);
  const read: PadGame[] = [];
  g.step(DT, (to) => { read.push(to); to.turn(0.1, 0); }, null);
  assert.ok(read[0] === (g as PadGame) && Math.abs(g.yaw - (EYE.yaw - 0.1)) < 1e-12);
});

test('the aim assist is the same as in a match, and only for the ones that are there', () => {
  const g = tryout(() => undefined);
  const t = g.targets[2];
  const to = () => Math.atan2(-(t.x - EYE.x), -(t.z - EYE.z));
  const help = new Assist();
  let went = 0;
  let ran = 0;
  for (let i = 0; i < 60; i++) {
    g.yaw = to(); // somebody who stays on it
    help.step(g.near!()!, 0, 0, 0.5, 0, DT);
    const was = to();
    g.step(DT, null, null);
    if (i < 30) continue;
    went -= help.yaw;
    ran += was === to() ? 0 : to() - was;
  }
  assert.ok(went / ran > 0.17 && went / ran < 0.21, `${(went / ran).toFixed(2)} of its way`);
  const all = g.near!()!.n;
  g.yaw = to();
  g.pitch = -0.03;
  g.press('fire', true);
  const now = g.near!()!;
  assert.deepEqual([now.n, now.marks.slice(0, now.n).some((m) => m.id === '2')], [all - 1, false]);
});

test('each kind of controller has its own setup, and only what differs is kept', () => {
  const at = { model: '', family: 'xbox', sure: true } as const;
  assert.deepEqual([kindOf(at), kindOf({ ...at, model: 'elite' }), kindOf({ ...at, family: 'playstation' }), kindOf({ ...at, sure: false })], ['xbox', 'elite', 'playstation', 'other']);
  let saved = savePad(undefined, 'elite', { ...DEFAULT_PAD, turn: 400 });
  assert.deepEqual(saved, { by: { elite: { turn: 400 } }, last: 'elite' });
  saved = savePad(saved, 'switch2', { ...DEFAULT_PAD, dead: 0.2 });
  assert.deepEqual([padSettings(saved, 'elite').turn, padSettings(saved, 'switch2').turn, padSettings(saved, 'switch2').dead, lastKind(saved)], [400, DEFAULT_PAD.turn, 0.2, 'switch2']);
  // Back to how the game comes: only this one, and nothing left over at the end.
  saved = savePad(saved, 'elite', null);
  assert.deepEqual([padSettings(saved, 'elite'), padSettings(saved, 'switch2').dead], [DEFAULT_PAD, 0.2]);
  assert.equal(savePad(saved, 'switch2', null), undefined);
});

test('one setup for all of them, from before, is where each begins', () => {
  const old = { ...DEFAULT_PAD, turn: 330, dead: 0.05 };
  for (const kind of PAD_KINDS) assert.equal(padSettings(old, kind).turn, 330);
  const saved = savePad(old, 'edge', { ...padSettings(old, 'edge'), turn: 500 });
  assert.deepEqual([padSettings(saved, 'edge').turn, padSettings(saved, 'edge').dead, padSettings(saved, 'xbox').turn], [500, 0.05, 330]);
  const fresh = savePad(saved, 'edge', null);
  assert.deepEqual([padSettings(fresh, 'edge'), padSettings(fresh, 'xbox').turn], [DEFAULT_PAD, 330]);
  // Gyro left on with one that has a sensor: not with one that has none.
  const gyro = { ...DEFAULT_PAD, gyro: true };
  assert.deepEqual(PAD_KINDS.filter((kind) => padSettings(gyro, kind).gyro), ['playstation', 'edge', 'nintendo']);
  for (const junk of [null, 7, 'x', [], { by: 3 }, { by: { edge: 'no' } }, { last: 'toaster' }]) {
    assert.deepEqual(padSettings(junk, 'edge'), DEFAULT_PAD);
    assert.equal(lastKind(junk), 'xbox');
  }
});

test('a code brings the same setup back, and nothing else gets in', () => {
  const mine = cleanPad({ turn: 410, curve: [0.2, 0.6], full: 0.85, invert: true, assist: false, binds: { ...DEFAULT_PAD.binds, jump: ['p3', 'a'] } });
  assert.match(encodePad(mine), /^IGP-[\w-]+$/);
  assert.deepEqual(decodePad(`  ${encodePad(mine)}\n`), mine);
  assert.deepEqual(decodePad(encodePad(DEFAULT_PAD)), DEFAULT_PAD);
  assert.deepEqual(lessPad(DEFAULT_PAD), {});
  for (const bad of ['', 'IGP-', 'IGP-%%%', 'IGC-e30', 'IGP-WzFd', 'hello', `IGP-${'a'.repeat(9000)}`]) assert.equal(decodePad(bad), null, bad.slice(0, 20));
  const wild = decodePad(`IGP-${btoa('{"turn":1e9,"dead":-4,"curve":[2,-1],"by":{"xbox":{"turn":1}},"binds":{"fire":["__proto__"]}}').replace(/=+$/, '')}`)!;
  assert.deepEqual([wild.turn, wild.dead, wild.curve, wild.binds.fire], [600, 0, [1, 1], ['', '']]);
  assert.ok(!('by' in wild));
});
