import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { BODY_ORDER } from '../src/game/character/body';
import { KILL_EFFECTS } from '../src/game/cosmetics';
import { DecalManager } from '../src/game/decals';
import { EffectsManager, spawnRailImpact } from '../src/game/effects';
import { FxPool, getFxContext } from '../src/game/fx-pool';
import { killedByHead, noteKill, noteShot, shotThrough, type Struck } from '../src/game/fx/fx-settings';
import { firstHit, stuffAt, surfaceAt } from '../src/game/fx/surfaces';
import { MAPS, mapById } from '../src/game/map';
import { Railgun } from '../src/game/weapon';

const struck = (): Struck => ({ dx: 0, dy: 0, dz: 0, x: 0, y: 0, z: 0, far: 0 });

test('a body finds the shot that struck it, not another one that went by', () => {
  noteShot({ x: 0, y: 1.5, z: 20 }, { x: 0, y: 1.5, z: -20 }); // through it
  noteShot({ x: -20, y: 1.5, z: 1.8 }, { x: 20, y: 1.5, z: 1.8 }); // later, a step away
  const s = struck();
  assert.equal(shotThrough(0, 0.9, 0, s), true);
  assert.ok(s.dz < -0.99, 'it flies the way the first one went');
  assert.ok(Math.abs(s.y - 1.5) < 1e-6, 'struck where the line passed');
  assert.ok(Math.abs(s.far - 20) < 1e-6);
  assert.equal(shotThrough(40, 0.9, 40, s), false, 'nothing went by there');
});

test('a shot that ended before the body did not strike it', () => {
  noteShot({ x: 100, y: 1, z: 0 }, { x: 104, y: 1, z: 0 });
  assert.equal(shotThrough(110, 1, 0, struck()), false);
});

test('a headshot is known where it happened, and only there', () => {
  noteKill(5, 1, 5, true);
  noteKill(30, 1, 30, false);
  assert.equal(killedByHead(5, 1, 5.5), true);
  assert.equal(killedByHead(30, 1, 30), false);
  assert.equal(killedByHead(-40, 1, 0), null);
});

test('every map says what each of its faces is made of', () => {
  for (const { id } of MAPS) {
    const map = mapById(id);
    map.boxes.forEach((b, i) => {
      for (const n of [{ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }]) {
        const s = surfaceAt(map, i, n);
        assert.ok(s.stuff && s.dust > 0 && s.lit > 0 && s.lit <= 1, `${id} box ${i} ${b.tag ?? ''}`);
      }
    });
  }
});

test('where a rail ended says the same as the box it struck', () => {
  const map = mapById('lounge');
  const from = { x: 0, y: 30, z: 0 };
  const hit = firstHit(map.boxes, from, { x: 0, y: -1, z: 0 }, 100);
  assert.ok(hit && hit.ny === 1);
  const i = map.boxes.findIndex((b) => b === hit.box);
  assert.equal(stuffAt(map, hit), surfaceAt(map, i, { x: 0, y: 1, z: 0 }).stuff);
});

test('paint and holes share one fixed set of slots, a few of them on the lowest graphics', () => {
  const d = new DecalManager();
  const at = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 200; i++) d.place(at, up, 0xff0000, 1, undefined, i % 2 ? 'splat' : 'hole');
  const all = d.mesh.count;
  d.setQuality(0.5);
  assert.equal(d.enabled, true, 'the lowest graphics keep some');
  for (let i = 0; i < 200; i++) d.place(at, up, 0xff0000, 1, undefined, 'splat');
  assert.ok(d.mesh.count > 0 && d.mesh.count < all);
  d.dispose();
});

test('no paint and no piece is drawn over a robot that is alive', () => {
  // (A piece of a box has two: its inside, then its outside.)
  const all = (new FxPool().group.children as THREE.Mesh[]).flatMap((m) => [m.material].flat().map((mat) => ({ m, mat })));
  const solid = all.filter(({ mat }) => mat.blending !== THREE.AdditiveBlending);
  assert.ok(solid.length >= 12);
  for (const { m, mat } of solid) {
    if (mat.colorWrite) assert.ok(!mat.transparent && !mat.depthWrite && m.renderOrder < BODY_ORDER - 1, 'seen: before the outline and the body');
    else assert.ok(mat.depthWrite && m.renderOrder > BODY_ORDER, 'its depth: after them');
  }
});

test('cleared is empty: no beam, piece, paint, smoke or light of any finisher is left', () => {
  const scene = new THREE.Scene(), fx = new EffectsManager(), gun = new Railgun();
  const at = new THREE.Vector3(0, 1, 0), far = new THREE.Vector3(0, 1, -20), dir = new THREE.Vector3(0, 0, -1);
  const drawn = () => {
    const out: string[] = [];
    getFxContext(scene).group.traverseVisible((o) => {
      if (o instanceof THREE.InstancedMesh) { if (o.count) out.push('pieces'); }
      else if (o instanceof THREE.PointLight) { if (o.intensity) out.push('light'); }
      else if (o instanceof THREE.Mesh) { if (o.geometry.drawRange.count) out.push(o.name || 'mesh'); }
      else if (o instanceof THREE.Sprite) out.push('flash');
    });
    return out;
  };
  for (const { id } of KILL_EFFECTS) {
    fx.spawnKillBurst(scene, at, true, id, 0x3fd69a);
    gun.spawnBeam(at, far, scene);
    spawnRailImpact(scene, far, new THREE.Vector3(0, 0, 1), dir, 0xffffff, 0x3fd69a);
    fx.spawnInBurst(scene, at);
    fx.step(0.02, scene);
    fx.step(0.02, scene);
    assert.ok(new Set(drawn()).size >= 3, `${id}: ${[...new Set(drawn())]}`);
    fx.spawnKillBurst(scene, at, false, id, 0x3fd69a); // still waits for its body
    fx.clear(scene);
    assert.deepEqual(drawn(), [], id);
    fx.step(0.02, scene);
    assert.deepEqual(drawn(), [], `${id}, a frame later`);
  }
  fx.dispose(scene);
});
