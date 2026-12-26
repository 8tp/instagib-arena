// The case: every kind has the whole front in its own colors, it costs few draws, the latch
// springs open before it bursts and the badge flies off in one piece.
//   node --import tsx --test tests/case-front.test.ts
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import * as THREE from 'three';
import { CASES, type CaseId } from '../src/game/items/types';
import { setGraphics } from '../src/juice/level';
import { Crate, CRATE_COLOR, CrateShapes } from '../src/screens/case/crate';
import { CRATE, crateShape, PAINTS } from '../src/screens/case/crate-shape';

const WAS = 23; // draws of a case of boards, bands and a lock, each a mesh
const shapes = new CrateShapes();
const kinds = CASES.map((c) => c.id);
const stand = (id: CaseId = 'hat', yaw = -0.3) => {
  const scene = new THREE.Scene();
  return { scene, crate: new Crate(scene, id, new THREE.Vector3(2, 0, 3), shapes, { yaw, scale: 1.12 }) };
};
const bones = (scene: THREE.Object3D, name?: string) => {
  const out: THREE.Bone[] = [];
  scene.traverse((o) => (o as THREE.Bone).isBone && (!name || o.name === name) && out.push(o as THREE.Bone));
  return out;
};
const meshes = (scene: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  scene.traverseVisible((o) => (o as THREE.Mesh).isMesh && out.push(o as THREE.Mesh));
  return out;
};
const draws = (scene: THREE.Object3D) => meshes(scene).reduce((n, m) => n + (Array.isArray(m.material) ? m.geometry.groups.length : 1), 0);
const paints = (scene: THREE.Object3D) => meshes(scene).find((m) => Array.isArray(m.material))!.material as THREE.MeshStandardMaterial[];
const run = (crate: Crate, seconds: number, fps = 60, each?: () => void) => {
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    crate.update(1 / fps);
    each?.();
  }
};
const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
afterEach(() => setGraphics({ lowSpec: false, reducedEffects: false }));

test('every kind has a badge, a latch and eight corners, in its own colors', () => {
  const bodies = new Set<string>();
  for (const id of kinds) {
    const { scene, crate } = stand(id);
    for (const [name, n] of [['badge', 1], ['plate', 1], ['tongue', 1], ['corner', 8], ['lid', 1], ['board', 12], ['band', 6]] as const) assert.equal(bones(scene, name).length, n, `${id}: ${name}`);
    const [body, trim] = paints(scene).map((m) => m.color.getHexString());
    assert.equal(`#${body}`, CRATE_COLOR[id].body);
    assert.equal(`#${trim}`, CRATE_COLOR[id].trim);
    bodies.add(body);
    crate.dispose();
  }
  assert.equal(bodies.size, kinds.length);
});

test('whole or in pieces, it takes fewer draws than it did, and all of them share one shape', () => {
  const a = stand('hat');
  const b = stand('vault');
  const whole = draws(a.scene);
  a.crate.burst(new THREE.Vector3(1, 0, 0));
  assert.ok(whole <= PAINTS.length + 1 && draws(a.scene) <= whole && whole < WAS, `${whole}, ${draws(a.scene)}`);
  assert.equal(meshes(a.scene).find((m) => Array.isArray(m.material))!.geometry, meshes(b.scene).find((m) => Array.isArray(m.material))!.geometry);
});

test('the shape: every corner of it is on one piece, the badge looks out of the front, nothing is under the ground', () => {
  const { geometry: g, pieces } = crateShape();
  const { position: p, skinIndex, skinWeight } = g.attributes;
  const v = new THREE.Vector3();
  let front = -1;
  for (let i = 0; i < p.count; i++) {
    const piece = pieces[skinIndex.getX(i)];
    assert.ok(piece && skinWeight.getX(i) === 1 && skinWeight.getY(i) === 0);
    v.fromBufferAttribute(p, i).add(new THREE.Vector3(...piece.at));
    if (piece.lid) v.add(new THREE.Vector3(0, CRATE.h, -CRATE.d / 2));
    assert.ok(v.y > -0.01 && Math.abs(v.x) < 0.6 && Math.abs(v.z) < 0.6 && v.y < 1, `${piece.name} ${v.toArray()}`);
    if (piece.name === 'badge') front = Math.max(front, v.z);
  }
  assert.ok(front > CRATE.d / 2 + 0.03);
  // Its faces look outwards (a badge drawn from the back is a hole).
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const n = new THREE.Vector3();
  let [good, all] = [0, 0];
  for (let i = 0; i < g.index!.count; i += 3) {
    const [x, y, z] = [0, 1, 2].map((k) => g.index!.getX(i + k));
    n.crossVectors(b.fromBufferAttribute(p, y).sub(a.fromBufferAttribute(p, x)), c.fromBufferAttribute(p, z).sub(a));
    if (n.length() < 1e-9) continue;
    all++;
    if (n.dot(a.fromBufferAttribute(g.attributes.normal, x).add(b.fromBufferAttribute(g.attributes.normal, y)).add(c.fromBufferAttribute(g.attributes.normal, z))) > 0) good++;
  }
  assert.equal(good, all);
});

test('the latch rattles, stays shut, and springs open the same at any frame rate', () => {
  const ends = [30, 144].map((fps) => {
    const { scene, crate } = stand();
    const [tongue] = bones(scene, 'tongue');
    crate.rattle(1.6);
    let most = 0;
    run(crate, 0.3, fps, () => (most = Math.min(most, tongue.rotation.x)));
    assert.ok(most < -0.1 && most > -0.8, `${most}`);
    run(crate, 2, fps);
    assert.ok(Math.abs(tongue.rotation.x) < 0.01);
    crate.unlatch();
    run(crate, 0.1, fps);
    const soon = tongue.rotation.x;
    assert.ok(soon < -1, `open before the shot: ${soon}`);
    run(crate, 2, fps, () => assert.ok(tongue.rotation.x >= -2.9)); // not through the lid
    return tongue.rotation.x;
  });
  assert.ok(Math.abs(ends[0] - ends[1]) < 0.01 && ends[0] < -2.4);
});

test('it bursts: the badge is off first, in one piece, to the side the beam went; everything lands and goes', () => {
  const { scene, crate } = stand();
  run(crate, 0.1);
  const [badge] = bones(scene, 'badge');
  const from = at(badge);
  const others = bones(scene).filter((b) => b !== badge).map((bone) => ({ bone, y: at(bone).y }));
  crate.burst(new THREE.Vector3(1, 0, 0.2));
  assert.ok(at(badge).distanceTo(from) < 1e-6, 'nothing jumps');
  run(crate, 0.05);
  const up = at(badge).y - from.y;
  assert.ok(up > 0.35 && at(badge).x > from.x, `${up}`);
  for (const { bone, y } of others) assert.ok(at(bone).y - y < up);
  let high = 0;
  run(crate, 5, 60, () => (high = Math.max(high, at(badge).y)));
  assert.ok(high < 2.6, `in the picture: ${high}`);
  for (const b of bones(scene)) assert.ok(b.position.y > 0 && b.position.y < 0.2, `${b.name} ${b.position.y}`);
  crate.clear();
  run(crate, 0.5);
  assert.ok(crate.gone);
  crate.dispose();
  assert.equal(scene.children.length, 0);
});

test('less motion: the latch is simply open, and the badge does nothing of its own', () => {
  setGraphics({ reducedEffects: true });
  const { scene, crate } = stand();
  crate.unlatch();
  run(crate, 0.02);
  const [tongue, badge] = [bones(scene, 'tongue')[0], bones(scene, 'badge')[0]];
  assert.ok(Math.abs(tongue.rotation.x + 2.5) < 1e-6);
  const from = at(badge);
  crate.burst(new THREE.Vector3(1, 0, 0));
  run(crate, 0.05);
  assert.ok(at(badge).distanceTo(from) < 0.45);
});

test('the Locker has a picture of every case it sells', () => {
  for (const c of CASES) if (!c.premium) assert.ok(existsSync(new URL(`../public/ui/crate${c.id === 'hat' ? '' : `-${c.id}`}.webp`, import.meta.url)), c.id);
});
