// Afterburner: only at speeds nobody runs at, gone a moment later, and never there
// for players who turned effects down.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import * as THREE from 'three';
import { WALK_SPEED } from '../src/game/constants';
import { Character } from '../src/game/character/character';
import { HeelTrail, trailRank } from '../src/game/character/heel-trail';
import { fxFlags } from '../src/game/fx/fx-settings';

beforeEach(() => Object.assign(fxFlags, { reduced: false, low: false }));

function wearer(rank = 3) {
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  const ch = new Character();
  scene.add(group);
  group.add(ch.root);
  const trail = new HeelTrail(ch, rank);
  const go = (speed: number, seconds: number, fps = 60) => {
    for (let t = 0; t < seconds; t += 1 / fps) {
      group.position.z -= speed / fps;
      trail.update(1 / fps);
    }
  };
  // The strip's drawn length behind the wearer, in metres.
  const reach = () => {
    const mesh = scene.getObjectByName('heel-trail') as THREE.Mesh | undefined;
    if (!mesh?.visible) return 0;
    const z = mesh.geometry.getAttribute('position').array as Float32Array;
    let far = 0;
    for (let i = 2; i < mesh.geometry.drawRange.count; i += 3) if (i < z.length) far = Math.max(far, z[i] - group.position.z);
    return far;
  };
  return { scene, group, trail, go, reach };
}

test('running leaves nothing, a boost does, and it is gone a moment after', () => {
  const w = wearer();
  w.go(WALK_SPEED, 1);
  assert.equal(w.trail.visible, false);
  w.go(18, 0.6);
  assert.equal(w.trail.visible, true);
  const long = w.reach();
  assert.ok(long > 2 && long < 18 * 0.32, `${long} m`);
  w.go(WALK_SPEED, 0.7);
  assert.equal(w.trail.visible, false);
});

test('the same length at 30 and at 240 frames a second', () => {
  const at = (fps: number) => {
    const w = wearer();
    w.go(18, 1, fps);
    return w.reach();
  };
  assert.ok(Math.abs(at(30) - at(240)) < 0.8, `${at(30)} / ${at(240)}`);
});

test('a respawn draws no line across the map', () => {
  const w = wearer();
  w.go(18, 0.5);
  w.group.position.set(80, 3, -40);
  w.trail.update(1 / 60);
  assert.equal(w.trail.visible, false);
});

test('off with reduced effects, on the lowest graphics, and while its wearer is hidden', () => {
  for (const flag of ['reduced', 'low'] as const) {
    const w = wearer();
    Object.assign(fxFlags, { reduced: false, low: false, [flag]: true });
    w.go(20, 0.5);
    assert.equal(w.trail.visible, false, flag);
  }
  Object.assign(fxFlags, { reduced: false, low: false });
  const w = wearer();
  w.go(20, 0.5);
  w.group.visible = false;
  w.go(20, 0.05);
  assert.equal(w.trail.visible, false);
});

test('ranks: 1 to 4, anything else is no trail or the nearest one', () => {
  assert.equal(trailRank(undefined), 0);
  assert.equal(trailRank({ d: 'trail.none' }), 0);
  assert.equal(trailRank({ d: 'trail.afterburner' }), 1);
  assert.equal(trailRank({ d: 'trail.afterburner', r: 4 } as never), 4);
  assert.equal(trailRank({ d: 'trail.afterburner', r: 9 }), 4);
});
