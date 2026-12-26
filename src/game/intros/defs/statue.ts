// The statue. A quiet hall, a stone robot on its block. Then light comes through the stone.
import * as THREE from 'three';
import { col, mix, smooth } from '../set';
import type { IntroDef, V3 } from '../types';

const CRACK = 0.42;
const BURST = 1.28;
const Y = 0.095;
const STAND = 0.62; // height of the block
// As the sculptor saw it: gun to the sky, chest out
const HELD = { hips: [0.03, -0.03, 0.02], fL: [-0.2, Y, -0.16], fR: [0.22, Y, 0.18], hR: [0.44, 1.78, -0.06], oR: [70, -26, 0], eR: [1, 0, 0.5], hL: [-0.31, 1.0, -0.04], eL: [-1, 0.1, 0.4], r: { hips: [0, -14, 3], spine: [4, 2, -2], chest: [9, 4, -2], neck: [2, 6, 0], head: [8, 10, 0] } };

export const statue: IntroDef = {
  id: 'statue',
  sec: 2.6,
  name: 1.7,
  words: 'left',
  sfx: '/sounds/intro/statue.mp3',
  music: '/sounds/intro/statue-music.mp3',
  body: {
    keys: [
      { t: 0, root: [0, STAND, 0, 0], ...HELD },
      { t: BURST - 0.02, e: 'hold', ...HELD },
      // Out of it, with everything it has
      { t: BURST + 0.09, e: 'out', hips: [0, -0.1, 0], hR: [0.72, 1.62, 0.02], oR: [40, -70, 0], hL: [-0.74, 1.5, -0.02], eL: [-1, -0.4, 0.3], r: { hips: [0, -6, 0], spine: [6, 0, 0], chest: [14, 0, 0], neck: [6, 0, 0], head: [14, 2, 0] } },
      { t: 1.56, hips: [0, -0.07, 0], hR: [0.7, 1.58, 0], oR: [34, -66, 0], hL: [-0.72, 1.46, -0.02], r: { chest: [12, 0, 0], head: [10, 2, 0] } },
      { t: 1.78, e: 'outBack', hips: [0.03, -0.03, 0], hR: [0.3, 1.0, -0.3], oR: [30, 84, 0], eR: [1, -0.6, 0.3], hL: [-0.31, 1.0, -0.04], eL: [-1, 0.1, 0.35], r: { hips: [0, -14, 3], spine: [2, 0, -2], chest: [6, -2, -2], neck: [0, 6, 0], head: [-3, 14, 4] } },
      { t: 3, e: 'linear', hR: [0.3, 1.01, -0.3], r: { chest: [7, -2, -2], head: [-2, 15, 4] } },
    ],
  },
  camera: [
    { t: 0, pos: [1.5, 0.75, 5.0], look: [0, 1.62, 0], fov: 34, roll: 0 },
    { t: BURST, e: 'linear', pos: [0.75, 0.62, 4.5], look: [0, 1.66, 0], fov: 33, roll: 0 },
    { t: 1.5, e: 'out', pos: [0.35, 0.7, 4.7], look: [-0.1, 1.68, 0], fov: 34, roll: 1.5 },
    { t: 1.8, e: 'inOut', pos: [-0.2, 0.95, 3.4], look: [-0.66, 1.76, 0], fov: 34, roll: -1 },
    { t: 3, e: 'linear', pos: [-0.3, 1.0, 3.1], look: [-0.64, 1.78, 0], fov: 34, roll: -1 },
  ],
  light: {
    sky: ['#4a6a9a', '#141a2c', 0.5],
    key: ['#bcd4ff', 3.2, [2.6, 5.2, 1.6]],
    rim: ['#5a8cff', 3.2, [-3, 2.4, -3]],
    room: { dark: '#070b16', panels: [['#bcd4ff', 3.4, [3, 5, 1.2], 2.2], ['#5a8cff', 4, [-4, 2.4, -2], 3], ['#26344e', 1, [0, 1, 6], 5]] },
    fog: ['#1b2a48', 6, 26],
    back: '#0c1424',
    blur: 0.012,
    mirror: 1,
    grade: { exposure: 1, contrast: 1.18, sat: 1.1, shadows: '#040818', corners: 0.5, bloom: 0.6 },
  },
  *build(s) {
    s.sky({ top: '#080d1a', mid: '#152340', low: '#2a4474', bend: 0.3 });
    // The hall: columns into the haze, light from high windows
    const stone: [string, string, string] = ['#26364f', '#1b2740', '#3f5678'];
    for (let i = 0; i < 6; i++)
      for (const side of [-1, 1]) {
        const [x, z] = [side * (3.3 + i * 0.1), -1.8 - i * 3];
        const c = s.mesh(new THREE.CylinderGeometry(0.42, 0.48, 9, 14), s.flat(side < 0 ? stone[0] : stone[1], 0.55 + i * 0.07), [x, 4.5, z], s.back);
        c.material = s.keep(new THREE.ShaderMaterial({
          uniforms: { a: { value: col('#0b1222').lerp(col('#22365a'), i / 7) }, b: { value: col('#8fb0e4').lerp(col('#3a5a92'), i / 6) } }, toneMapped: false,
          vertexShader: 'varying vec3 n; varying float h; void main() { n = normal; h = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: 'uniform vec3 a, b; varying vec3 n; varying float h; void main() { float l = smoothstep(-0.1, 0.9, dot(normalize(n), normalize(vec3(0.8, 0.0, 0.35)))); gl_FragColor = vec4(mix(a, b, l * (0.55 + 0.05 * h)), 1.0); }',
        }));
        s.far([1.25, 0.5, 1.25], [x, 0, z], stone[1], stone[1], stone[2], stone[2]);
      }
    s.far([14, 11, 0.4], [0, 0, -22], '#243a60', '#243a60', '#243a60');
    s.dots('soft', [{ at: [0, 5.4, -21], size: 6, tall: 8, color: col('#9fc4ff'), k: 0.5 }], s.back);
    const beams = [[4.4, 9, -2.6, -0.6, 0.6], [5, 9.4, -6, -2, -3], [5.4, 9.6, -10, -1.6, -7]].map(([x, y, z, tx, tz], i) => s.shaft({ from: [x, y, z], to: [tx, 0, tz], r0: 0.5, r1: 1.7, color: '#a8c8ff', k: i ? 0.4 : 0.3 }, i ? s.back : s.front));
    yield;
    s.floor({ color: '#56657f', rough: 0.35, wet: 1.1, blur: 1.6, map: s.paint((x, w) => {
      const n = 8;
      for (let i = 0; i < n * n; i++) {
        x.fillStyle = (i + Math.floor(i / n)) % 2 ? '#d5dbe6' : '#7f8a9e';
        x.fillRect(((i % n) * w) / n, (Math.floor(i / n) * w) / n, w / n, w / n);
      }
    }), size: [9.6, 0, 9.6] });
    s.floor({ color: '#3c4a64', rough: 0.4, wet: 1.1, blur: 1.6, at: [0, -0.004, -12], size: [40, 0, 40] });
    yield;
    // Its block
    const pale = s.solid('#9aa6ba', { rough: 0.7 });
    s.block([1.5, 0.12, 1.5], [0, 0, 0], pale);
    s.block([1.2, STAND - 0.22, 1.2], [0, 0.12, 0], pale);
    s.block([1.34, 0.1, 1.34], [0, STAND - 0.1, 0], pale);

    yield;
    // Stone over everything it is and wears. `uGo` 0 whole, 1 all off; the cracks run ahead.
    const u = { uGo: { value: -0.3 }, uHot: { value: new THREE.Color('#ffc46a').multiplyScalar(9) } };
    const m = s.solid('#d9dce2', { rough: 0.82 });
    m.side = THREE.DoubleSide;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * 0.004;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvRest = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vRest; uniform float uGo; uniform vec3 uHot;
          vec3 h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
          // How near the seam between two pieces, and which piece this is
          vec2 cell(vec3 p) { vec3 i = floor(p), f = fract(p), at = vec3(0.0), id = vec3(0.0); float a = 9.0, b = 9.0;
            for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = vec3(x, y, z), o = g + h3(i + g) - f; float d = dot(o, o); if (d < a) { b = a; a = d; id = i + g; } else if (d < b) b = d; }
            return vec2(sqrt(b) - sqrt(a), h3(id + 7.0).x); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 w = vRest + 0.05 * sin(vRest.yzx * 9.0);
          vec2 big = cell(w * 5.5), small = cell(w * 13.0);
          float vein = sin(vRest.x * 9.0 + 4.0 * sin(vRest.y * 5.0 + vRest.z * 7.0));
          diffuseColor.rgb *= mix(0.8, 1.05, smoothstep(-1.0, -0.2, vein)) * (0.93 + 0.1 * small.y);
          // From the heart outward
          float from = distance(vRest, vec3(0.0, 1.95, 0.0)) * 0.75 + big.y * 0.18;
          float open = smoothstep(from, from + 0.35, uGo + 0.3);
          if (uGo > from + 0.45 + small.y * 0.25) discard;
          float line = (1.0 - smoothstep(0.015 + 0.02 * open, 0.05 + 0.04 * open, big.x)) * open + 0.5 * (1.0 - smoothstep(0.02, 0.09, small.x)) * smoothstep(0.4, 1.0, open);`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gl_FrontFacing ? uHot * line : uHot * 0.35 * open;');
    };
    const coat = s.coat(m);
    yield;
    const bits = s.bits(420, new THREE.IcosahedronGeometry(0.04, 0).scale(1, 0.55, 0.8), s.solid('#d9dce2', { rough: 0.8, flat: true }), { gravity: 7, drag: 0.9, bounce: 0.25 });
    yield;
    const sparks = s.sparks(260, { gravity: 1.5, drag: 2.2, streak: 0.02 });
    const dust = s.smoke(50, { dark: '#59606e', a: '#8d8576', aFrom: [0.7, 0.8, 0.3], b: '#4c5f82', bFrom: [-0.8, 0.4, -0.3], thick: 0.5 });
    const glow = s.dots('soft', [{ at: [0, 1.95, 0.25], size: 1.5, color: col('#ffb65a'), k: 0 }, { at: [0, 1.9, -0.8], size: 3.4, color: col('#ffb050'), k: 0 }]);
    yield;
    const at = new THREE.Vector3();
    const bones = ['head', 'chest', 'chest', 'hips', 'upperArm.L', 'upperArm.R', 'foreArm.L', 'foreArm.R', 'thigh.L', 'thigh.R', 'shin.L', 'shin.R'] as const;
    // First chips
    for (let i = 0; i < 9; i++)
      s.at(CRACK + 0.1 + i * 0.085, () => {
        s.bone(bones[i % bones.length], at);
        s.shaking = Math.max(s.shaking, s.calm ? 0 : 0.012 + i * 0.003);
        bits.throw({ at: [at.x, at.y, at.z + 0.15], n: 4, colors: ['#e8e9ee'], out: 0.8, dir: [0, 0.4, 0.7], size: [0.12, 0.4], life: [1.5, 2.5] });
      });
    s.at(BURST, () => {
      s.bang(0.2, 0.3, '#ffb060');
      for (const b of bones) {
        s.bone(b, at);
        const out: V3 = [at.x * 5, (at.y - 1.5) * 2.6 + 1.8, -0.4];
        bits.throw({ at: at.toArray(), n: 30, colors: ['#f0f0f2', '#d4d8e0', '#bfc6d2'], out: 3.2, dir: out, room: [0.25, 0.3, 0.3], size: [0.3, 2.3], life: [1.6, 2.8] });
      }
      sparks.throw({ at: [0, 1.7, 0], n: 170, colors: ['#ffc46a', '#ff9a3a', '#fff0c8'], out: 5, dir: [0, 0.8, 0], room: [0.6, 1.3, 0.3], size: [0.003, 0.008], life: [0.5, 1.6], k: 3.5 });
      for (let i = 0; i < 26; i++) {
        const a = s.rnd() * 6.28;
        dust.puff({ at: [Math.cos(a) * 0.5, 0.6 + s.rnd() * 1.1, -0.7 - s.rnd() * 0.5], vel: [Math.cos(a) * 3.4, s.rnd() * 0.8 - 0.4, -0.8], size: [0.2, 0.8 + s.rnd() * 0.4], life: 1.3 + s.rnd() * 0.8, k: 0.55 });
      }
    });
    return (t) => {
      s.rate = t < BURST + 0.05 ? 1 : mix(0.2, 1, smooth(1.5, 1.85, t));
      u.uGo.value = t < BURST ? mix(-0.32, 0.72, smooth(CRACK - 0.1, BURST + 0.1, t)) : 9;
      u.uHot.value.set('#ffb95a').multiplyScalar(mix(1.4, 2.5, smooth(CRACK, BURST, t)));
      const go = t < BURST;
      coat.on(go);
      const g = smooth(CRACK + 0.2, BURST, t);
      glow[0].k = go ? 0.09 * g * g : 0.8 * Math.exp(-(t - BURST) * 9);
      glow[1].k = go ? 0.2 * g : 0.75 * Math.exp(-(t - BURST) * 2) + 0.2;
      s.eyes(go ? 0 : 1 + 1.6 * Math.exp(-(t - BURST) * 4));
      s.own(go ? 0 : 0.5);
      // The light from inside stays on it for a while
      s.light.key.color.set('#bcd4ff').lerp(GOLD, go ? 0 : mix(1, 0.55, smooth(BURST, 2.2, t)));
      s.coils(go ? 0 : 1);
      s.wind.set(go ? 0 : 6, go ? 0 : 1.5, go ? 0 : -4);
      beams[0].k.value = 0.24;
    };
  },
};
const GOLD = new THREE.Color('#ffb860');
