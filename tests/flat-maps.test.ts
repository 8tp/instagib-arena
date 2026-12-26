// Maps in flat colors: the same building as the painted one on every map, nothing seen
// through, no textures, and a color changes without building anything. And what a player
// picks comes back clean, whoever wrote it.
import assert from 'node:assert/strict';
import test from 'node:test';
import type * as THREE from 'three';
import { buildMapMesh, MAPS, mapById, setMapBuildQuality, toneOf } from '../src/game/map';
import { flatSkin, repaintOf } from '../src/game/world/flat';
import { cleanMap, colorsOf, fairOwn, FLAT_LIGHT, FLAT_READY, flatOf, type FlatColors, type FlatLook } from '../src/game/world/flat-sets';

// One map hangs up a clock, whose face is drawn on a canvas.
const pen: object = new Proxy({}, { get: () => () => pen, set: () => true });
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => pen }) } });

const INK: FlatLook = { ...colorsOf({}), light: FLAT_LIGHT };
const meshes = (g: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); });
  return out;
};
// Square metres of walls, floors and ceilings, by the way they face.
function area(g: THREE.Object3D, own: (m: THREE.Mesh) => boolean): number[] {
  const sum = [0, 0, 0, 0, 0, 0];
  for (const m of meshes(g).filter(own)) {
    const p = m.geometry.getAttribute('position');
    const n = m.geometry.getAttribute('normal');
    const i = m.geometry.index!;
    for (let k = 0; k < i.count; k += 3) {
      const [a, b, c] = [i.getX(k), i.getX(k + 1), i.getX(k + 2)];
      const [ux, uy, uz] = [p.getX(b) - p.getX(a), p.getY(b) - p.getY(a), p.getZ(b) - p.getZ(a)];
      const [vx, vy, vz] = [p.getX(c) - p.getX(a), p.getY(c) - p.getY(a), p.getZ(c) - p.getZ(a)];
      const cross = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const face = [n.getX(a), n.getY(a), n.getZ(a)];
      const axis = face.findIndex((v) => Math.abs(v) > 0.9);
      assert.ok(axis >= 0 && cross[axis] * face[axis] > 0, 'turned the right way round');
      sum[axis * 2 + (face[axis] > 0 ? 1 : 0)] += Math.hypot(...cross) / 2;
    }
  }
  return sum;
}
const faces = (m: THREE.Mesh) => /^map:flat-/.test(m.name);

for (const low of [true, false]) {
  test(`flat ${low ? 'lowest' : 'full'}: every wall, floor and ceiling of every map is there`, () => {
    setMapBuildQuality(low);
    for (const { id } of MAPS) {
      const map = mapById(id);
      const flat = buildMapMesh(map, flatSkin(INK));
      const lm = (flat.userData.lightmap as { texels: number }).texels;
      assert.ok(lm > 0);
      const got = area(flat, faces);
      const painted = buildMapMesh(map);
      const want = area(painted, (m) => /^map:/.test(m.name) && m.userData.surface !== 'trim');
      for (let i = 0; i < 6; i++) assert.ok(want[i] > 0 && Math.abs(got[i] - want[i]) < 1, `${id}, side ${i}: ${got[i].toFixed(0)} of ${want[i].toFixed(0)} m2`);
      const mats = meshes(flat).filter(faces).map((m) => m.material as THREE.MeshLambertMaterial);
      assert.ok(mats.every((m) => !m.transparent && m.opacity === 1 && !m.map), `${id}: solid, no pictures`);
      assert.equal(toneOf(flat)!.constructor.name, 'FlatTone');
    }
  });
}

test('another color or light builds nothing', () => {
  const map = mapById('deepend');
  const g = buildMapMesh(map, flatSkin(INK));
  const before = meshes(g).map((m) => [m.geometry.uuid, (m.material as THREE.Material).uuid, (m.material as THREE.Material).version].join());
  const paper = { ...colorsOf({ mapColors: 'paper' }), light: 0 };
  const air = repaintOf(g)!(paper);
  assert.equal(air.background, parseInt(paper.ceiling.slice(1), 16));
  assert.deepEqual(meshes(g).map((m) => [m.geometry.uuid, (m.material as THREE.Material).uuid, (m.material as THREE.Material).version].join()), before);
  assert.equal(repaintOf(buildMapMesh(map)), null, 'painted maps have no such colors');
});

test('six sets, each its own, all real colors', () => {
  assert.equal(new Set(FLAT_READY.map((s) => s.id)).size, 6);
  for (const s of FLAT_READY) for (const c of [s.walls, s.floor, s.ceiling, s.details]) assert.match(c, /^#[0-9a-f]{6}$/);
});

test('unset is painted; a pick comes back as it was; anything else is let go', () => {
  assert.equal(flatOf({}), null);
  assert.equal(flatOf({ mapColors: 'paper' }), null, 'colors alone switch nothing on');
  assert.equal(flatOf({ mapStyle: 'flat' })!.walls, FLAT_READY[0].walls);
  const own = { walls: '#223344', floor: '#667788', ceiling: '#778899', details: '#aabbcc' };
  const mine = { mapStyle: 'flat', mapColors: 'own', mapOwn: own, mapLight: 0.25 } as const;
  assert.deepEqual(cleanMap(mine), mine);
  assert.deepEqual(flatOf(mine), { ...own, light: 0.25 });
  const none = { mapStyle: undefined, mapColors: undefined, mapOwn: undefined, mapLight: undefined };
  for (const bad of [
    { mapStyle: 'see-through', mapColors: 'neon', mapOwn: 'red', mapLight: 'bright' },
    { mapStyle: 1, mapColors: { id: 'ink' }, mapOwn: { ...own, floor: 'url(x)' }, mapLight: NaN },
    { mapStyle: null, mapColors: null, mapOwn: null, mapLight: null },
  ]) assert.deepEqual(cleanMap(bad), none);
  assert.equal(cleanMap({ mapLight: 40 }).mapLight, 1);
  assert.equal(flatOf({ mapStyle: 'flat', mapColors: 'own' })!.walls, FLAT_READY[0].walls, 'own without colors is the first set');
});

// What that is worth in a match is measured on drawn frames (robots at 15 and 40 m, every
// map): with these limits the worst pick is level with the painted map they show best on.
test('own colors: nothing that shows robots better than the maps do', () => {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = (hex: string) => rgb(hex).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
  const one = (hex: string): FlatColors => ({ walls: hex, floor: hex, ceiling: hex, details: hex });
  for (const { id, name: _, ...set } of FLAT_READY) assert.deepEqual(fairOwn(set), set, `${id} is fair as it is`);
  const steps = ['00', '40', '80', 'c0', 'ff'];
  for (const outline of ['#ff2bd6', '#00ff66', '#ffffff', '#ffe000']) for (const r of steps) for (const g of steps) for (const b of steps) {
    const got = fairOwn(one(`#${r}${g}${b}`), { enemyOutline: true, enemyOutlineColor: outline });
    const what = `#${r}${g}${b} beside ${outline}: ${JSON.stringify(got)}`;
    assert.ok(Object.values(got).every((c) => /^#[0-9a-f]{6}$/.test(c)), what);
    assert.ok(Math.abs(lum(got.walls) - lum(got.floor)) > 54, `walls and floor apart, ${what}`);
    assert.ok(lum(got.walls) > 44 && lum(got.floor) > 83 && lum(got.walls) < 201 && lum(got.floor) < 201, `neither black nor white, ${what}`);
    const against = rgb(outline).map((v) => v - lum(outline));
    const far = Math.hypot(...against);
    for (const part of ['walls', 'floor', 'ceiling'] as const) {
      const c = rgb(got[part]);
      assert.ok(Math.max(...c) - Math.min(...c) <= 105, `${part} not glaring, ${what}`);
      if (far > 40) assert.ok(c.reduce((n, v, i) => n + (v - lum(got[part])) * against[i], 0) / far > -20.5, `${part} not the opposite, ${what}`);
    }
  }
  // The pick itself is kept as it was; with another outline it may come out whole.
  const s = { mapStyle: 'flat', mapColors: 'own', mapOwn: one('#00ff00') } as const;
  assert.notDeepEqual(colorsOf(s), s.mapOwn);
  assert.deepEqual(cleanMap(s).mapOwn, s.mapOwn);
  assert.equal(flatOf(s)!.walls, colorsOf(s).walls);
});
