import * as THREE from 'three';
import { GOLD_DARK, HELM_Z0, STEEL, WHITE, accent, ball, plate, shell, surf, sweep, type Kit, type Surf, type V3 } from './kit';
import { Wall, arch, roll, spot as dot } from './hatkit';
import type { WearSpec } from './spec';

// The Top Shelf's hats for the first week (src/game/top-shelf.ts), merged into SHELF_HATS.

const PI = Math.PI;
const TAU = PI * 2;

// ── Colander ─────────────────────────────────────────────────────────────────
// A row of sheet metal with `n` real holes in it, `r` of the cell wide.
function pierced(w: Wall, v0: number, v1: number, n: number, turn: number, sides: 4 | 8, r = 0.33): THREE.BufferGeometry {
  const pos: number[] = [];
  const [vm, hv, hp] = [(v0 + v1) / 2, (v1 - v0) / 2, PI / n];
  for (let i = 0; i < n; i++) {
    const pc = turn + (2 * i + 1) * hp;
    const p = w.at(pc, vm);
    const round = Math.hypot(p[0], p[2] - HELM_Z0);
    const hole = 2 * r * Math.min(hv, hp * round);
    const ring = Array.from({ length: sides }, (_, j) => {
      const a = ((j + 0.5 * (sides === 4 ? 1 : 0)) / sides) * TAU;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const q = 1 / Math.max(Math.abs(c), Math.abs(s));
      return [w.at(pc + hp * c * q, vm + hv * s * q), w.at(pc + (hole * c) / round, vm + hole * s)] as const;
    });
    for (let j = 0; j < sides; j++) {
      const [[a, b], [d, c]] = [ring[j], ring[(j + 1) % sides]];
      pos.push(...a, ...d, ...c, ...a, ...c, ...b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

// ── Nightcap ─────────────────────────────────────────────────────────────────
// The cap folds over the left ear, away from the gun; from there on it swings.
const FOLD: V3 = [-0.206, 1.782, HELM_Z0 + 0.062];
const ROOT: V3 = [0, 1.77, HELM_Z0];
// A soft tube in rings of two colors.
function rings(k: Kit, pts: V3[], rad: (t: number) => number, bands: number, cols: readonly [Surf, Surf], first: number): void {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const side = new THREE.Vector3(FOLD[2] - HELM_Z0, 0, -FOLD[0]).normalize(); // it bends in one plane
  const T = new THREE.Vector3(), B = new THREE.Vector3(), P = new THREE.Vector3();
  const seg = k.seg(26, 8);
  for (let b = 0; b < bands; b++) {
    k.add(plate((u, v) => {
      const t = (b + v) / bands;
      curve.getPointAt(Math.min(1, t), P);
      curve.getTangentAt(Math.min(1, t), T);
      B.crossVectors(T, side).normalize();
      const a = u * TAU;
      const r = rad(t) * (k.fine ? 1 + 0.028 * Math.sin(a * 3 + t * 9) * Math.sin(PI * t) : 1);
      return [P.x + r * (Math.cos(a) * side.x + Math.sin(a) * B.x), P.y + r * (Math.cos(a) * side.y + Math.sin(a) * B.y), P.z + r * (Math.cos(a) * side.z + Math.sin(a) * B.z)];
    }, seg, k.fine ? 3 : 1).top, cols[(b + first) % 2]);
  }
}
const CLOTH = [accent(0xffffff, 0.85, 0), surf(0xf4eee0, 0.88, 0)] as const;

export const WEEK_HATS: Record<string, WearSpec> = {
  // Colander: pressed aluminum with real holes, two enameled handles, and what was in it.
  'hat.colander': {
    build(k) {
      const metal = surf(0xd3d8dd, 0.36, 0.5, { e: 0.05 });
      const rows = k.fine ? 4 : k.low ? 2 : 3;
      const n = k.fine ? 32 : k.low ? 10 : 14;
      const sides = k.fine ? 8 : 4;
      const seg = n * (k.fine ? 2 : 1);
      const w = new Wall([[0.151, 1.694], ...arch(0.1505, 1.703, 0.145, k.fine ? 14 : 7, 0.6, 1.02)]);
      const [v0, v1] = [w.v(1.7125), w.v(1.7125) + (k.fine ? 0.116 : 0.112)];
      const band = (a: number, b: number, m: number) => k.add(plate((u, v) => w.at(u * TAU, a + (b - a) * v), seg, m).top, metal);
      band(0, v0, 1);
      for (let i = 0; i < rows; i++) k.add(pierced(w, v0 + ((v1 - v0) * i) / rows, v0 + ((v1 - v0) * (i + 1)) / rows, n, k.fine ? (i % 2) * (PI / n) : 0, sides, k.fine ? 0.34 : 0.4), metal);
      const foot = w.len - 0.058;
      band(v1, foot, k.fine ? 3 : 1);
      // The foot it stands on in the kitchen, and a flower of holes inside it.
      const p = w.at(0, foot);
      const [fr, fy] = [Math.hypot(p[0], (p[2] - HELM_Z0) / 1.13), p[1]];
      k.add(shell(k.fine ? [[fr, fy - 0.001], [fr + 0.003, fy + 0.011], [fr + 0.0015, fy + 0.0135], [fr - 0.0015, fy + 0.0135], [fr - 0.003, fy + 0.011], [fr - 0.004, fy]] : [[fr, fy - 0.001], [fr + 0.002, fy + 0.0135], [fr - 0.004, fy + 0.001]], seg), metal);
      const m = k.fine ? 14 : 7;
      const inner = foot + 0.028;
      if (k.low) band(foot, w.len - 0.0005, 1);
      else {
        k.add(pierced(w, foot, inner, m, 0, sides, 0.36), metal);
        k.add(plate((u, v) => w.at(u * TAU, inner + (w.len - 0.0005 - inner) * v), m * (k.fine ? 2 : 1), k.fine ? 2 : 1).top, metal);
      }
      // Rolled rim.
      k.add(shell(roll(0.1495, 1.6945, 0.0062, k.fine), k.fine ? 64 : seg * 2), metal);
      // Handles over the ears, riveted on.
      const red = accent(0xffffff, 0.3, 0.05, { e: 0.08 });
      for (const s of [1, -1]) {
        const steps = k.fine ? 14 : k.low ? 4 : 6;
        const h = (t: number): V3 => w.at(s * (PI / 2) + 0.235 * Math.cos(PI * t), 0.017 + 0.005 * Math.sin(PI * t), 0.004 + 0.036 * Math.sin(PI * t) ** 0.6);
        k.add(sweep(Array.from({ length: steps + 1 }, (_, i) => h(i / steps)), 0.0062, k.fine ? 9 : 4, { up: [0, 1, 0] }), red);
        if (!k.low) for (const e of [1, -1]) {
          const a = s * (PI / 2) + e * 0.262;
          k.add(w.lay(dot(0.0125, k.fine ? 16 : 6), a, 0.018, 0.0016), metal);
          if (k.fine) k.add(w.stud(a, 0.018, 0.0046, true, 0.0018), STEEL);
        }
      }
      // Two that got away.
      const pasta = surf(0xf6dd9a, 0.42, 0, { e: 0.1 });
      for (const [a, down, bend] of k.low ? [[0.95, 0.075, 1]] : [[0.95, 0.075, 1], [1.12, 0.05, -1]]) {
        const steps = k.fine ? 16 : 5;
        const from = v0 + ((v1 - v0) * 0.5) / rows;
        const pts = Array.from({ length: steps + 1 }, (_, i): V3 => {
          const t = i / steps;
          const v = from + 0.006 - (from + 0.012) * Math.min(1, t * 1.9);
          const q = w.at(a + bend * 0.05 * Math.sin(t * 7), Math.max(0, v), 0.0045 + 0.007 * Math.min(1, t * 4) * (t < 0.55 ? 1 : 0.8));
          return [q[0], q[1] - down * Math.max(0, t - 0.5) * 2, q[2]];
        });
        pts.unshift(w.at(a, from + 0.004, -0.006));
        k.add(sweep(pts, 0.0034, k.fine ? 7 : 3), pasta);
      }
    },
  },

  // Nightcap: striped cotton with a wool cuff, folded over, and a pompom that swings.
  'hat.nightcap': {
    seat: 'over',
    build(k) {
      const seg = k.seg(44, 16);
      const wool = surf(0xf6f1e6, 0.95, 0);
      const cuff: [number, number][] = k.fine
        ? [[0.1455, 1.689], [0.151, 1.6815], [0.1635, 1.6815], [0.1705, 1.689], [0.1725, 1.7], [0.1695, 1.712], [0.1625, 1.7185], [0.154, 1.7175]]
        : [[0.1455, 1.689], [0.152, 1.6815], [0.168, 1.685], [0.172, 1.701], [0.164, 1.718], [0.154, 1.7175]];
      k.add(shell(cuff, seg, { rmul: (phi) => (k.fine ? 1 + 0.007 * Math.sin(phi * 31) + 0.005 * Math.sin(phi * 17 + 1) : 1) }), wool);
      // The part on the head: three stripes up to where it folds.
      const n = k.fine ? 9 : 4;
      const top = arch(0.1585, 1.709, 0.108, n, 0.62, 0.95);
      const w = new Wall(top, { rmul: (phi) => (k.fine ? 1 + 0.01 * Math.sin(phi * 9) : 1) });
      const bands = 4;
      for (let b = 0; b < bands; b++) {
        const [a, z] = [(w.len * b) / bands, (w.len * (b + 1)) / bands];
        k.add(plate((u, v) => w.at(u * TAU, a + (z - a) * v - (b === bands - 1 && v === 1 ? 0.0004 : 0)), seg, k.fine ? 3 : 1).top, CLOTH[b % 2]);
      }
      const m0 = k.mark();
      rings(k, [[0, 1.752, HELM_Z0 - 0.012], [-0.014, 1.808, HELM_Z0 + 0.002], [-0.07, 1.85, HELM_Z0 + 0.02], [-0.146, 1.838, HELM_Z0 + 0.044], FOLD], (t) => 0.104 * (1 - t) ** 0.85 + 0.0345 * t ** 0.4, k.fine ? 7 : 5, CLOTH, 1);
      k.pin(m0, ROOT);
    },
    subs: [
      {
        pivot: FOLD,
        with: ROOT,
        anim: { kind: 'swing', dir: [0, -1, 0], len: 0.15, stiff: 5, damp: 1.5, grav: 1 },
        build(k) {
          const [x, y, z] = FOLD;
          rings(k, [[x + 0.02, y + 0.018, z - 0.004], [x - 0.004, y - 0.02, z], [x - 0.007, y - 0.07, z], [x - 0.005, y - 0.128, z]], (t) => 0.0375 - 0.0235 * t, k.fine ? 5 : 3, CLOTH, 0);
          const at: V3 = [x - 0.005, y - 0.152, z];
          const R = 0.036;
          k.add(ball(at[0], at[1], at[2], R * (k.fine ? 0.88 : 1), k.fine ? 2 : k.low ? 0 : 1), WHITE);
          if (!k.fine) return;
          for (let i = 0; i < 64; i++) {
            const h = 1 - (2 * (i + 0.5)) / 64;
            const a = i * 2.39996;
            const r = Math.sqrt(1 - h * h);
            k.add(new THREE.TetrahedronGeometry(0.0095 + 0.0025 * Math.sin(i * 7.3), 0).rotateX(i).rotateY(i * 1.7).translate(at[0] + r * Math.cos(a) * R * 0.88, at[1] + h * R * 0.88, at[2] + r * Math.sin(a) * R * 0.88), surf(0xfdfaf3, 0.95, 0));
          }
          k.add(new THREE.TorusGeometry(0.0135, 0.0028, 6, 18).rotateX(PI / 2).translate(x - 0.005, y - 0.124, z), GOLD_DARK);
        },
      },
    ],
  },
};
