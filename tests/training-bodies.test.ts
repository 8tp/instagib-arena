// The robots of the training range are the match's: on the lowest graphics each
// has its own rim far away (src/game/character/far-edge.ts).
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import * as THREE from 'three';
import { NO_FAR_EDGE } from '../src/game/character/far-edge';
import type { Actor } from '../src/game/training/session';

// What only Vite can load.
registerHooks({
  resolve: (id, from, next) => (/^virtual:|\/custom\/load$|\?url$/.test(id) ? { url: 'data:text/javascript,export default {}', shortCircuit: true } : next(id, from)),
});
const { BOTS } = await import('../src/game/bot-looks');
const { Bodies } = await import('../src/game/training/bodies');

test('every robot of the range has a rim of its own', () => {
  const bodies = new Bodies(new THREE.Scene());
  const actors = BOTS.map((b, i): Actor => ({ id: `r${i}`, name: b.name, pos: { x: i, y: 0, z: 0 }, yaw: 0, pitch: 0, headsOnly: false, ready: true }));
  bodies.sync(1 / 60, actors, () => {});
  const rims: unknown[] = [];
  bodies.outlined((body, shown) => {
    if (shown) rims.push(body.uniforms.uFarEdge);
  });
  bodies.dispose();
  assert.equal(rims.length, BOTS.length);
  assert.equal(new Set(rims).size, BOTS.length);
  assert.ok(!rims.includes(NO_FAR_EDGE));
});
