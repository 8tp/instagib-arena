// The comic. Two panels come down on the page: its eyes, its gun. The third is too small for it.
import * as THREE from 'three';
import { clamp01, mix, smooth } from '../set';
import type { IntroDef } from '../types';

const ONE = 0.06;
const TWO = 0.42;
const OUT = 0.86; // the third panel is there, and it comes out of it
const LAND = 1.14;
const Y = 0.095;
const PAGE = -0.62; // m behind it

export const comic: IntroDef = {
  id: 'comic',
  sec: 2.6,
  name: 1.68,
  words: 'left',
  sfx: '/sounds/intro/comic.mp3',
  music: '/sounds/intro/comic-music.mp3',
  body: {
    keys: [
      // For the photos: a look from below, then the gun
      { t: 0, hips: [0, -0.03, 0], fL: [-0.2, Y, -0.1], fR: [0.22, Y, 0.14], hR: [0.3, 1.02, -0.24], oR: [-20, 20, 0], hL: [-0.32, 0.96, 0.02], eL: [-1, 0, 0.7], r: { chest: [-6, 0, 0], neck: [-6, 0, 0], head: [-14, 0, 0] } },
      { t: TWO - 0.05, e: 'hold', hR: [0.12, 1.3, -0.34], oR: [0, 0, 0], eR: [1, -0.8, 0.2], hL: [-0.02, 1.24, -0.62], eL: [-0.8, -1, 0.1], r: { chest: [-4, 0, 0], neck: [0, 0, 0], head: [-3, 0, 0] } },
      // Out of the page, feet first
      { t: OUT, e: 'hold', hips: [0, -0.1, 0.02], fL: [-0.26, 0.42, -0.5], fR: [0.24, 0.3, 0.1], kL: [-0.5, 0.6, -1], kR: [0.6, 0.2, -1], hR: [0.62, 1.62, 0.06], oR: [50, -50, 0], eR: [1, 0, 0.5], hL: [-0.72, 1.44, -0.16], eL: [-1, -0.4, 0.4], oL: [0, 0, 0], r: { hips: [4, 0, 0], spine: [-6, 0, 0], chest: [-6, 0, 0], neck: [0, 0, 0], head: [-4, 0, 0] } },
      { t: LAND - 0.06, e: 'linear', fL: [-0.28, 0.12, -0.34], fR: [0.26, 0.14, 0.16] },
      { t: LAND, e: 'linear', fL: [-0.28, Y, -0.3], fR: [0.28, Y, 0.16] },
      { t: LAND + 0.09, e: 'out', hips: [0, -0.3, 0.03], hR: [0.66, 1.4, 0.04], oR: [16, -60, 0], hL: [-0.6, 1.24, -0.2], r: { hips: [-10, 0, 0], spine: [-10, 0, 0], chest: [-8, 0, 0], head: [2, 0, 0] } },
      { t: 1.44, e: 'inOut', hips: [0.02, -0.06, 0.01], hR: [0.56, 1.2, -0.14], oR: [20, -78, 0], hL: [-0.4, 1.0, 0] },
      // One hand on the hip, the gun up
      { t: 1.7, e: 'outBack', hips: [0.04, -0.05, 0.03], fL: [-0.27, Y, -0.24], fR: [0.27, Y, 0.18], hR: [0.46, 1.3, -0.18], oR: [64, -90, 0], eR: [1, -1, 0], hL: [-0.31, 1.0, -0.04], eL: [-1, 0.1, 0.35], r: { hips: [0, -16, 4], spine: [3, 2, -3], chest: [8, 4, -3], neck: [0, 6, 0], head: [-2, 13, 5] } },
      { t: 3, e: 'linear', hR: [0.46, 1.31, -0.18], r: { chest: [9, 3, -3], head: [-1, 14, 5] } },
    ],
  },
  camera: [
    { t: 0, pos: [-1.15, 1.7, 3.6], look: [-1.0, 1.55, 0], fov: 30, roll: -3 },
    { t: TWO - 0.06, e: 'linear', pos: [-1.15, 1.68, 3.45], look: [-1.02, 1.54, 0], fov: 30, roll: -2.4 },
    { t: TWO + 0.08, e: 'out', pos: [-1.1, 1.2, 3.6], look: [-1.0, 1.02, 0], fov: 30, roll: 2.4 },
    { t: OUT - 0.08, e: 'linear', pos: [-1.05, 1.18, 3.5], look: [-0.98, 1.02, 0], fov: 30, roll: 2 },
    { t: OUT + 0.12, e: 'out', pos: [-0.55, 0.95, 4.5], look: [-0.55, 1.08, 0], fov: 30, roll: 0 },
    { t: 3, e: 'linear', pos: [-0.75, 0.85, 3.95], look: [-0.66, 1.16, 0], fov: 30, roll: -0.8 },
  ],
  light: {
    sky: ['#ffffff', '#8a7aa8', 1.1],
    key: ['#fff6e6', 3.4, [-2.2, 3.2, 4.2]],
    rim: ['#ffffff', 1.6, [3, 2, -2]],
    room: { dark: '#6a6478', panels: [['#ffffff', 2.4, [-3, 4, 3], 3], ['#ffffff', 1.4, [4, 2, -1], 3]] },
    back: '#f4e6c8',
    blur: 0,
    ink: true,
    grade: { exposure: 1.0, contrast: 1, sat: 1.16, shadows: '#1a0e22', corners: 0.16, bloom: 0 },
  },
  *build(s) {
    const paper = '#f3e4c4';
    const ink = s.flat('#0d0712');
    const all = s.add(new THREE.Group());
    const sheet = new THREE.Mesh(s.keep(new THREE.PlaneGeometry(14, 9)), s.solid(paper, { rough: 1 }));
    sheet.position.set(-0.8, 1.2, PAGE - 0.05);
    sheet.receiveShadow = true;
    all.add(sheet);

    // A panel: its corners, what is on its ground, and a photo in front of that
    const panel = (corners: readonly (readonly [number, number])[], ground: THREE.Texture, photo?: THREE.Texture) => {
      const g = new THREE.Group();
      const xs = corners.map((c) => c[0]);
      const ys = corners.map((c) => c[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
      const shape = (grow: number) => {
        const p = corners.map(([x, y]) => new THREE.Vector2(x - cx + Math.sign(x - cx) * grow, y - cy + Math.sign(y - cy) * grow));
        const geo = s.keep(new THREE.ShapeGeometry(new THREE.Shape(p)));
        const at = geo.getAttribute('position');
        const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
        for (let i = 0; i < at.count; i++) uv.setXY(i, (at.getX(i) + cx - x0) / (x1 - x0), (at.getY(i) + cy - y0) / (y1 - y0));
        return geo;
      };
      const frame = new THREE.Mesh(shape(0.022), ink);
      const back = new THREE.Mesh(shape(0), s.keep(new THREE.MeshStandardMaterial({ map: ground, roughness: 1 })));
      back.position.z = 0.004;
      back.receiveShadow = true;
      g.add(frame, back);
      if (photo) {
        const front = new THREE.Mesh(back.geometry, s.keep(new THREE.MeshBasicMaterial({ map: photo, transparent: true, toneMapped: false })));
        front.position.z = 0.008;
        g.add(front);
      }
      g.position.set(cx, cy, PAGE);
      g.visible = false;
      all.add(g);
      return g;
    };
    // Lines that all run to one point, on a flat color
    const rays = (c: string, line: string, at: readonly [number, number], n: number, hole: number, w = 1024, h = 512) =>
      s.paint((x) => {
        x.fillStyle = c;
        x.fillRect(0, 0, w, h);
        x.fillStyle = line;
        for (let i = 0; i < n; i++) {
          const a = ((i + s.rnd() * 0.7) / n) * 6.283;
          const wide = 0.006 + s.rnd() * 0.02;
          const r = hole * (0.8 + s.rnd() * 0.7);
          x.beginPath();
          x.moveTo(at[0] * w + Math.cos(a) * r * h, at[1] * h + Math.sin(a) * r * h);
          x.lineTo(at[0] * w + Math.cos(a - wide) * 2 * w, at[1] * h + Math.sin(a - wide) * 2 * w);
          x.lineTo(at[0] * w + Math.cos(a + wide) * 2 * w, at[1] * h + Math.sin(a + wide) * 2 * w);
          x.fill();
        }
      }, w, h);
    yield;
    const eyes = s.photo(1024, 420, all);
    const arm = s.photo(1024, 420, all);
    const L = -2.36;
    const a = panel([[L, 1.36], [-0.64, 1.28], [-0.5, 2.08], [L, 2.08]], rays('#ffc828', '#f29a12', [0.5, 0.55], 46, 0.5), eyes.map);
    yield;
    const b = panel([[L, 0.62], [-0.78, 0.54], [-0.652, 1.215], [L, 1.295]], rays('#3cc7e6', '#1f97c8', [0.1, 0.6], 40, 0.2), arm.map);
    yield;
    // Its own color on the ground would hide it: the one across the wheel
    const hue = { h: 0, s: 0, l: 0 };
    s.color.getHSL(hue);
    const across = (l: number) => `#${new THREE.Color().setHSL(hue.s < 0.25 ? 0.97 : (hue.h + 0.5) % 1, 0.88, l).getHexString()}`;
    const c = panel([[-0.7, 0.04], [0.98, 0.04], [0.98, 2.08], [-0.42, 2.08]], rays(across(0.6), across(0.46), [0.5, 0.55], 54, 0.36, 768, 900));
    // The rest of the page, cut off by the picture
    for (const [i, p] of ([[[L, -0.9], [-1.0, -0.98], [-0.88, 0.47], [L, 0.55]], [[-0.98, -2.2], [0.98, -2.2], [0.98, -0.06], [-0.71, -0.06]], [[L, 2.18], [0.98, 2.18], [0.98, 3.4], [L, 3.4]], [[1.08, 0.7], [3.6, 0.9], [3.6, 3.4], [1.08, 3.4]], [[1.08, -2.2], [3.6, -2.2], [3.6, 0.8], [1.08, 0.6]], [[-4.6, -2.2], [-2.46, -2.2], [-2.46, 3.4], [-4.6, 3.4]]] as const).entries()) {
      const [c0, c1] = ([['#3b2a5e', '#2a1c48'], ['#ffe08a', '#f6c04a'], ['#5a3f86', '#432c6a'], ['#8fe0c8', '#5cc4aa'], ['#ff9a5c', '#f07a3c'], ['#ffc4d0', '#f59ab0']] as const)[i];
      const more = panel(p, rays(c0, c1, [0.5, 0.5], 30, 0.45, 512, 384));
      more.visible = true;
      yield;
    }

    yield;
    // Ink dust and torn paper when it steps out
    const bits = s.bits(130, new THREE.PlaneGeometry(0.07, 0.05), Object.assign(s.solid('#ffffff', { rough: 1 }), { side: THREE.DoubleSide }), { gravity: 4.5, drag: 1.8, flutter: 2.4, floor: -3 });
    const shot = (g: THREE.Group, t: number, at: number, turn: number) => {
      const u = clamp01((t - at) / 0.13);
      g.visible = t >= at;
      const k = 1 - (1 - u) ** 3;
      g.scale.setScalar(mix(1.7, 1, k) + 0.03 * Math.sin(u * Math.PI));
      g.rotation.z = mix(turn, 0, k);
      g.position.z = PAGE + mix(0.7, 0, k);
    };
    s.at(ONE, () => eyes.take([0.1, 1.5, 1.25], [0, 1.66, 0], 23, -4));
    s.at(ONE + 0.12, () => s.bang(0.03));
    s.at(TWO, () => arm.take([-1.35, 1.34, 1.35], [-0.12, 1.34, 0.42], 27, 5));
    s.at(TWO + 0.12, () => s.bang(0.03));
    s.at(OUT, () => bits.throw({ at: [0.1, 1.1, PAGE + 0.1], n: 90, colors: ['#ffffff', '#f2415c', '#f3e4c4', '#ffc828'], out: 2.4, dir: [0, 1.4, 1.9], room: [1.3, 1.8, 0], size: [0.6, 1.7], life: [1.2, 2.6] }));
    s.at(LAND, () => s.bang(0.09));
    const root = s.actor.root;
    s.front.fog = null;
    s.own(1.2);
    s.eyes(1.2);
    s.coils(1);
    s.wind.set(5, 0.6, -3);
    return (t) => {
      shot(a, t, ONE, -0.12);
      shot(b, t, TWO, 0.12);
      shot(c, t, OUT - 0.05, -0.08);
      // They give way when it lands
      const push = smooth(LAND, LAND + 0.12, t);
      a.rotation.z += 0.035 * push;
      b.rotation.z -= 0.03 * push;
      root.visible = t >= OUT;
      if (t < OUT) return;
      // Small in its panel, then as large as life
      const u = clamp01((t - OUT) / (LAND - OUT));
      root.scale.setScalar(mix(0.3, 1.12, u ** 1.4));
      root.position.set(0.12 * (1 - u), mix(0.75, 0.0, u) + 0.5 * Math.sin(u * Math.PI) * 0.6, mix(PAGE + 0.35, 0, u));
    };
  },
};
