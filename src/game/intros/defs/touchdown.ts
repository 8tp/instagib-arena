// Touchdown. Out of the evening sky into the street: the road jumps, every lamp bursts, and in
// the dark that is left two eyes come on.
import * as THREE from 'three';
import { clamp01, col, mix, smooth } from '../set';
import type { IntroDef, V3 } from '../types';

const HIT = 0.5;
const Y = 0.095;
const STREET = -3; // the lamps hang over it from here on back
const HIGH = 6.6; // where it is when the picture opens: near enough to see who falls

export const touchdown: IntroDef = {
  id: 'touchdown',
  sec: 2.6,
  name: 1.72,
  words: 'left',
  sfx: '/sounds/intro/touchdown.mp3',
  music: '/sounds/intro/touchdown-music.mp3',
  body: {
    keys: [
      // Down, knees drawn up, the gun over the head
      { t: 0, root: [0, HIGH, 0.5, 24], hips: [0, 0, 0], fL: [-0.2, 0.42, -0.28], fR: [0.2, 0.3, 0.16], kL: [-0.4, 0, -1], kR: [0.4, 0, -1], hR: [0.42, 1.78, 0.08], oR: [62, -30, 0], eR: [1, 0, 0.4], hL: [-0.62, 1.5, -0.1], eL: [-1, -0.4, 0.4], r: { root: [0, 24, 0], hips: [-14, 0, 0], spine: [-10, 0, 0], chest: [-8, 0, 0], neck: [-8, 0, 0], head: [-18, 0, 0] } },
      { t: HIT - 0.03, e: 'linear', root: [0, 0.45, 0, 10], fL: [-0.26, 0.2, -0.22], fR: [0.28, 0.16, 0.2], r: { hips: [-8, 0, 0], spine: [-4, 0, 0], chest: [-4, 0, 0], neck: [0, 0, 0], head: [-6, 0, 0] } },
      // On the road, all the way down: one fist on it, the gun out behind
      { t: HIT, e: 'linear', root: [0, 0, 0, 0], fL: [-0.27, Y, -0.24], fR: [0.31, Y + 0.02, 0.34] },
      { t: HIT + 0.07, e: 'out', hips: [0, -0.5, 0.05], kL: [-0.5, 0.2, -1], kR: [0.7, -0.6, -0.8], hR: [0.86, 1.36, 0.16], oR: [8, -118, 14], eR: [0.6, -0.4, 1], hL: [-0.3, 0.72, -0.44], eL: [-1, 0.1, 0.2], oL: [0, 0, 0], r: { root: [0, 0, 0], hips: [-26, -8, 0], spine: [-18, -4, 0], chest: [-14, -6, 0], neck: [-10, 0, 0], head: [-22, 6, 0] } },
      { t: HIT + 0.3, hips: [0, -0.45, 0.05], r: { hips: [-24, -8, 0], spine: [-16, -4, 0], chest: [-12, -6, 0], neck: [-8, 0, 0], head: [-20, 6, 0] } },
      // The head first, then the rest of it
      { t: 1.12, hips: [0, -0.45, 0.05], hR: [0.86, 1.36, 0.16], oR: [8, -118, 14], hL: [-0.3, 0.72, -0.44], r: { hips: [-24, -8, 0], spine: [-14, -4, 0], chest: [-10, -6, 0], neck: [12, 0, 0], head: [22, 8, 0] } },
      { t: 1.6, e: 'inOut', hips: [0.02, -0.05, 0.02], kL: [-0.3, 0, -1], kR: [0.4, 0, -1], fL: [-0.24, Y, -0.16], fR: [0.27, Y, 0.16], hR: [0.36, 1.12, -0.16], oR: [20, 40, 0], eR: [1, -0.5, 0.4], hL: [-0.42, 0.98, 0.02], eL: [-1, 0, 0.5], r: { hips: [0, -14, 0], spine: [4, -4, 0], chest: [6, -4, 0], neck: [0, 8, 0], head: [-4, 12, 0] } },
      // On the beat the gun is over the shoulder, a hand on the hip
      { t: 1.78, e: 'outBack', hR: [0.27, 1.27, -0.2], oR: [120, 66, 0], eR: [0.8, -1, -0.1], hL: [-0.31, 1.0, -0.04], eL: [-1, 0.1, 0.35], hips: [0.045, -0.03, 0.02], r: { hips: [0, -16, 4], spine: [3, 2, -3], chest: [7, 4, -3], neck: [0, 6, 0], head: [1, 14, 5] } },
      { t: 2.8, e: 'linear', hR: [0.27, 1.28, -0.2], r: { chest: [8, 3, -3], head: [2, 15, 5] } },
    ],
  },
  camera: [
    { t: 0, pos: [1.0, 0.3, 4.6], look: [-0.1, HIGH + 0.6, 0.4], fov: 33, roll: -7 },
    { t: HIT - 0.12, e: 'in', look: [0, 2.7, 0.1], roll: -3 },
    { t: HIT, e: 'linear', pos: [0.85, 0.32, 4.1], look: [0, 0.85, 0], fov: 40, roll: 2 },
    { t: 1.1, e: 'out', pos: [0.3, 0.4, 3.3], look: [-0.16, 0.86, 0], fov: 38, roll: 0 },
    { t: 1.74, e: 'inOut', pos: [-0.35, 0.72, 3.1], look: [-0.62, 1.2, 0], fov: 38, roll: -2 },
    { t: 2.8, e: 'linear', pos: [-0.5, 0.76, 2.8], look: [-0.6, 1.23, 0], fov: 37, roll: -2 },
  ],
  light: {
    sky: ['#8f7bd6', '#3a2140', 0.9],
    key: ['#ffab66', 3.4, [2.6, 3.4, 2.4]],
    rim: ['#8a5bff', 4.2, [-3, 2.2, -3]],
    room: { dark: '#1a1230', panels: [['#ff9a4a', 5, [4, 2.5, 1.5], 3], ['#7a5cff', 5, [-4, 2, -2.5], 3.4], ['#ffd2a0', 1.2, [0, 5, 1], 3], ['#5a3a80', 0.8, [0, 1, 6], 6]] },
    fog: ['#6b3a63', 7, 34],
    back: '#241a3e',
    blur: 0.014,
    mirror: 1,
    grade: { exposure: 1.02, contrast: 1.2, sat: 1.12, shadows: '#0b0618', corners: 0.5, bloom: 0.7 },
  },
  *build(s) {
    s.sky({ top: '#1c1440', mid: '#8a3d80', low: '#ff8a4e', bend: 0.42, sun: { at: [-0.5, 0.05, -1], size: 0.001, color: '#ffb070', k: 0, glow: 0.9, glowColor: '#ff7a3a' } });
    // The street, far away and soft
    const wall = ['#4d2f5a', '#2f3560', '#5a3350', '#38305e'];
    const windows: V3[] = [];
    for (let i = 0; i < 6; i++)
      for (const side of [-1, 1]) {
        const h = 3.2 + ((i * 7 + (side > 0 ? 3 : 0)) % 5) * 0.7;
        const z = STREET - 2 - i * 4.6;
        const x = side * (7.4 + (i % 2) * 0.5);
        s.far([5, h, 4.2], [x, 0, z], wall[(i + (side > 0 ? 1 : 0)) % 4], side < 0 ? '#c4635c' : '#241c40', side > 0 ? '#3a2850' : '#241c40', '#6a3c60');
        s.far([5.5, 0.35, 4.6], [x, h, z], '#2a1b38', '#7a4048', '#241c40');
        for (let k = 0; k < 3; k++) if (s.rnd() > 0.35) windows.push([x - side * 2.95, 1.2 + (k % 2) * 1.5, z - 1.2 + k * 1.2]);
      }
    const panes = s.dots('disc', windows.map((at) => ({ at: [...at] as [number, number, number], size: 0.3, color: col('#ffb45c'), k: 1 })), s.back);
    yield;
    // The road is slabs, and they feel it
    const N = 26;
    const size = 0.46;
    const road = s.solid('#ffffff', { rough: 0.62 });
    s.wet(road, 1.25, 1, 1.6);
    const slabs = new THREE.InstancedMesh(s.keep(new THREE.BoxGeometry(size - 0.02, 0.34, size - 0.02)), road, N * N);
    slabs.receiveShadow = slabs.castShadow = true;
    slabs.frustumCulled = false;
    s.keep(slabs);
    s.add(slabs);
    s.mirror.hide.push(slabs);
    const each = Array.from({ length: N * N }, (_, i) => {
      const x = ((i % N) - N / 2 + 0.5) * size;
      const z = (Math.floor(i / N) - N * 0.68) * size;
      const c = col('#4a4258').multiplyScalar(0.8 + s.rnd() * 0.35);
      if (Math.abs(x + 1.61) < size / 2 && Math.floor((z + 40) / 1.38) % 2 === 0) c.set('#d9a53c');
      slabs.setColorAt(i, c);
      return { x, z, r: Math.hypot(x, z), up: 0.4 + s.rnd() * 0.9, a: (s.rnd() - 0.5) * 1.1, b: (s.rnd() - 0.5) * 1.1 };
    });
    const o = new THREE.Object3D();
    const lay = (clock: number) => {
      each.forEach((e, i) => {
        const u = clock - e.r / 8.5;
        const near = e.r < 0.62 ? 0 : 1;
        const high = near * (e.z > 0.3 ? 0.4 : 1) * e.up * 0.95 * Math.exp(-Math.max(0, e.r - 0.7) / 1.9);
        const jump = u > 0 ? Math.sin(Math.PI * clamp01(u / 0.62)) : 0;
        const left = near * smooth(0, 0.4, u) * Math.exp(-e.r / 1.3) * 0.28;
        o.position.set(e.x, -0.17 + high * jump + left * 0.16 * e.up, e.z);
        o.rotation.set(e.a * (high * jump * 1.5 + left), 0, e.b * (high * jump * 1.5 + left));
        o.updateMatrix();
        slabs.setMatrixAt(i, o.matrix);
      });
      slabs.instanceMatrix.needsUpdate = true;
    };
    yield;
    lay(-1);
    yield;
    const under = s.mesh(new THREE.PlaneGeometry(40, 60).rotateX(-Math.PI / 2), s.flat('#120b1c'), [0, -0.3, 0]);
    under.castShadow = under.receiveShadow = false;
    s.mirror.hide.push(under);
    yield;
    // Lamps on wires from house to house
    const wire = s.flat('#1a1024');
    const lamps: { at: V3; far: number; d: ReturnType<typeof s.dot>; g: ReturnType<typeof s.dot> }[] = [];
    const list: V3[] = [];
    for (let w = 0; w < 4; w++) {
      const z = -1.6 - w * 2.7;
      const y0 = 3.5 + w * 0.35;
      const at = (k: number): V3 => [mix(-5.4, 5.4, k), y0 - (w % 2 ? 0.7 : 1) * 4 * k * (1 - k) * 0.9, z + (w % 2 ? -1 : 1) * (k - 0.5) * 1.6];
      s.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 17 }, (_, i) => new THREE.Vector3(...at(i / 16)))), 32, 0.014, 5), wire).castShadow = false;
      for (let i = 0; i < 8; i++) list.push(at((i + 0.5) / 8));
    }
    const bulbs = s.dots('disc', list.map((at) => ({ at: [at[0], at[1] - 0.09, at[2]], size: 0.075, color: col('#ffc27a'), k: 5 })));
    const glows = s.dots('soft', list.map((at) => ({ at: [at[0], at[1] - 0.09, at[2]], size: 0.62, color: col('#ff8a3a'), k: 0.4 })));
    list.forEach((at, i) => lamps.push({ at, far: Math.hypot(...at), d: bulbs[i], g: glows[i] }));

    yield;
    const sparks = s.sparks(700, { gravity: 7, drag: 1.5, streak: 0.03 });
    const glass = s.bits(260, new THREE.TetrahedronGeometry(0.03), s.solid('#ffd9a8', { rough: 0.1, glow: '#ff9a4a', glowK: 0.8 }), { gravity: 9, drag: 0.6 });
    yield;
    const rock = s.bits(170, new THREE.DodecahedronGeometry(0.06, 0), s.solid('#4f465e', { rough: 0.9, flat: true }), { gravity: 9.5, drag: 0.35, bounce: 0.3 });
    const dust = s.smoke(70, { dark: '#1d1230', a: '#b8582e', aFrom: [0.8, 0.5, 0.5], b: '#4a30a0', bFrom: [-0.9, 0.4, -0.2], thick: 0.5 });
    const ring = s.ring([0, 0.05, 0], 6, col('#ff9a50', 1.6));
    yield;
    // What it leaves behind on the way down
    const tail = s.dots('soft', Array.from({ length: 26 }, () => ({ at: [0, -9, 0] as [number, number, number], size: 0.3, color: col('#ffffff'), k: 0 })));
    const eyes = s.dot('star', [0, 0, 0], 0.9, col('#ffffff'), 0);
    const head = new THREE.Vector3();
    let clock = -1;

    s.at(HIT, () => {
      s.bang(0.34, 0.45, '#ffb070');
      clock = 0;
      ring.value = 0;
      sparks.throw({ at: [0, 0.12, 0], n: 120, colors: ['#ffb060', '#ff6a2a', '#ffd9a0'], out: 8, dir: [0, 2.4, -1.4], room: [2.2, 0.05, 1.6], size: [0.004, 0.009], life: [0.4, 1.3], k: 2.6 });
      rock.throw({ at: [0, 0.1, 0], n: 110, colors: ['#8a7ca0', '#5d5276', '#a08aa8'], out: 4.4, dir: [0, 3.8, 0], room: [1.6, 0.1, 1.6], size: [0.25, 1.3], life: [1.4, 2.6] });
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * 6.283 + s.rnd() * 0.2;
        const q = 0.7 + s.rnd() * 0.5;
        const v = 5 + s.rnd() * 3.5;
        dust.puff({ at: [Math.cos(a) * q, 0.14, Math.sin(a) * q], vel: [Math.cos(a) * v, 0.1 + s.rnd() * 0.5, Math.sin(a) * v], size: [0.14, 0.45 + s.rnd() * 0.4], life: 1.2 + s.rnd() * 0.8, k: 0.75 });
      }
    });
    // The lamps go as it reaches them
    for (const l of lamps)
      s.at(HIT + 0.02 + (l.far - 2) / 26, () => {
        l.d.k = 0;
        l.g.k = 1.5;
        l.g.size = 1.1;
        sparks.throw({ at: l.at, n: 13, colors: ['#ffd9a0', '#ff9a4a'], out: 4.6, dir: [0, 0.6, 0], size: [0.005, 0.011], life: [0.4, 1.1], k: 6 });
        glass.throw({ at: l.at, n: 8, colors: ['#ffffff'], out: 2.6, dir: [0, 0.4, 0], size: [0.4, 1.2], life: [1, 2] });
      });
    const { key, hemi, rim } = s.light;
    const warm = key.color.clone();
    const power = [key.intensity, hemi.intensity, rim.intensity];

    return (t, dt, real) => {
      // The moment it has hit nearly stands still
      s.rate = t < HIT + 0.09 ? 1 : mix(0.16, 1, smooth(0.95, 1.3, t));
      if (clock >= 0) clock += dt;
      lay(clock);
      if (ring.value < 1) ring.value = Math.min(1, ring.value + real / 0.45);
      // Fire on the way down
      const y = Math.max(0, mix(HIGH, 0.45, t / (HIT - 0.03)));
      tail.forEach((d, i) => {
        const u = i / tail.length;
        d.at = [Math.sin(i * 2.4 + t * 40) * 0.12 * u, y + mix(1.55, 0.75, t / HIT) + u * 5.2, 0.5 * (1 - t / HIT) - 0.6];
        d.size = mix(0.85, 0.12, u);
        d.k = t < HIT ? (1 - u) ** 1.5 : 0;
        d.color.set('#ffd0a0').lerp(C.set('#ff5a2a'), u);
      });
      for (const l of lamps) if (l.d.k === 0) {
        l.g.k *= Math.exp(-7 * real);
        l.g.size += real * 1.2;
      }
      const dark = smooth(HIT, HIT + 0.25, t);
      key.intensity = power[0] * mix(1, 0.62, dark);
      hemi.intensity = power[1] * mix(1, 0.5, dark);
      rim.intensity = power[2] * mix(0.8, 1.35, dark);
      key.color.copy(warm).lerp(C.set('#ff8a4a'), dark);
      for (const p of panes) p.k = 1.1 * mix(1, 0.75, dark);
      const gust = 1 - smooth(0.7, 1.1, t); // up from the hole it made
      s.wind.set(t < HIT ? 0 : 9 + 2 * Math.sin(t * 5), t < HIT ? 6 : mix(3, 12, gust), t < HIT ? -6 : -3);
      // Eyes
      const on = smooth(1.02, 1.1, t);
      s.own(0.55);
      s.eyes(t < HIT ? 1 : mix(0.08, 0.6 + 0.6 * Math.exp(-Math.max(0, t - 1.1) * 5), on));
      s.coils(smooth(1.5, 1.75, t));
      s.bone('head', head);
      eyes.at = [head.x, head.y + 0.1, head.z + 0.3];
      eyes.k = t > 1.03 ? 0.42 * Math.exp(-(t - 1.03) * 6) : 0;
      eyes.color.copy(s.color).lerp(C.set('#ffffff'), 0.5);
    };
  },
};
const C = new THREE.Color();
