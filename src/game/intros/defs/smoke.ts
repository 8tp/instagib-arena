// Gunsmoke. A shot in the dark, and for that moment the smoke has a shape in it. Then it comes
// out, in the color of its own beam.
import * as THREE from 'three';
import { clamp01, col, mix, smooth } from '../set';
import type { IntroDef } from '../types';

const SHOT = 0.22;
const Y = 0.095;
const STEP = 0.4; // s
const LONG = 0.72; // m
// Two long, heavy steps up to the mark
const walk = [0, 1, 2].map((i) => ({ t: 0.5 + i * STEP, z: 2 * LONG - i * LONG, left: i % 2 === 0 }));

export const smoke: IntroDef = {
  id: 'smoke',
  sec: 2.6,
  name: 1.74,
  words: 'left',
  sfx: '/sounds/intro/smoke.mp3',
  music: '/sounds/intro/smoke-music.mp3',
  body: {
    keys: [
      { t: 0, root: [0, 0, 2 * LONG, 0], hips: [0, -0.06, 0], fL: [-0.17, Y, 0.18], fR: [0.17, Y, -0.16], hR: [0.12, 1.3, -0.33], oR: [0, 8, 0], eR: [1, -0.8, 0.3], hL: [-0.1, 1.24, -0.6], eL: [-0.8, -1, 0.1], r: { hips: [0, -10, 0], spine: [-4, 0, 0], chest: [-4, -6, 0], head: [-4, 14, 0] } },
      { t: SHOT, e: 'linear', hR: [0.12, 1.3, -0.33], oR: [0, 8, 0] },
      { t: SHOT + 0.05, e: 'out', hR: [0.14, 1.36, -0.22], oR: [16, 8, 0], r: { spine: [3, 0, 0], chest: [4, -6, 0], head: [2, 14, 0] } },
      { t: 0.5, hR: [0.3, 1.0, -0.2], oR: [-34, 22, 0], hL: [-0.34, 0.92, 0.04], eL: [-0.7, 0, 1], r: { spine: [-4, 0, 0], chest: [-2, 0, 0], head: [-8, 4, 0] } },
      ...walk.flatMap(({ t, z, left }, i) => {
        const s = left ? 1 : -1;
        const end = i === walk.length - 1;
        if (end) return [];
        // The body goes on evenly; the feet stay where they stand (root space, so they slide back)
        return [
          { t: t + STEP * 0.5, e: 'linear' as const, root: [0, 0, z - LONG / 2, 0], hips: [0.03 * s, -0.02, 0], [left ? 'fR' : 'fL']: [0.15 * s, Y + 0.13, 0.05], [left ? 'fL' : 'fR']: [-0.15 * s, Y, 0], r: { hips: [0, 0, 2.5 * s], spine: [-5, 0, -2 * s], chest: [-3, 0, -1.5 * s], head: [-9, 0, 0] } },
          { t: t + STEP, e: 'linear' as const, root: [0, 0, z - LONG, 0], hips: [0, -0.075, 0], [left ? 'fR' : 'fL']: [0.14 * s, Y, -LONG / 2], [left ? 'fL' : 'fR']: [-0.14 * s, Y + 0.03, LONG / 2], r: { hips: [0, 9 * s, 0], spine: [-6, -4 * s, 0], chest: [-3, -9 * s, 0], head: [-9, 4 * s, 0] }, hL: [-0.3, 0.95, left ? -0.2 : 0.16] },
        ];
      }),
      // Stands, and the gun comes up beside the face, still smoking
      { t: 1.62, e: 'out', root: [0, 0, 0, 0], hips: [0, -0.04, 0.01], fL: [-0.22, Y, -0.12], fR: [0.24, Y, 0.16], hR: [0.3, 1.02, -0.24], oR: [-20, 20, 0], r: { hips: [0, -8, 0], spine: [2, -2, 0], chest: [2, -4, 0], head: [-10, 8, 0] } },
      { t: 1.82, e: 'outBack', hR: [0.4, 1.38, -0.2], oR: [82, 0, 0], eR: [1, -1, 0], hL: [-0.32, 0.96, 0.02], eL: [-1, 0, 0.7], r: { hips: [0, -14, 0], spine: [3, -4, 0], chest: [6, -6, 0], neck: [0, 8, 0], head: [-4, 13, 3] } },
      { t: 3, e: 'linear', hR: [0.4, 1.39, -0.2], r: { chest: [7, -6, 0], head: [-3, 14, 3] } },
    ],
  },
  camera: [
    { t: 0, pos: [0.5, 1.0, 4.4], look: [0, 1.18, 0], fov: 33 },
    { t: 1.5, e: 'linear', pos: [0.15, 0.62, 4.0], look: [-0.25, 1.12, 0], fov: 33 },
    { t: 1.82, e: 'inOut', pos: [-0.12, 0.7, 3.5], look: [-0.55, 1.2, 0], fov: 33 },
    { t: 3, e: 'linear', pos: [-0.2, 0.72, 3.2], look: [-0.55, 1.22, 0], fov: 33 },
  ],
  light: {
    sky: ['#2a2f45', '#05060a', 0.22],
    key: ['#dfe8ff', 2.6, [3.2, 2.4, 0.4]],
    rim: ['#ffffff', 8, [-3.6, 1.9, -1.5]],
    room: { dark: '#020204', panels: [['#cfdcff', 3, [4, 2.2, 0.4], 1.4], ['#ffffff', 3, [-3.8, 2, -2.6], 2.6], ['#ffffff', 1, [0, 5, -1], 2]] },
    fog: ['#020204', 5, 16],
    back: '#020204',
    blur: 0,
    mirror: 1,
    grade: { exposure: 1.05, contrast: 1.22, sat: 1.1, shadows: '#04050c', corners: 0.55, bloom: 0.75 },
  },
  *build(s) {
    const c = s.beam.clone();
    c.multiplyScalar(1 / Math.max(c.r, c.g, c.b));
    s.light.rim.color.copy(c).lerp(W, 0.2);
    s.floor({ color: '#050609', rough: 0.5, wet: 1.6, blur: 1.5, fade: [4.5, 8.5] });
    yield;
    const deep = s.smoke(70, { dark: '#010102', a: c, aFrom: [0.1, 0.55, -0.35], b: '#060910', bFrom: [0.8, 0.5, 0.5], tones: 0.5 }, s.back);
    const near = s.smoke(60, { dark: '#010103', a: c, aFrom: [0, 0.6, -0.4], b: '#070b14', bFrom: [0.8, 0.5, 0.5], thick: 0.9, tones: 0.5 });
    // It hangs in the room already, and rolls apart as somebody walks through it
    for (let i = 0; i < 52; i++) {
      const x = (s.rnd() - 0.5) * 9;
      deep.puff({ at: [x, 0.1 + s.rnd() ** 1.3 * 3, -3 - s.rnd() * 2.4], vel: [Math.sign(x) * 0.35, 0.16, 0.1], size: [0.95 + s.rnd() * 0.5, 1.7 + s.rnd() * 0.7], life: 6, k: 1, wait: -0.5 });
    }
    for (let i = 0; i < 26; i++) {
      const x = (s.rnd() - 0.5) * 3.4;
      const y = 0.35 + s.rnd() * 1.5;
      near.puff({ at: [x, y, -1.05 + s.rnd() * 0.5], vel: [(x > 0 ? 1 : -1) * (1.1 + s.rnd()), 0.1, 0.5], size: [0.45 + s.rnd() * 0.3, 1.0], life: 1.2 + s.rnd() * 0.7, k: 1, wait: -0.2 });
    }
    for (let i = 0; i < 20; i++) {
      const x = (i / 19 - 0.5) * 6.4;
      near.puff({ at: [x, 0.3, -0.75 + s.rnd() * 0.4 + (Math.abs(x) > 1.4 ? 0.8 : 0)], vel: [Math.sign(x) * 0.5, 0.03, 0.1], size: [0.3, 0.75 + s.rnd() * 0.3], life: 5, k: 0.75, wait: -0.5 });
    }
    yield;
    const halo = s.dots('soft', [{ at: [0, 1.2, -6], size: 6, color: c.clone(), k: 0 }, { at: [0, 1.2, -5.8], size: 2.6, color: c.clone().lerp(W, 0.6), k: 0 }], s.back);
    // The shot itself: a line of light past the lens
    const beamAt = { value: 0 };
    const beam = s.mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), s.flat('#ffffff', 5, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    const aura = s.mesh(new THREE.CylinderGeometry(0.075, 0.075, 1, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), s.keep(new THREE.MeshBasicMaterial({ color: col(c, 1.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })));
    for (const b of [beam, aura]) {
      b.castShadow = b.receiveShadow = false;
      b.visible = false;
      b.renderOrder = 8;
    }
    yield;
    const sparks = s.sparks(160, { gravity: 3, drag: 2.6, streak: 0.03 });
    const hand = new THREE.Vector3();
    const muzzle = () => {
      const g = s.actor.gun;
      if (!g) return s.bone('hand.R', hand);
      g.updateWorldMatrix(true, false);
      return hand.set(0, 0.06, -0.72).applyMatrix4(g.matrixWorld);
    };
    s.at(SHOT, () => {
      const m = muzzle();
      s.bang(0.12, 0.12, c);
      beamAt.value = 1;
      const to = V.set(1.3, 1.02, 5).sub(m);
      for (const b of [beam, aura]) {
        b.visible = true;
        b.position.copy(m);
        b.scale.z = to.length();
        b.quaternion.setFromUnitVectors(Z, N.copy(to).normalize());
      }
      sparks.throw({ at: m.toArray(), n: 60, colors: [c, W], out: 2, dir: [0.3, 0.4, 6], size: [0.003, 0.007], life: [0.2, 0.7], k: 4 });
      for (let i = 0; i < 24; i++) {
        const a = s.rnd() * 6.28;
        deep.puff({ at: [m.x + Math.cos(a) * 0.1, m.y + Math.sin(a) * 0.1, m.z - 0.2], vel: [Math.cos(a) * 2.6, Math.sin(a) * 1.5 + 0.3, 0.6 - s.rnd()], size: [0.15, 0.85 + s.rnd() * 0.5], life: 2.6, k: 0.8 });
      }
    });
    const eyes = s.dots('soft', [{ at: [0, 0, 0], size: 0.3, tall: 0.075, color: col('#ffffff'), k: 0 }, { at: [0, 0, 0], size: 0.9, tall: 0.5, color: c.clone(), k: 0 }]);
    let wisp = 0;
    const [rim, key] = [s.light.rim.intensity, s.light.key.intensity];
    return (t, dt) => {
      const shot = t < SHOT ? 0 : Math.exp(-(t - SHOT) * 5);
      const up = smooth(0.55, 1.5, t);
      beamAt.value *= Math.exp(-13 * dt);
      beam.scale.x = beam.scale.y = Math.max(0.001, beamAt.value);
      aura.scale.x = aura.scale.y = Math.max(0.001, beamAt.value ** 0.5 * 1.4);
      if (beamAt.value < 0.01) beam.visible = aura.visible = false;
      s.light.rim.intensity = rim * (0.05 + 1.6 * shot + up);
      s.light.key.intensity = key * mix(0, 1, smooth(1.0, 1.7, t));
      s.front.environmentIntensity = mix(0.1, 1, smooth(0.8, 1.7, t));
      halo[0].k = 0.5 * shot + 0.55 * up;
      halo[1].k = 0.9 * shot + 0.3 * up;
      deep.uniforms.ca.value.copy(c).multiplyScalar(0.035 + 1.9 * shot + 0.75 * up);
      near.uniforms.ca.value.copy(c).multiplyScalar(0.02 + 1.3 * shot + 0.42 * up);
      s.own(mix(0.05, 0.4, smooth(1, 1.7, t)));
      s.eyes(t < SHOT ? 0.02 : mix(0.35, 0.8, clamp01((t - 0.5) / 0.5)));
      // They are seen before the rest of it
      s.bone('head', hand);
      const see = smooth(0.3, 0.6, t) * (1 - smooth(1.1, 1.6, t));
      eyes[0].at = eyes[1].at = [hand.x, hand.y + 0.06, hand.z + 0.24];
      eyes[0].k = 1.1 * see;
      eyes[1].k = 0.35 * see;
      s.coils(t < SHOT ? 1 : smooth(0.6, 2, t));
      s.wind.set(3, 0.4, -3);
      // Smoke from the barrel when it is up
      wisp -= dt;
      if (t > 1.84 && wisp <= 0) {
        wisp = 0.03;
        near.puff({ at: muzzle().toArray(), vel: [0.04 * Math.sin(t * 9), 0.7, 0.02], size: [0.008, 0.045], life: 0.65, k: 0.3 });
      }
    };
  },
};
const V = new THREE.Vector3();
const N = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);
const W = new THREE.Color('#ffffff');
