// Tea. A small table, a clean cloth, and a war behind it that can wait until the cup is empty.
import * as THREE from 'three';
import { col, mix, smooth } from '../set';
import type { IntroDef, V3 } from '../types';

const DOWN = 1.02; // the cup is on its saucer
const Y = 0.095;
const LOW = -0.43; // how far a seat lowers the hips
// One leg over the other
const LAP = { fL: [-0.12, Y, -0.4], fR: [-0.2, 0.42, -0.56], kL: [-0.15, 0.8, -1], kR: [0.3, 1, -0.7] } as const;
const GRIP = [90, 0, 0] as const;

export const tea: IntroDef = {
  id: 'tea',
  sec: 2.6,
  name: 1.74,
  words: 'right',
  sfx: '/sounds/intro/tea.mp3',
  music: '/sounds/intro/tea-music.mp3',
  gun: false,
  body: {
    keys: [
      { t: 0, root: [0, 0, 0, -30], hips: [0, LOW, 0.04], ...LAP, hR: [0.1, 1.44, -0.32], oR: [96, 0, 0], eR: [1, -0.3, 0.1], hL: [-0.13, 1.2, -0.34], eL: [-1, -0.6, 0.2], oL: [0, 90, 90], r: { hips: [0, 0, 0], spine: [2, 0, 0], chest: [2, 0, 0], neck: [2, 0, 0], head: [4, 0, 0] } },
      { t: 0.24, hR: [0.055, 1.55, -0.265], oR: [128, 0, 0], r: { neck: [4, 0, 0], head: [12, 0, 0], chest: [5, 0, 0] } },
      { t: 0.6, hR: [0.055, 1.56, -0.26], oR: [134, 0, 0], r: { neck: [4, 0, 0], head: [14, 0, 0], chest: [6, 0, 0] }, hL: [-0.13, 1.2, -0.34] },
      // Down goes the cup, and the eyes come round to us
      { t: DOWN, e: 'inOut', hips: [0, LOW, 0.02], hR: [0.3, 1.0, -0.46], oR: GRIP, hL: [-0.02, 1.06, -0.46], r: { spine: [-6, 0, 0], chest: [-6, 0, 0], neck: [0, 8, 0], head: [-2, 24, 3] } },
      { t: DOWN + 0.14, hR: [0.3, 1.0, -0.46], hL: [-0.02, 1.06, -0.46], r: { head: [-2, 26, 3] } },
      // And up
      { t: 1.5, e: 'inOut', root: [0, 0, 0, -14], hips: [0, -0.12, -0.12], fL: [-0.2, Y, -0.3], fR: [0.2, Y, -0.08], hR: [0.34, 1.05, -0.24], oR: [60, 0, 0], eR: [1, -0.2, 0.5], hL: [-0.36, 1.04, -0.1], eL: [-1, 0, 0.6], oL: [0, 0, 0], r: { spine: [-8, 0, 0], chest: [-4, 0, 0], neck: [0, 6, 0], head: [2, 14, 0] } },
      { t: 1.8, e: 'outBack', root: [0, 0, 0, 8], hips: [0.03, -0.03, 0], fL: [-0.2, Y, -0.16], fR: [0.22, Y, 0.1], hR: [0.31, 1.0, -0.04], oR: [10, 0, 0], eR: [1, 0.1, 0.35], hL: [-0.31, 1.0, -0.04], eL: [-1, 0.1, 0.35], r: { hips: [0, -6, 3], spine: [3, 0, -2], chest: [7, 0, -2], neck: [0, 4, 0], head: [1, 10, 5] } },
      { t: 3, e: 'linear', r: { chest: [8, 0, -2], head: [2, 11, 5] } },
    ],
    osc: [{ ch: 'oR', i: 0, amp: 3, hz: 2.4, from: 0.24, to: 0.6, fade: 0.1 }],
    props: [
      { kind: 'saucer', bone: 'hand.L', from: 0, to: DOWN + 0.02, pop: [0, 0], keys: [{ t: 0, p: [0.062, -0.09, -0.01], r: [0, 0, -90] }] },
      { kind: 'teacup', bone: 'hand.R', from: 0, to: DOWN + 0.02, pop: [0, 0], keys: [{ t: 0, p: [-0.06, -0.06, 0.035], r: [-90, 0, 0] }] },
    ],
  },
  camera: [
    { t: 0, pos: [0.3, 1.0, 4.6], look: [-0.24, 0.98, 0], fov: 31 },
    { t: DOWN, e: 'linear', pos: [0.2, 0.95, 4.1], look: [-0.24, 0.98, 0], fov: 31 },
    { t: 1.76, e: 'inOut', pos: [0.05, 0.78, 3.9], look: [0.42, 1.2, 0], fov: 32 },
    { t: 3, e: 'linear', pos: [0.1, 0.78, 3.6], look: [0.42, 1.22, 0], fov: 32 },
  ],
  light: {
    sky: ['#ffd3dc', '#5fa8a0', 0.62],
    key: ['#ffe6c4', 2.0, [3.4, 3.6, 2.6]],
    rim: ['#ff7a4a', 2.6, [-2.4, 2.6, -3.4]],
    room: { power: 0.8, dark: '#4a3a50', panels: [['#fff0dc', 2.4, [3.4, 4, 2.4], 2.6], ['#ffb58a', 2.4, [-4, 2, -2.6], 3], ['#9fd6cc', 0.5, [0, 1, 6], 5]] },
    fog: ['#f6c4cc', 12, 46],
    back: '#f3b9c6',
    blur: 0.006,
    mirror: 1,
    grade: { exposure: 0.82, contrast: 1.16, sat: 1.18, shadows: '#0c0616', corners: 0.3, bloom: 0.35 },
  },
  *build(s) {
    s.sky({ top: '#1f8fb0', mid: '#f27f9c', low: '#ffb27a', bend: 0.2 });
    // A terrace with a rail, and the town under it
    s.floor({ color: '#ffffff', rough: 0.4, wet: 0.35, blur: 2, size: [10, 0, 10], map: s.paint((x, w) => {
      const n = 12;
      for (let i = 0; i < n * n; i++) {
        x.fillStyle = (i + Math.floor(i / n)) % 2 ? '#f3e2cc' : '#2b8c80';
        x.fillRect(((i % n) * w) / n, (Math.floor(i / n) * w) / n, w / n, w / n);
      }
    }, 768) });
    yield;
    const cream = s.solid('#f0dcc6', { rough: 0.6 });
    s.block([10, 0.1, 0.16], [0, 0.98, -3.2], cream);
    s.block([10, 0.12, 0.2], [0, 0, -3.2], cream);
    for (let i = 0; i < 21; i++) s.mesh(new THREE.CylinderGeometry(0.05, 0.075, 0.88, 10), cream, [-5 + i * 0.5, 0.55, -3.2]);
    const roofs = ['#d8566e', '#c4486a', '#a83e68', '#dc6e5c'];
    for (let i = 0; i < 26; i++) {
      const z = -9 - (i % 4) * 4.5;
      const h = 1 + s.rnd() * 2.6 + (i % 4) * 0.5;
      s.far([2.2 + s.rnd() * 1.6, h, 2], [-15 + i * 1.2 + s.rnd(), -1.6, z], roofs[i % 4], '#7e2f5a', '#f08a72', '#f7a488');
    }
    yield;
    // Table, cloth, pot, a stool
    const cloth = s.solid('#efe6da', { rough: 0.95 });
    cloth.side = THREE.DoubleSide;
    const g = new THREE.CylinderGeometry(0.46, 0.55, 0.5, 72, 6, true);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const low = clampLow(p.getY(i));
      const k = 1 + low * 0.09 * Math.sin(a * 11);
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    g.computeVertexNormals();
    const TABLE: V3 = [-0.86, 0, 0.22];
    const top = 0.74;
    s.mesh(g, cloth, [TABLE[0], top - 0.25, TABLE[2]]);
    s.mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.02, 72), cloth, [TABLE[0], top, TABLE[2]]);
    s.mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.7, 12), cream, [TABLE[0], 0.35, TABLE[2]]);
    s.mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.07, 32), s.solid('#e0637c', { rough: 0.8 }), [0, 0.45, -0.06]);
    s.mesh(new THREE.CylinderGeometry(0.03, 0.12, 0.44, 12), cream, [0, 0.22, -0.06]);
    yield;
    const china = s.solid('#fffaf2', { rough: 0.18 });
    const pot = new THREE.Group();
    const part = (geo: THREE.BufferGeometry, at: V3, m: THREE.Material = china, turn = 0) => {
      const o = new THREE.Mesh(s.keep(geo), m);
      o.position.set(...at);
      o.rotation.z = turn;
      o.castShadow = o.receiveShadow = true;
      pot.add(o);
    };
    const gold = s.solid('#f2b84a', { rough: 0.25, metal: 0.9 });
    part(new THREE.SphereGeometry(0.085, 32, 20).scale(1, 0.86, 1), [0, 0.075, 0]);
    part(new THREE.SphereGeometry(0.016, 16, 10), [0, 0.16, 0], gold);
    part(new THREE.TorusGeometry(0.052, 0.005, 8, 40).rotateX(Math.PI / 2), [0, 0.138, 0], gold);
    part(new THREE.CylinderGeometry(0.01, 0.02, 0.1, 12), [-0.105, 0.095, 0], china, 0.9);
    part(new THREE.TorusGeometry(0.042, 0.009, 10, 24, Math.PI), [0.082, 0.08, 0], china, -Math.PI / 2);
    pot.position.set(TABLE[0] - 0.14, top + 0.01, TABLE[2]);
    s.add(pot);
    yield;
    // The cup once it stands there
    const set = new THREE.Group();
    for (const [geo, y] of [[new THREE.CylinderGeometry(0.036, 0.024, 0.055, 28), 0.04], [new THREE.CylinderGeometry(0.066, 0.045, 0.01, 32), 0.006]] as const) {
      const o = new THREE.Mesh(s.keep(geo), china);
      o.position.y = y;
      o.castShadow = true;
      set.add(o);
    }
    set.visible = false;
    set.position.set(TABLE[0] + 0.2, top + 0.012, TABLE[2] + 0.12);
    s.add(set);
    const steam = s.smoke(16, { dark: '#ffffff', a: '#fff4ec', aFrom: [0.5, 0.8, 0.2], b: '#ffffff', bFrom: [-1, 0, 0], thick: 0.16, soft: 0.8, tones: 0, low: -9 });

    yield;
    // The war, far too close: clouds of fire over the roofs, beams from side to side
    const fire = s.smoke(90, { dark: '#7a1f48', a: '#f0a030', aFrom: [0.25, 0.6, 0.6], b: '#c23a3a', bFrom: [-0.7, -0.1, 0.4], soft: 0.12, tones: 1, low: -9 }, s.back);
    yield;
    const sparks = s.sparks(260, { gravity: 5, drag: 1.4, streak: 0.045, floor: -3 }, s.back);
    const glows = s.dots('soft', Array.from({ length: 6 }, () => ({ at: [0, 0, -9] as [number, number, number], size: 3, color: col('#ffb060'), k: 0 })), s.back);
    let g0 = 0;
    const boom = (x: number, y: number, z: number, k: number) => {
      const glow = glows[g0++ % glows.length];
      glow.at = [x, y, z + 1];
      glow.size = 3.2 * k;
      glow.k = 0.7;
      s.shaking = Math.max(s.shaking, s.calm ? 0 : 0.012 * k);
      for (let i = 0; i < 15; i++) {
        const a = s.rnd() * 6.28;
        const q = s.rnd() ** 0.5;
        fire.puff({ at: [x + Math.cos(a) * q * 0.7 * k, y + Math.sin(a) * q * 0.6 * k, z + s.rnd() * 0.8], vel: [Math.cos(a) * 1.8 * k, 0.9 * k + Math.sin(a) * 1.4 * k, 0], size: [0.35 * k, (0.75 + s.rnd() * 0.55) * k], life: 2 + s.rnd() * 1.2, k: 1 });
      }
      sparks.throw({ at: [x, y, z + 1], n: 34, colors: ['#ffe0a0', '#ff9a4a'], out: 7 * k, dir: [0, 2.4, 0], size: [0.012, 0.028], life: [0.4, 1.2], k: 2.2 });
    };
    ([[-0.35, -2.8, 1.4, -11, 1.25], [0.05, 3.4, 1.2, -13, 1.5], [0.34, -5.2, 2.2, -14, 1.3], [0.66, 2.0, 2.6, -15, 1.5], [0.95, 5.6, 1.4, -12, 1.2], [1.3, -3.6, 2.4, -13, 1.6], [1.7, 1.4, 1.6, -12, 1.5], [2.1, -6, 1.6, -12, 1.4]] as const).forEach(([t, x, y, z, k]) => s.at(t, () => boom(x, y, z, k)));
    const beams = [['#4fe0ff', 0.1, 1.9, 1.2], ['#ff4fa0', 0.42, 1.3, 2.5], ['#ffd23c', 0.74, 2.6, 1.7], ['#7dff6a', 1.22, 1.6, 2.4], ['#4fe0ff', 1.55, 2.2, 1.4]].map(([c, t, a, b], i) => {
      const m = s.mesh(new THREE.CylinderGeometry(0.1, 0.1, 40, 8).rotateZ(Math.PI / 2), s.flat(c as string, 1.8, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), [0, ((a as number) + (b as number)) / 2, -7 - i], s.back);
      m.rotation.z = Math.atan2((b as number) - (a as number), 12);
      m.visible = false;
      return { m, t: t as number };
    });
    s.at(DOWN + 0.02, () => (set.visible = true));
    yield;
    // Its gun leans on the table meanwhile
    const { gun } = s.actor;
    if (gun) {
      const hand = { parent: gun.parent, p: gun.position.clone(), q: gun.quaternion.clone() };
      s.keep({
        dispose: () => {
          hand.parent?.add(gun);
          gun.position.copy(hand.p);
          gun.quaternion.copy(hand.q);
        },
      });
      s.add(gun);
      gun.visible = true;
      gun.position.set(TABLE[0] - 0.62, 0.36, TABLE[2] + 0.12);
      gun.rotation.set(1.25, 0, -0.28, 'ZYX');
    }
    const cup = new THREE.Vector3();
    let wait = 0;
    return (t, dt) => {
      s.rate = 0.62;
      for (const b of beams) {
        const u = t - b.t;
        b.m.visible = u > 0 && u < 0.3;
        b.m.scale.y = b.m.scale.z = Math.max(0.01, 1 - u / 0.3);
      }
      for (const x of glows) x.k *= Math.exp(-3.4 * dt);
      wait -= dt;
      if (wait <= 0) {
        wait = 0.09;
        s.bone('hand.R', cup);
        if (t < DOWN) steam.puff({ at: [cup.x - 0.03, cup.y + 0.12, cup.z + 0.06], vel: [0.03, 0.34, 0], size: [0.03, 0.12], life: 0.8 });
        else steam.puff({ at: [set.position.x, top + 0.1, TABLE[2]], vel: [0.02, 0.3, 0], size: [0.03, 0.12], life: 0.8 });
      }
      s.own(0.6);
      s.eyes(mix(0.7, 0.95, smooth(DOWN - 0.2, DOWN + 0.1, t)));
      s.wind.set(1.5, 0.2, -1);
    };
  },
};
const clampLow = (y: number): number => Math.min(1, Math.max(0, (0.2 - y) / 0.45));
