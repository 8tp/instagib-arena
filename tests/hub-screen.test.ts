// The Plaza's big screen: a shadow falls where the light from the lens says, and only people fall on it.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import * as THREE from 'three';
import { attachRailgun } from '../src/game/character/gun';
import { Character } from '../src/game/character/character';
import { lensFor, shadeOf, turnOf, wornBy, type ScreenPlace } from '../src/game/hub/screen';
import { BodyGear } from '../src/game/look-runtime';

const PLACES: ScreenPlace[] = [
  { at: { x: 0, y: 14.2, z: -31 }, yaw: Math.PI, w: 40, h: 18.2, lens: { x: 0, y: 5, z: 9.2 } },
  // To the east, seen by a lens that stands off to one side and high up.
  { at: { x: 20, y: 6, z: 3 }, yaw: Math.PI / 2, w: 12, h: 7, lens: { x: 2, y: 9, z: -4 } },
];
// The picture's own axes, as somebody in front of it sees them.
const right = (p: ScreenPlace) => new THREE.Vector3(-Math.cos(p.yaw), 0, Math.sin(p.yaw));
const onPicture = (p: ScreenPlace, u: number, v: number) => new THREE.Vector3(p.at.x, p.at.y, p.at.z).addScaledVector(right(p), u * p.w).add(new THREE.Vector3(0, v * p.h, 0));

test('a shadow lands where the straight line from the lens through somebody meets the picture', () => {
  for (const p of PLACES) {
    const cam = lensFor(p);
    const lens = new THREE.Vector3(p.lens.x, p.lens.y, p.lens.z);
    for (const [u, v] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5], [0.1, -0.3]]) {
      for (const along of [0.15, 0.6, 0.98]) {
        const seen = lens.clone().lerp(onPicture(p, u, v), along).project(cam);
        assert.ok(Math.abs(seen.x / 2 - u) < 1e-4 && Math.abs(seen.y / 2 - v) < 1e-4, `${u} ${v} at ${along}: ${seen.x / 2} ${seen.y / 2}`);
      }
    }
  }
});

test('nobody covers the film: too close to the lens there is no shadow, and who only stands there fades', () => {
  assert.equal(shadeOf(3, 0), 0);
  assert.equal(shadeOf(5, 0), 1);
  assert.equal(shadeOf(20, 10), 1);
  assert.ok(shadeOf(20, 60) < 0.35 && shadeOf(20, 60) > 0);
  // The largest that is still wholly dark is lower than the picture.
  const p = PLACES[0];
  assert.ok((2 * (p.lens.z - p.at.z)) / 5 < p.h);
});

test('too many in the light: your own shadow stays, and nobody loses theirs to a newcomer', () => {
  assert.ok(turnOf(true, 60, false) < turnOf(false, 0, true));
  assert.ok(turnOf(false, 1, true) < turnOf(false, 0, false));
  assert.ok(turnOf(false, 0, false) < turnOf(false, 60, true));
});

test('hats and capes cast, the gun does not', () => {
  const ch = new Character({ colorHex: '#ffffff' });
  attachRailgun(ch);
  assert.equal(wornBy(ch.root).length, 0);
  const gear = new BodyGear(ch.sockets.headTop);
  gear.setLook('hat', { d: 'hat.tophat' });
  gear.setLook('back', { d: 'back.cape.crimson' });
  const names = wornBy(ch.root).map((m) => m.name);
  assert.ok(names.includes('hat.tophat') && names.includes('cape'), names.join());
});

test('the scenery loads outside of vite too, as the build does it to bake the light', async () => {
  const { FILM } = await import('../src/game/hub/film');
  assert.ok(existsSync(fileURLToPath(FILM.film)) && existsSync(fileURLToPath(FILM.still)));
  await import('../src/game/hub/scenery');
});

test('the film is small and only the Plaza asks for it', () => {
  assert.ok(statSync('src/game/hub/film.webm').size < 1_000_000);
  assert.ok(statSync('src/game/hub/film.webp').size < 60_000);
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
  // (The Locker and the hall have a film.ts of their own.)
  const asks = files.filter((f) => [...readFileSync(`src/${f}`, 'utf8').matchAll(/from '([^']*\/film)'/g)].some(([, from]) => posix.join(posix.dirname(f), from) === 'game/hub/film'));
  assert.deepEqual(asks.sort(), ['game/hub/scenery.ts', 'screens/lab/ScreenLab.tsx']);
  const loads = files.filter((f) => /from '[^']*\/scenery'/.test(readFileSync(`src/${f}`, 'utf8').replace(/import type .*/g, '')));
  assert.deepEqual(loads, []); // scenery.ts comes with import(), so not before somebody is there
});
