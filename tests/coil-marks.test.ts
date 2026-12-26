import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import * as THREE from 'three';
import { RAILGUN_FINISHES, railgunFinishById, type RailgunFinish } from '../src/game/cosmetics';
import { AttachedRailgun } from '../src/game/character/gun';
import '../src/game/gun/custom/index';
import { coilMarks } from '../src/game/gun/coil-marks';
import { PART } from '../src/game/gun/gun-geometry';
import { GunMaterial } from '../src/game/gun/gun-material';
import { STRAW, TOO_CLOSE, VIOLET, hueGap } from '../src/game/gun/stain';
import { applyFinishLook } from '../src/game/look-runtime';
import type { Loadout } from '../src/game/items/types';
import { buildRailgun } from '../src/game/weapon-model';

// Run with: node --import tsx --test tests/coil-marks.test.ts
const wearing = (r?: number) => ({ mark: { d: 'mark.coil', ...(r === undefined ? {} : { r }) } }) as unknown as Loadout;
const realNow = performance.now.bind(performance);
afterEach(() => void (performance.now = realNow));

test('rank n marks n coils, and nothing else marks any', () => {
  const marks = (r?: number) => coilMarks((wearing(r) as unknown as { mark: { d: string } }).mark);
  assert.deepEqual([1, 2, 3, 4].map(marks), [1, 2, 3, 4]);
  assert.deepEqual([marks(), marks(0), marks(-3), marks(99), marks(NaN)], [1, 1, 1, 4, 1]);
  assert.deepEqual([coilMarks(undefined), coilMarks({ d: 'mark.none' }), coilMarks({ d: 'trail.afterburner' })], [0, 0, 0]);
});

test('a whole reload lights the gun the same with four marks as with none', () => {
  let now = 5000;
  performance.now = () => now;
  const reload = (marks: number) => {
    now = 5000;
    const gun = buildRailgun(railgunFinishById('gun.stock').data);
    gun.setMarks(marks);
    const mesh = gun.group.getObjectByProperty('type', 'Mesh') as THREE.Mesh;
    const u = (gun.glow as GunMaterial).gun;
    const seen: number[][] = [];
    gun.setCharge(1);
    gun.notifyFire();
    for (let t = 0; t <= 1.6; t += 1 / 60) {
      now = 5000 + t * 1000;
      gun.setCharge(Math.min(1, t / 1.2));
      (mesh.onBeforeRender as () => void)();
      seen.push([...u.uCoil.value, u.uCore.value, u.uCap.value, u.uFlash.value, u.uHeat.value].flatMap((c) => c.toArray()).concat(u.uWin.value.toArray(), u.uSpin.value.toArray()));
    }
    gun.dispose();
    return seen;
  };
  const plain = reload(0);
  assert.ok(new Set(plain.map(String)).size > 30, 'the reload was not driven');
  assert.deepEqual(reload(4), plain);
});

test('the marks stain metal: they write no light, and the coils light the metal as if unmarked', () => {
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  new GunMaterial(undefined).onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms);
  const glsl = shader.fragmentShader;
  const from = glsl.indexOf('if (uMarks >');
  const block = glsl.slice(from, glsl.indexOf('return s;', from));
  assert.ok(from > 0 && block.length > 100);
  assert.deepEqual([...new Set([...block.matchAll(/\bs\.(\w+) \*?\+?=/g)].map((m) => m[1]))], ['albedo', 'rough'], 'only the metal colour (and the shared roughness clamp)');
  assert.ok(glsl.lastIndexOf('s.lit = s.albedo;', from) > 0 && glsl.includes('gunS.lit * gunBounce('));
  assert.equal(glsl.split('uMarks').length - 1, 3, 'declared once, read in the one block');
});

test('a custom gun wears one gold stud per rank, on top of the kill counter when it has one', () => {
  for (const id of ['gun.popgun', 'gun.dragon', 'gun.admin']) {
    const gun = buildRailgun(railgunFinishById(id).data);
    const studs = gun.group.getObjectByName('railgun-studs') as THREE.Mesh;
    assert.equal(studs.visible, false, 'built hidden, so it never compiles mid-match');
    const size = [1, 2, 3, 4].map((r) => {
      applyFinishLook(gun, undefined, wearing(r));
      assert.equal(studs.visible, true);
      return studs.geometry.attributes.position.count;
    });
    assert.deepEqual(size.map((n) => n / size[0]), [1, 2, 3, 4]);
    assert.equal(studs.position.y, 0);
    applyFinishLook(gun, undefined, undefined);
    assert.equal(studs.visible, false, 'the next wearer of a reused gun starts clean');
    gun.dispose();
  }
});

test("other players' marks stay on their own gun", () => {
  const marked = new AttachedRailgun();
  const plain = new AttachedRailgun();
  const same = new AttachedRailgun();
  const on = (g: AttachedRailgun) => ((g.getObjectByName('railgun-3p-shell') as THREE.Mesh).material as GunMaterial);
  applyFinishLook(marked, undefined, wearing(3));
  applyFinishLook(same, undefined, wearing(3));
  assert.equal(on(marked).gun.uMarks.value, 3);
  assert.equal(on(plain).gun.uMarks.value, 0);
  assert.equal(on(marked), on(same), 'one material per finish and rank, however many wear it');
  marked.setFinish(railgunFinishById('gun.toxic').data);
  assert.equal(on(marked).gun.uMarks.value, 3, 'kept through a new finish');
});

test('the marks never have the colour of the metal they are on or of the charge beside them', () => {
  const stainOf = (f: RailgunFinish) => {
    const u = new GunMaterial(f).gun;
    const housing = f.pattern === 'hazard' ? u.uPatA.value : u.uPartCol.value[PART.METAL];
    const at = u.uStain.value[0];
    return { violet: at.equals(VIOLET.atBand), gap: Math.min(...[housing, u.uPartCol.value[PART.METAL_LT], u.uAccent.value].map((c) => hueGap(at, c))) };
  };
  const violet: string[] = [];
  for (const f of RAILGUN_FINISHES) {
    if (f.data.model) continue;
    const s = stainOf(f.data);
    assert.ok(s.gap >= TOO_CLOSE, `${f.id}: ${s.gap.toFixed(0)}`);
    if (s.violet) violet.push(f.id);
  }
  for (const id of ['gun.gold', 'gun.hazard', 'gun.olive']) assert.ok(violet.includes(id), id);
  assert.ok(!violet.includes('gun.stock'));
  // A finish nobody has made yet: grey with orange coils, then the same with blue ones.
  const next = { body: 0x202020, metal: 0x404040, metalLt: 0x909090, accentHot: 0xffffff };
  assert.equal(stainOf({ ...next, accent: STRAW.atBand.getHex() }).violet, true);
  assert.equal(stainOf({ ...next, accent: 0x2f8fff }).violet, false);
});
