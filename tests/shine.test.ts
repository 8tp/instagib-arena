import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCharacterMaterial } from '../src/game/character/body';
import { makeDrive, surfaceMaterial } from '../src/game/gun/custom/kit';
import { GunMaterial, STOCK_FINISH } from '../src/game/gun/gun-material';
import { SHINE, large } from '../src/game/shine';

test('reflections are held back only while a large view is drawn', () => {
  const play = SHINE.value;
  assert.ok(play >= 1e3, 'in play the limit is out of reach');
  assert.equal(large(() => SHINE.value) < 1.5, true);
  assert.equal(SHINE.value, play);
  assert.throws(() => large(() => assert.fail('a draw that breaks')));
  assert.equal(SHINE.value, play);
});

test('the robot, the standard gun and the special guns all have the limit', () => {
  const materials: [string, THREE.Material, { fragmentShader: string; vertexShader: string }][] = [
    ['robot', createCharacterMaterial().material, THREE.ShaderLib.physical],
    ['standard gun', new GunMaterial(STOCK_FINISH, { lod: 'low' }), THREE.ShaderLib.standard],
    ['special gun', surfaceMaterial(makeDrive(STOCK_FINISH), { key: 'test', frag: '' }), THREE.ShaderLib.standard],
  ];
  for (const [name, m, lib] of materials) {
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    m.onBeforeCompile(shader as never, null as never);
    assert.equal(shader.uniforms.uShine, SHINE, name);
    const { fragmentShader: f } = shader;
    assert.equal(f.split('igShine(mirrored)').length, 2, name);
    assert.ok(f.indexOf('float igShine') < f.indexOf('igShine(mirrored)'), name);
    // After the lights are summed, before the coat and the paint are put together.
    assert.ok(f.indexOf('#include <lights_fragment_end>') < f.indexOf('igShine(mirrored)'), name);
    assert.ok(f.indexOf('igShine(mirrored)') < f.indexOf('vec3 outgoingLight'), name);
  }
});
