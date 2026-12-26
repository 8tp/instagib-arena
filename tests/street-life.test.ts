import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { getFxContext } from '../src/game/fx-pool';
import { StreetLife } from '../src/screens/stage/street-life';

// What a visitor sees of the street, one frame at a time.
function street() {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 200);
  cam.position.set(0, 1.6, 12);
  cam.updateMatrixWorld();
  const life = new StreetLife(scene, false);
  life.layout(cam);
  const [, runner] = scene.children.filter((o) => o !== getFxContext(scene).group); // the shooter, the runner, the dancer
  const drawn = () => {
    let n = 0;
    getFxContext(scene).group.traverseVisible((o) => {
      if (o instanceof THREE.InstancedMesh ? o.count : o instanceof THREE.Mesh ? o.geometry.drawRange.count : o instanceof THREE.Sprite) n++;
    });
    return n;
  };
  const seen = () => {
    if (!runner.visible) return false;
    const p = runner.position.clone().setY(runner.position.y + 1).project(cam);
    return Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
  };
  // Seconds of quiet, then of somebody running, before the first piece flies.
  const watch = () => {
    let quiet = 0, running = 0;
    assert.equal(drawn(), 0, 'nothing in the air at first');
    assert.equal(runner.visible, false, 'nobody there at first, as in the shipped picture');
    for (let i = 0; i < 600; i++) {
      life.update(1 / 60);
      if (drawn()) return { quiet, running, hit: seen() };
      if (seen()) running += 1 / 60;
      else quiet += 1 / 60;
    }
    return assert.fail('nobody was ever shot');
  };
  return { life, watch };
}

test('whoever sees pieces fly in the street has seen who was hit', () => {
  const { life, watch } = street();
  life.begin();
  const first = watch();
  assert.ok(first.quiet > 0.3 && first.quiet < 1.5, `the street stands first: ${first.quiet}`);
  assert.ok(first.running > 0.5, `then somebody runs: ${first.running}`);
  assert.ok(first.hit, 'and is hit in the picture');

  // Away to the Locker with pieces in the air, and back.
  for (let i = 0; i < 20; i++) life.update(1 / 60);
  life.show(false);
  for (let i = 0; i < 30; i++) life.update(1 / 60);
  life.show(true);
  const again = watch();
  assert.ok(again.running > 0.5 && again.hit, `the same after coming back: ${again.running}`);
  life.dispose();
});
