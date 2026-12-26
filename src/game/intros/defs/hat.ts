// High noon. A sun as large as the sky, long shadows, and a hat that comes down where it is
// expected. Whoever wears none tips two fingers to the brow instead.
import * as THREE from 'three';
import { clamp01, col, mix, smooth } from '../set';
import type { IntroDef } from '../types';

const CATCH = 0.86;
const ON = 1.3;
const Y = 0.095;

export const hat: IntroDef = {
  id: 'hat',
  sec: 2.6,
  name: 1.66,
  words: 'left',
  sfx: '/sounds/intro/hat.mp3',
  bare: '/sounds/intro/hat-bare.mp3',
  music: '/sounds/intro/hat-music.mp3',
  body: {
    keys: [
      // Stands wide and still, looking at the ground
      { t: 0, hips: [0, -0.05, 0], fL: [-0.27, Y, -0.04], fR: [0.27, Y, 0.06], kL: [-0.5, 0, -1], kR: [0.5, 0, -1], hR: [0.36, 0.96, -0.06], oR: [-38, 28, 0], eR: [1, 0, 0.6], hL: [-0.4, 0.93, -0.02], eL: [-1, 0, 0.6], oL: [0, 0, 0], r: { hips: [0, -8, 0], spine: [-4, 0, 0], chest: [-4, 0, 0], neck: [-8, 0, 0], head: [-22, 6, 0] } },
      { t: 1.24, hR: [0.36, 0.96, -0.06], oR: [-38, 28, 0], eR: [1, 0, 0.6] },
      { t: 0.5, hips: [0, -0.06, 0], hL: [-0.4, 0.93, -0.02], r: { head: [-22, 6, 0], chest: [-4, 0, 0], neck: [-8, 0, 0], hips: [0, -8, 0] } },
      // The arm goes up without a look
      { t: CATCH, e: 'out', hips: [0.02, -0.03, 0], hL: [-0.5, 1.86, -0.1], eL: [-1, 0, 0.3], oL: [168, 60, 0], r: { hips: [0, -8, -2], spine: [2, 0, 4], chest: [4, 4, 6], neck: [-4, 0, -4], head: [-16, 6, -8] } },
      { t: CATCH + 0.06, e: 'out', hips: [0.02, -0.055, 0], hL: [-0.49, 1.79, -0.1], oL: [168, 60, 0] },
      // Down onto the head
      { t: ON, e: 'inOut', hips: [0, -0.03, 0], hL: [-0.36, 1.84, -0.14], eL: [-1, 0.1, 0], oL: [110, -60, 0], r: { hips: [0, -10, 0], spine: [-2, 0, 0], chest: [-3, 2, 0], neck: [-6, 0, 0], head: [-18, 6, 0] } },
      { t: ON + 0.05, e: 'out', hips: [0, -0.06, 0], hL: [-0.36, 1.78, -0.16] },
      // Up come the eyes
      { t: 1.66, e: 'outBack', hips: [0.03, -0.03, 0], hL: [-0.37, 1.74, -0.2], oL: [104, -62, 0], hR: [0.42, 1.08, -0.16], oR: [30, -76, 0], eR: [1, -0.4, 0.4], r: { hips: [0, -14, 3], spine: [2, 0, -2], chest: [6, 2, -2], neck: [0, 6, 0], head: [-5, 12, 4] } },
      { t: 3, e: 'linear', hL: [-0.37, 1.74, -0.2], r: { chest: [7, 2, -2], head: [-4, 13, 4] } },
    ],
  },
  camera: [
    { t: 0, pos: [0.4, 0.34, 7.2], look: [0.1, 1.55, 0], fov: 30 },
    { t: 0.6, e: 'linear', pos: [0.3, 0.38, 6.7], look: [0.05, 1.5, 0], fov: 30 },
    { t: CATCH + 0.06, e: 'inOut', pos: [0.1, 0.5, 5.2], look: [-0.1, 1.62, 0], fov: 30 },
    { t: ON, e: 'linear', pos: [0, 0.6, 4.7], look: [-0.2, 1.52, 0], fov: 30 },
    { t: 1.68, e: 'inOut', pos: [-0.25, 0.95, 3.5], look: [-0.58, 1.38, 0], fov: 30 },
    { t: 3, e: 'linear', pos: [-0.32, 0.98, 3.2], look: [-0.57, 1.4, 0], fov: 30 },
  ],
  light: {
    sky: ['#ff9a6a', '#6a1c18', 0.42],
    key: ['#ff8a3c', 5.5, [1.6, 1.5, -4.2]],
    rim: ['#ffb98a', 1.35, [-2.8, 2.2, 2.4]],
    room: { power: 0.75, dark: '#3a0f12', panels: [['#ff9a4a', 5, [0.5, 1.6, -5], 5], ['#ffdca6', 2, [-4, 3, 2], 2.2], ['#8a2f24', 1, [0, 0.6, 6], 6]] },
    fog: ['#ff8a48', 14, 60],
    back: '#e0502a',
    blur: 0,
    grade: { exposure: 0.95, contrast: 1.12, sat: 1.12, shadows: '#1c0408', corners: 0.3, bloom: 0.02 },
  },
  *build(s) {
    s.sky({ top: '#c22f2a', mid: '#ee5a2c', low: '#ffa24e', bend: 0.5 });
    // Flat, like cut paper: sun, mesas, dust in layers
    const sun = s.mesh(new THREE.CircleGeometry(9.6, 96), s.flat('#ffe6a8', 1.3, { fog: false }), [0.3, 3.4, -30], s.back);
    const ring = s.mesh(new THREE.RingGeometry(9.9, 11.4, 96), s.flat('#ffc060', 1.0, { fog: false, transparent: true, opacity: 0.35 }), [0.3, 3.4, -30.1], s.back);
    const mesa = (at: readonly [number, number, number], w: number, h: number, c: string) => {
      const p = new THREE.Shape();
      p.moveTo(-w * 0.78, 0);
      for (const [x, y] of [[-0.62, 0.28], [-0.5, 0.34], [-0.44, 0.9], [-0.3, 1], [-0.05, 0.97], [0.02, 0.86], [0.16, 0.88], [0.24, 0.74], [0.4, 0.72], [0.46, 0.3], [0.64, 0.22], [0.85, 0]]) p.lineTo(x * w, y * h);
      return s.mesh(new THREE.ShapeGeometry(p), s.flat(c, 1, { fog: false }), at, s.back);
    };
    mesa([-11, -0.2, -28], 9, 6.4, '#c23a26');
    mesa([12.5, -0.2, -28], 10, 5, '#c23a26');
    mesa([-15, -0.2, -24], 9, 4.4, '#96261f');
    mesa([9, -0.2, -22], 5, 2.3, '#96261f');
    yield;
    const cactus = (x: number, z: number, h: number, c: string) => {
      const m = s.flat(c, 1, { fog: false });
      const g = new THREE.Group();
      const limb = (w: number, l: number, at: readonly [number, number], turn = 0) => {
        const o = new THREE.Mesh(s.keep(new THREE.CapsuleGeometry(w, l, 6, 14)), m);
        o.position.set(at[0], at[1], 0);
        o.rotation.z = turn;
        g.add(o);
      };
      limb(0.13, 1.5, [0, 0.75]);
      limb(0.09, 0.3, [-0.28, 0.72], Math.PI / 2);
      limb(0.09, 0.42, [-0.46, 0.98]);
      limb(0.085, 0.26, [0.26, 0.98], Math.PI / 2);
      limb(0.085, 0.3, [0.42, 1.18]);
      g.position.set(x, 0, z);
      g.scale.setScalar(h);
      s.add(g, s.back);
    };
    cactus(-5.6, -12, 1.9, '#4a1218');
    cactus(4.7, -15, 1.5, '#6d1b1c');
    cactus(7.8, -11, 2.3, '#4a1218');
    yield;
    const ground = s.floor({ color: '#d8622e', rough: 1, size: [70, 0, 70] });
    ground.castShadow = false;
    s.light.key.shadow.camera.far = 40;
    Object.assign(s.light.key.shadow.camera, { left: -3.5, right: 3.5, top: 9, bottom: -9 });
    s.light.key.shadow.camera.updateProjectionMatrix();
    // Dust that runs over the ground
    const dust = s.smoke(26, { dark: '#c4502a', a: '#ff9a52', aFrom: [0.3, 0.7, -0.5], b: '#5c1a10', bFrom: [-0.6, 0.2, 0.6], thick: 0.4, soft: 0.5, tones: 0.9 });
    for (let i = 0; i < 16; i++) dust.puff({ at: [-7 + i * 0.8, 0.05, -2.5 + (i % 4) * 0.7], vel: [2.6, 0.05, 0], size: [0.22, 0.6 + (i % 3) * 0.2], life: 3.6, k: 0.6, wait: -0.3 + (i % 5) * 0.16 });
    const motes = s.dots('disc', Array.from({ length: 46 }, () => ({ at: [(s.rnd() - 0.5) * 7, s.rnd() * 3.2, -1.5 + s.rnd() * 5] as [number, number, number], size: 0.005 + s.rnd() ** 4 * 0.022, color: col('#ffd08a'), k: 0.5 + s.rnd() * 0.8 })));

    yield;
    // The hat: off the head, through the air, into the hand, back onto the head
    const { ch } = s.actor;
    const spot = ch.sockets.headTop;
    const has = spot.children.some((x) => x.name === 'gear.hat' && x.visible && x.children.length > 0);
    const rest = { p: spot.position.clone(), q: spot.quaternion.clone() };
    s.keep({
      dispose: () => {
        spot.position.copy(rest.p);
        spot.quaternion.copy(rest.q);
        ch.loseHat(false);
      },
    });
    const puff = s.sparks(60, { gravity: 2, drag: 3.5 });
    s.at(CATCH, () => {
      s.bang(0.025);
      s.bone('hand.L', V);
      puff.throw({ at: V.toArray(), n: 16, colors: ['#ffdca0'], out: 1.6, size: [0.003, 0.006], life: [0.15, 0.4], k: 1.6 });
    });
    s.at(ON + 0.02, () => s.bang(0.03));
    const home = new THREE.Vector3();
    const homeQ = new THREE.Quaternion();
    const hand = new THREE.Vector3();
    const into = new THREE.Matrix4();
    return (t, dt) => {
      sun.scale.setScalar(1 + 0.03 * smooth(0, 3, t));
      ring.scale.setScalar(1 + 0.05 * Math.sin(t * 5) ** 2);
      motes.forEach((m, i) => {
        m.at[0] += (0.5 + (i % 7) * 0.12) * dt;
        m.at[1] += Math.sin(t * 2 + i) * 0.04 * dt;
        if (m.at[0] > 3.6) m.at[0] -= 7.2;
      });
      s.own(0.45);
      s.eyes(t < 1.36 ? 0.1 : mix(0.1, 0.85 + 1.4 * Math.exp(-(t - 1.36) * 4), smooth(1.36, 1.44, t)));
      s.coils(smooth(1.4, 1.7, t));
      s.wind.set(5 + 1.5 * Math.sin(t * 4), 0.6, -1);
      if (!has) return;
      const off = t < ON;
      ch.loseHat(off);
      spot.position.copy(rest.p);
      spot.quaternion.copy(rest.q);
      if (!off) return;
      s.actor.root.updateMatrixWorld(true);
      spot.getWorldPosition(home);
      spot.getWorldQuaternion(homeQ);
      s.bone('hand.L', hand);
      hand.y += 0.02;
      hand.x -= 0.1;
      // In the air: falls like a plate, turning about itself
      const u = clamp01(t / CATCH);
      if (t < CATCH) {
        P.set(mix(-1.5, 0, u) + Math.sin(u * 5.2) * 0.35 * (1 - u), mix(3.1, 0, u ** 1.35), mix(-0.9, 0, u)).add(HELD.copy(hand));
        E.set(0.35 * Math.sin(u * 7) * (1 - u) + 0.1, u * 13, 0.4 * Math.cos(u * 6) * (1 - u) + 0.25);
        Q.setFromEuler(E);
      } else {
        const k = smooth(CATCH + 0.08, ON, t);
        E.set(0.1, 13, 0.25);
        Q.setFromEuler(E).slerp(homeQ, k);
        P.copy(hand).lerp(home, k);
        P.y += Math.sin(k * Math.PI) * 0.12;
      }
      // From the world into the head it hangs on
      into.copy(spot.parent!.matrixWorld).invert();
      spot.position.copy(P.applyMatrix4(into));
      spot.quaternion.copy(QP.setFromRotationMatrix(into)).multiply(Q);
    };
  },
};
const V = new THREE.Vector3();
const P = new THREE.Vector3();
const HELD = new THREE.Vector3();
const Q = new THREE.Quaternion();
const QP = new THREE.Quaternion();
const E = new THREE.Euler();
