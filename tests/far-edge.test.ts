// The rim of far robots on the lowest graphics (src/game/character/far-edge.ts):
// when it is on, how much of it, and in which colour.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createCharacterMaterial } from '../src/game/character/body';
import { FAR_EDGE_INK, FAR_EDGE_SIZE, FarEdge, farInk, rimFor, setFarEdge, setFarWalls, type Worn } from '../src/game/character/far-edge';
import { TEAM_COLORS } from '../src/game/constants';
import type { AABB, Vec3 } from '../src/game/types';
import { bakeLightmap } from '../src/game/world/lightmap';
import { seen, WallTone, type Lab } from '../src/game/world/wall-tone';

// A room 24 m long: a white wall at +x, a black one at -x, open sky to the
// sides, and a noclip door just in front of the white wall (no recess here).
const box = (a: Vec3, b: Vec3): AABB => ({ min: a, max: b });
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const boxes = [box(v(-13, -1, -20), v(13, 0, 20)), box(v(12, 0, -10), v(13, 6, 10)), box(v(-13, 0, -10), v(-12, 6, 10))];
const lm = bakeLightmap(boxes, box(v(-14, -2, -21), v(14, 8, 21)), boxes.map(() => true), {
  texel: 1, maxTexels: 4096, ambientUp: [1, 1, 1], ambientDown: [1, 1, 1], aoRadius: 1, aoStrength: 0.5, aoRays: 8, sky: null, sunDir: null, sunIgnore: () => false, lights: [], coarse: () => 1,
});
const black = new THREE.Color(0, 0, 0);
const light = { uLowSunDir: { value: new THREE.Vector3(0, 1, 0) }, uLowSun: { value: black }, uLowSky: { value: black }, uLowGround: { value: black }, uLowStudio: { value: 0.3 } };
const shading = { uIblRef: { value: 1 }, uWorldSat: { value: 1 }, uSatCap: { value: 1 } };
const door = (id: string, x: number, z: number, face: '+x' | '-x') => ({ id, x, y: 0, z, face });
const tone = new WallTone(boxes, boxes.map(() => true), lm, (f) => new THREE.Color().setScalar([0.2, 0.8, 0.02][f.box]), light, shading, [80, 0, 0], 1, { doors: [{ a: door('a', 11.9, 6, '-x'), b: door('b', -11.9, 6, '+x') }] });
const eye = v(0, 1.6, 0);

const worn = (hex: string): Worn => {
  const c = () => ({ value: new THREE.Color(hex) });
  return { uPlayer: c(), uDyeA: c(), uDyeB: c(), uDyeC: c(), uRim: c(), uDyeP: { value: new THREE.Vector4(0, 1, 1, 0) } };
};
const robot = (hex: string) => Object.assign(new FarEdge(), { worn: worn(hex) });
const lum = (hex: string) => { const c = new THREE.Color(hex); return seen(c.r, c.g, c.b, 1); };

test('the wall behind somebody: white, black, a doorway in the white one, and the sky', () => {
  const [white] = tone.behind(eye, v(8, 0, 0));
  const [dark] = tone.behind(eye, v(-8, 0, 0));
  assert.ok(white > 60, `white wall ${white}`);
  assert.ok(dark < 25, `black wall ${dark}`);
  assert.ok(tone.behind(v(0, 1.6, 6), v(11, 0, 6))[0] < 15, 'a doorway is black');
  assert.ok(tone.behind(eye, v(0, 1.2, 15))[0] > 60, 'open sky counts as what is drawn there');
});

test('on the lowest graphics for everybody, on the others for glowing dyes, never with the enemy outline', () => {
  setFarWalls(tone);
  const strength = (far: FarEdge, at: Vec3) => (far.frame(eye, at, 0), far.uniform.value.x);
  const pale = v(8, 0, 0);
  const ghost = robot('#dff8ff');
  ghost.worn!.uDyeP.value.x = 10;
  setFarEdge(true, false);
  assert.ok(strength(robot('#e8e8e8'), pale) > 0);
  assert.ok(strength(ghost, pale) > 0);
  setFarEdge(false, false);
  assert.equal(strength(robot('#e8e8e8'), pale), 0);
  assert.ok(strength(ghost, pale) > 0);
  for (const low of [true, false]) {
    setFarEdge(low, true);
    assert.equal(strength(ghost, pale), 0);
  }
});

test('as little as it takes: none where a dye stands out, its own hue first, white or black last', () => {
  assert.equal(rimFor(worn('#99df2c'), [15, 0, 0], false).much, 0, 'lime on black');
  const cobalt = rimFor(worn('#2f62d9'), lum('#404040'), false);
  assert.ok(cobalt.much > 0 && cobalt.much <= 1, `cobalt on dark grey stays blue: ${cobalt.much}`);
  assert.ok(rimFor(worn('#2f62d9'), lum('#4c60a8'), false).much > 1, 'cobalt on a blue wall needs more');
  // Without white or black a rim has the dye's own hue: the same share of each colour, at full strength or dark.
  const own = new THREE.Color('#2f62d9');
  for (const dark of [false, true]) {
    const [r, g, b] = farInk(own, dark, 0);
    assert.ok(Math.abs(r / b - own.r / own.b) < 1e-6 && Math.abs(g / b - own.g / own.b) < 1e-6);
  }
  assert.ok(farInk(own, false, 0)[2] > 0.99 && farInk(own, true, 0)[2] < 0.1);
});

// Every wall there is: grey, coloured, dark, pale.
const WALLS: Lab[] = [];
for (let l = 4; l <= 90; l += 7) for (let h = 0; h < 12; h++) for (const c of [0, 14, 30]) WALLS.push([l, Math.cos((h * Math.PI) / 6) * c, Math.sin((h * Math.PI) / 6) * c]);

test('red and blue stay red and blue in front of any wall', () => {
  const [red, blue] = TEAM_COLORS;
  for (const wall of WALLS) {
    const ink = [red, blue].map((hex) => {
      const rim = rimFor(worn(hex), wall, true);
      assert.ok(rim.much <= 1.25 || (rim.much <= 1.375 && rim.on < 26), 'a quarter of the way to white or black, three eighths where the wall is that very colour');
      return { rim, lab: seen(...farInk(new THREE.Color(hex), rim.dark, Math.max(0, rim.much - 1)), 1) };
    });
    const [r, b] = ink.map((q) => q.lab);
    const at = `wall ${wall.map(Math.round)}: red ${r.map(Math.round)}, blue ${b.map(Math.round)}`;
    assert.ok(r[1] > 15 && b[2] < -12, at);
    assert.ok(Math.hypot(r[1] - b[1], r[2] - b[2]) > 40, `${at}: apart in hue alone`);
  }
});

test('dark in front of a pale wall, light in front of a dark one, turning over gently', () => {
  setFarEdge(true, false);
  setFarWalls(tone);
  const at = (fps: number) => {
    const far = robot('#d8d8d8');
    far.frame(eye, v(8, 0, 0), 5000);
    assert.equal(far.uniform.value.y, 1, 'right from the first frame');
    let biggest = 0;
    let half = 0;
    far.worn = worn('#3a3a3a');
    for (let t = 1000 / fps; t <= 1000; t += 1000 / fps) {
      const before = far.uniform.value.y;
      far.frame(eye, v(-8, 0, 0), 5000 + t);
      biggest = Math.max(biggest, before - far.uniform.value.y);
      if (!half && far.uniform.value.y < 0.5) half = t;
    }
    assert.ok(far.uniform.value.y < 0.01);
    return { biggest, half };
  };
  const [slow, fast] = [at(30), at(240)];
  assert.ok(slow.biggest < 0.4, 'no jump between two frames');
  assert.ok(Math.abs(slow.half - fast.half) < 50, `half way after ${slow.half} and ${fast.half} ms`);
});

test('running past a row of pillars the rim never flickers', () => {
  setFarEdge(true, false);
  let changes = 0;
  // Greys from dark to pale: some need a rim on one of the two walls, some turn theirs over.
  for (const hex of ['#303030', '#4a4a4a', '#6a6a6a', '#8a8a8a', '#b0b0b0', '#d8d8d8', '#ffffff']) {
    for (const part of ['x', 'y', 'z'] as const) {
      const far = robot(hex);
      let turns = 0;
      let high = false;
      for (let t = 0; t <= 6000; t += 16) {
        far.frame(eye, v(Math.floor(t / 90) % 2 ? 8 : -8, 0, 0), 9000 + t);
        const now = far.uniform.value[part];
        if (high ? now < 0.3 : now > 0.7) {
          high = !high;
          turns++;
        }
      }
      changes += turns;
      assert.ok(turns <= 13, `${hex} ${part}: ${turns} turns in 6 s`); // at most one flash a second, back and forth
    }
  }
  assert.ok(changes > 6, `${changes} changes in all`);
});

test('every robot of a match has its own; the podium, the Locker and your own hands never wear one', () => {
  const far = new FarEdge();
  assert.equal(createCharacterMaterial(far.uniform).uniforms.uFarEdge, far.uniform);
  assert.deepEqual(createCharacterMaterial().uniforms.uFarEdge.value.toArray(), [0, 0, 0]);
});

test('switched off it changes nothing, and a dying robot keeps its own look', () => {
  // Everything it draws hangs on igFar, which stays 0 unless it is on and nobody is dying.
  assert.match(FAR_EDGE_SIZE.join('\n'), /float igFar = 0\.0;\nif \(uFarEdge\.x > 0\.0 && uFxTime <= 0\.0\) \{/);
  assert.match(FAR_EDGE_INK[0], /^if \(igFar > 0\.0\) \{$/);
});
