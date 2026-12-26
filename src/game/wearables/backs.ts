import * as THREE from 'three';
import { EARNED_BACKS } from './earned';
import { SHELF_BACKS } from './shelf';
import {
  GOLD,
  GOLD_DARK,
  GUNMETAL,
  Kit,
  LEATHER,
  STEEL,
  CHROME,
  accent,
  ball,
  cbox,
  cyl,
  extrude,
  glow,
  hardLight,
  hull,
  octa,
  paint,
  plate,
  revolve,
  starShape,
  surf,
  sweep,
  type Surf,
  type V3,
} from './kit';
import { CAPE_TOP } from './cape';
import type { CapeSpec, WearSpec } from './spec';
import type { Form } from './form';
import { backPlate, behind, harness, lean, ribbon, sling } from './straps';

// ── Back items ───────────────────────────────────────────────────────────────
// Worn on the `back` socket (chest bone, behind the built-in power pack). The
// cuirass's back is at z ≈ +0.124 (y 1.2–1.47); the power pack bulges to
// z 0.193 (x ±0.08, y 1.23–1.455) with two light slits; pauldrons ride the
// clavicles at x 0.12–0.36, y 1.39–1.54, z ±0.092. Back items mount over the
// pack (their front at z ≥ 0.196) and stay behind the pauldrons.

const PI = Math.PI;

// Silhouette cap (fairness): wings are authored spread, then scaled in toward
// the spine and swept back so every back item stays within ~0.35 m past the
// shoulder line and ~0.25 m behind the back, below the helmet crown.
// Scales the parts added since `from` about `pivot` (lateral sx, vertical sy)
// and folds them back by `fold` rad (right side; mirrored after).
function foldWing(k: Kit, from: number, pivot: V3, sx: number, sy: number, fold: number, sz = 1) {
  const m = new THREE.Matrix4()
    .makeTranslation(pivot[0], pivot[1], pivot[2])
    .multiply(new THREE.Matrix4().makeRotationY(-fold))
    .multiply(new THREE.Matrix4().makeScale(sx, sy, sz))
    .multiply(new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]));
  k.xf(from, m);
}

// The sovereign's ring hovers clear of the head, however far up that looks.
const ringAt = (f: Form): V3 => [0, 1.6, f.face.tilt + 0.03];

// A point on something laid on the back (lean): `y` along it, `z` out, `x` across.
const at = (m: THREE.Matrix4, y: number, z: number, x = 0) => new THREE.Vector3(x, y, z).applyMatrix4(m);

// A stuffed shape: rounded boxes [height, half width, half depth, centre z], one
// above the other, closed at both ends.
function bag(k: Kit, rows: readonly (readonly [number, number, number, number])[], o: { x?: number; n?: number } = {}): THREE.BufferGeometry {
  const n = o.n ?? k.seg(28, 12);
  const pow = (v: number) => Math.sign(v) * Math.abs(v) ** 0.5;
  const at = (j: number, i: number): V3 => {
    const [y, hx, hz, cz] = rows[j];
    const a = ((i + 0.5) / n) * PI * 2;
    return [(o.x ?? 0) + pow(Math.sin(a)) * hx, y, cz + pow(Math.cos(a)) * hz];
  };
  const pos: number[] = [];
  const last = rows.length - 1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < last; j++) pos.push(...at(j, i), ...at(j, i + 1), ...at(j + 1, i + 1), ...at(j, i), ...at(j + 1, i + 1), ...at(j + 1, i));
    const x = o.x ?? 0;
    pos.push(x, rows[0][0], rows[0][3], ...at(0, i + 1), ...at(0, i));
    pos.push(x, rows[last][0], rows[last][3], ...at(last, i), ...at(last, i + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

// What a cape hangs from: a mantle over the shoulders with a standing collar,
// closed at the throat with two clasps and a chain. The cloth is pinned under its
// back edge (cape.ts).
function mantle(k: Kit, o: { cloth: Surf; lining: Surf; trim: Surf; clasp: Surf; spots?: Surf }): void {
  const f = k.form;
  const open = 2.55; // it ends here, either side of the throat
  const n = k.seg(26, 16);
  const rows = k.low ? 4 : 6;
  const R0 = 0.083;
  const V = new THREE.Vector3();
  const on = (a: number, r: number, lift: number): V3 => {
    const x = r * Math.sin(a);
    const z = r * Math.cos(a);
    return [x, f.shoulder(x, z) + lift, z];
  };
  // From the neck out over the shoulders: down over the edge of the back behind,
  // stopping short of the shoulder plates at the sides and at the throat in front.
  const line = (a: number): [number, number][] => {
    const c = Math.abs(a);
    const side = c < 0.75 ? 1 : c < 1.3 ? 0.11 + 0.11 * (1 - (c - 0.75) / 0.55) : 0.11;
    const y0 = f.shoulder(R0 * Math.sin(a), R0 * Math.cos(a));
    const p: [number, number][] = [[R0, y0]];
    for (let y = y0 - 0.004; y > CAPE_TOP - 0.001; y -= 0.004) {
      const r = f.girth(a, y - 0.008);
      const last = p[p.length - 1];
      if (r <= last[0]) continue;
      if (r > side) {
        p.push([side, last[1] + ((y - last[1]) * (side - last[0])) / (r - last[0])]);
        break;
      }
      p.push([r, y]);
    }
    // The hem hangs level, over the top of the cloth.
    const end = p[p.length - 1];
    if (end[0] < side && c < 1.3) p.push([end[0], CAPE_TOP - 0.005]);
    // Even steps along it.
    const len = [0];
    for (let i = 1; i < p.length; i++) len.push(len[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    return Array.from({ length: rows + 1 }, (_, j) => {
      const want = (len[len.length - 1] * j) / rows;
      let i = 1;
      while (i < len.length - 1 && len[i] < want) i++;
      const t = Math.min(1, (want - len[i - 1]) / (len[i] - len[i - 1] || 1));
      return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t];
    });
  };
  const angles = Array.from({ length: n + 1 }, (_, i) => -open + (2 * open * i) / n);
  const lines = angles.map(line);
  const at = (i: number, j: number, lift: number): V3 => {
    const [r, y] = lines[i][j];
    const [r1, y1] = lines[i][Math.min(rows, j + 1)];
    const [r0, y0] = lines[i][Math.max(0, j - 1)];
    const l = Math.hypot(r1 - r0, y1 - y0) || 1;
    const out = r + ((y0 - y1) / l) * lift;
    return [out * Math.sin(angles[i]), y + ((r1 - r0) / l) * lift, out * Math.cos(angles[i])];
  };
  const sheet = (fn: (i: number, j: number) => V3, m: number) => {
    const pos: number[] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) pos.push(...fn(i, j), ...fn(i + 1, j), ...fn(i + 1, j + 1), ...fn(i, j), ...fn(i + 1, j + 1), ...fn(i, j + 1));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return g;
  };
  const lift = (j: number) => 0.0075 + 0.006 * (j / rows) ** 2;
  k.add(sheet((i, j) => at(i, j, lift(j)), rows), o.cloth);
  if (o.spots) {
    // Ermine tails, sewn on in staggered rows: a drop with a split end.
    const lay = (a: number, v: number, up: number): V3 => {
      const i = Math.min(n - 1, Math.max(0, Math.floor(((a + open) / (2 * open)) * n)));
      const j = Math.min(rows - 1, Math.floor(v * rows));
      const [u, w] = [((a + open) / (2 * open)) * n - i, v * rows - j];
      const q = [at(i, j, lift(j) + up), at(i + 1, j, lift(j) + up), at(i, j + 1, lift(j + 1) + up), at(i + 1, j + 1, lift(j + 1) + up)];
      return [0, 1, 2].map((c) => (q[0][c] * (1 - u) + q[1][c] * u) * (1 - w) + (q[2][c] * (1 - u) + q[3][c] * u) * w) as unknown as V3;
    };
    const drop: [number, number][] = [[0, -1], [0.34, -0.1], [0.62, 0.95], [0.18, 0.62], [0, 1.05], [-0.18, 0.62], [-0.62, 0.95], [-0.34, -0.1]];
    const pos: number[] = [];
    for (const [v, count, off] of [[0.3, 7, 0], [0.56, 8, 0.5], [0.8, 9, 0]] as const) {
      for (let i = 0; i < count; i++) {
        const a = -1.02 + (2.04 * (i + off)) / (count - 1 + off * 2);
        const spot = (q: number) => {
          const [x, y] = drop[q % drop.length];
          return lay(a - (x * 0.0085) / 0.15, v + (y * 0.011) / 0.12, 0.0012);
        };
        for (let q = 0; q < drop.length; q++) pos.push(...lay(a, v, 0.0022), ...spot(q + 1), ...spot(q));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    k.add(g, o.spots);
  }
  // The rolled edge, all the way round.
  const edge = angles.map((_, i) => at(i, rows, 0.0125));
  k.add(sweep(edge, 0.0055, k.fine ? 6 : 4), o.trim);
  // Collar: stands up behind the neck and folds open at the front.
  const collar = angles.slice(1, -1);
  const up = (a: number) => 0.036 * Math.cos((a / open) * 1.15) + 0.004;
  const c = (a: number, v: number, off: number): V3 => {
    const b = on(a, R0 - 0.003, 0.002);
    const r = R0 - 0.003 + 0.017 * v ** 1.6 + off;
    return [r * Math.sin(a), b[1] + up(a) * v, r * Math.cos(a)];
  };
  const band = (fn: (a: number, j: number) => V3, m: number) => {
    const pos: number[] = [];
    for (let i = 0; i + 1 < collar.length; i++) {
      const [a, b] = [collar[i], collar[i + 1]];
      for (let j = 0; j < m; j++) pos.push(...fn(a, j), ...fn(b, j), ...fn(b, j + 1), ...fn(a, j), ...fn(b, j + 1), ...fn(a, j + 1));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return g;
  };
  k.add(band((a, j) => c(a, j / 2, 0.0035), 2), o.cloth);
  k.add(band((a, j) => c(a, j / 2, 0), 2), o.lining);
  k.add(sweep(collar.map((a) => c(a, 1, 0.0018)), 0.0032, k.fine ? 4 : 3), o.trim);
  // Clasps and chain.
  const throat = open - 0.12;
  for (const s of [1, -1]) {
    const p = on(s * throat, 0.098, 0.008);
    V.set(p[0], 0.05, p[2] - 0.03).normalize();
    const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), V)).setPosition(p[0], p[1], p[2]);
    k.add(revolve(k.fine ? [[0, -0.004], [0.0165, -0.003], [0.0165, 0.003], [0.013, 0.0055], [0.0085, 0.004], [0, 0.0065]] : [[0.0165, -0.004], [0.015, 0.0045], [0, 0.0065]], k.seg(14, 7)).applyMatrix4(m), o.clasp);
  }
  const links = 11;
  const end = on(throat, 0.104, 0.008);
  const hang = (i: number): V3 => {
    const u = (i / links) * 2 - 1;
    const x = -u * end[0];
    const y = end[1] - 0.004 - 0.026 * (1 - u * u);
    return [x, y, Math.min(end[2] - 0.006, f.back(x, Math.min(y, 1.46), -1) - 0.004)];
  };
  if (!k.fine) k.add(sweep([0, 2, 4, 5.5, 7, 9, 11].map(hang), 0.0042, 3), o.clasp);
  else for (let i = 1; i < links; i++) k.add(new THREE.TorusGeometry(0.0062, 0.0019, 3, 6).scale(1.25, 1, 1).rotateX(i % 2 ? 1.2 : 0.3).rotateZ(((i / links) * 2 - 1) * 0.5).translate(...hang(i)), o.clasp);
}

const cape = (c: Partial<CapeSpec> & Pick<CapeSpec, 'bands'>): CapeSpec => ({
  width: 0.29,
  hemWidth: 0.5,
  length: 0.7,
  ...c,
});

const WEB = accent(0x747a82, 0.8, 0.05); // harness webbing: the wearer's colour, dark

// The radio: how far back its case starts, where its antenna stands and leans.
const radioZ = (f: Form) => behind(f, 0.1, 1.16, 1.4) + 0.01;
const antenna = (f: Form): V3 => [-0.09, 1.442, radioZ(f) + 0.082];
const WHIP: V3 = [-0.16, 0.96, 0.23];

export const BACK_SPECS: Record<string, WearSpec> = {
  ...EARNED_BACKS,
  ...SHELF_BACKS,
  // Field Pack — a stuffed canvas rucksack: flap with buckles, side pockets, a patch
  // in your colour, bedroll on top.
  'back.pack': {
    build(k) {
      const f = k.form;
      const canvas = paint(0x5d6b3e, 0.9, 0.02);
      const canvasDark = paint(0x46512e, 0.9, 0.02);
      const seam = paint(0x343d20, 0.9, 0.02);
      const z = behind(f, 0.12, 1.16, 1.4) + 0.012;
      const c = z + 0.068;
      k.add(backPlate(f, 0.11, 1.15, 1.41, z + 0.004), canvasDark);
      k.add(bag(k, k.fine ? [[1.088, 0.1, 0.044, c], [1.1, 0.126, 0.061, c], [1.15, 0.138, 0.071, c], [1.27, 0.143, 0.075, c + 0.002], [1.37, 0.137, 0.069, c], [1.408, 0.122, 0.055, c]] : [[1.09, 0.115, 0.055, c], [1.15, 0.138, 0.071, c], [1.27, 0.143, 0.075, c + 0.002], [1.4, 0.13, 0.06, c]]), canvas);
      // The flap, over the top and down the front.
      const fold = new THREE.CatmullRomCurve3([[1.398, -0.06], [1.42, -0.03], [1.423, 0.025], [1.405, 0.066], [1.36, 0.083], [1.3, 0.0855], [1.272, 0.084]].map(([y, dz]) => new THREE.Vector3(0, y, c + dz)));
      const flap = (u: number, v: number): V3 => {
        const x = u * 2 - 1;
        const q = fold.getPoint(v);
        const end = v * v * v;
        return [x * (0.131 + 0.012 * Math.min(1, v * 1.4)), q.y - 0.012 * x ** 4 * (1 - end) - end * 0.014 * (1 - x * x), q.z - 0.01 * x ** 4];
      };
      k.addPlate(plate(flap, k.fine ? 12 : 4, k.fine ? 14 : 6, k.fine ? 0.005 : 0), canvasDark);
      if (k.fine) {
        // Bound edge and a line of stitching.
        k.add(sweep([...Array.from({ length: 9 }, (_, i) => flap(0, 0.3 + (0.7 * i) / 8)), ...Array.from({ length: 11 }, (_, i) => flap((i + 1) / 12, 1)), ...Array.from({ length: 9 }, (_, i) => flap(1, 1 - (0.7 * i) / 8))].map(([x, y, q]) => [x, y, q + 0.0005] as V3), 0.0034, 5), seam);
        for (let i = 0; i < 20; i++) {
          const q = flap(0.08 + (0.84 * i) / 19, 0.955);
          k.add(cbox(q[0], q[1], q[2] + 0.0008, 0.007, 0.0016, 0.0016, 0.0004), paint(0x9aa671, 0.9, 0));
        }
      }
      const m0 = k.mark();
      const front = (pts: [number, number][], x: number, w: number, t: number) => ribbon(pts.map(([y, dz]) => ({ p: new THREE.Vector3(x, y, c + dz), n: new THREE.Vector3(0, 0, 1) })), w, t);
      const onFlap = Array.from({ length: k.fine ? 9 : 5 }, (_, i): [number, number] => { const q = flap(0.73, 0.5 + (0.5 * i) / (k.fine ? 8 : 4)); return [q[1], q[2] - c + 0.0008]; });
      k.add(front([...onFlap, [1.246, 0.078], [1.19, 0.0755]], 0.066, 0.021, 0.004), LEATHER);
      if (k.fine) {
        k.add(new THREE.TorusGeometry(0.0185, 0.0024, 5, 4).rotateZ(PI / 4).scale(1, 0.86, 1).translate(0.066, 1.226, c + 0.081), STEEL);
        k.add(cyl([0.066, 1.238, c + 0.0815], [0.066, 1.214, c + 0.083], 0.0018, 0.0014, 5), STEEL);
        for (let i = 0; i < 3; i++) k.add(cyl([0.066, 1.206 - i * 0.009, c + 0.0785], [0.066, 1.206 - i * 0.009, c + 0.0794], 0.0019, 0.0019, 6), surf(0x23150b, 0.9, 0));
      } else k.add(cbox(0.066, 1.226, c + 0.08, 0.03, 0.026, 0.006, 0.002), STEEL);
      // Side pocket with its own flap.
      k.add(bag(k, k.fine ? [[1.105, 0.012, 0.03, c], [1.115, 0.021, 0.042, c], [1.18, 0.024, 0.046, c], [1.222, 0.019, 0.042, c]] : [[1.107, 0.018, 0.038, c], [1.18, 0.024, 0.046, c], [1.222, 0.019, 0.042, c]], { x: 0.156, n: k.seg(16, 6) }), canvasDark);
      k.add(hull([[0.134, 1.226, c - 0.046], [0.134, 1.226, c + 0.046], [0.176, 1.216, c - 0.044], [0.176, 1.216, c + 0.044], [0.183, 1.192, c - 0.044], [0.183, 1.192, c + 0.044], [0.178, 1.19, c - 0.044], [0.178, 1.19, c + 0.044], [0.134, 1.216, c - 0.046], [0.134, 1.216, c + 0.046]]), canvas);
      k.add(ball(0.1835, 1.2, c, 0.0052, k.fine ? 1 : 0), STEEL);
      k.mirrorFrom(m0);
      if (k.fine) {
        // The patch: your colour, a white star.
        const m = k.mark();
        k.add(cyl([0, 0, -0.003], [0, 0, 0.002], 0.0235, 0.0228, 28), seam);
        k.add(cyl([0, 0, 0.002], [0, 0, 0.003], 0.0205, 0.0205, 28), accent(0xffffff, 0.8, 0));
        k.add(extrude(starShape(5, 0.0145, 0.0062), 0.001).translate(0, 0, 0.0036), surf(0xf4efe2, 0.8, 0));
        const [q0, q, q1] = [0.6, 0.7, 0.8].map((v) => flap(0.5, v));
        k.xf(m, new THREE.Matrix4().makeRotationX(-Math.atan2(q1[2] - q0[2], q0[1] - q1[1])).setPosition(q[0], q[1], q[2] + 0.001));
      }
      // Bedroll (your colour), its end rolled up, with two straps.
      const roll = 0.0415;
      const y = 1.4585;
      const wool = accent(0x9a9a9a, 0.88, 0);
      const seg = k.seg(18, 9);
      k.add(revolve(k.fine ? [[0, -0.166], [roll - 0.006, -0.166], [roll, -0.16], [roll, 0.16], [roll - 0.006, 0.166], [0, 0.166]] : [[0, -0.166], [roll, -0.164], [roll, 0.164], [0, 0.166]], seg).rotateZ(PI / 2).translate(0, y, c - 0.008), wool);
      for (const x of [-0.09, 0.09]) {
        k.add(revolve(k.fine ? [[roll - 0.002, -0.0095], [roll + 0.0032, -0.0085], [roll + 0.0032, 0.0085], [roll - 0.002, 0.0095]] : [[roll + 0.003, -0.009], [roll + 0.003, 0.009]], seg).rotateZ(PI / 2).translate(x, y, c - 0.008), LEATHER);
        if (k.fine) k.add(new THREE.TorusGeometry(0.0125, 0.0019, 4, 4).rotateZ(PI / 4).translate(x, y + 0.004, c - 0.008 + roll + 0.004), STEEL);
      }
      if (k.fine) for (const s of [1, -1]) k.add(sweep(Array.from({ length: 34 }, (_, i): V3 => { const a = i * 0.42; const r = 0.004 + i * 0.00092; return [s * 0.1663, y + r * Math.cos(a), c - 0.008 + r * Math.sin(a)]; }), 0.0013, 3), accent(0x565656, 0.9, 0));
      harness(k, { top: 1.4, foot: 1.2, w: 0.03, surf: WEB, clip: STEEL });
    },
  },

  // Quiver — a stitched leather tube slung across the back; rail slugs glowing at
  // the top.
  'back.quiver': {
    build(k) {
      const f = k.form;
      const leather = paint(0x6b4424, 0.72, 0.05);
      const thread = surf(0xd9b98a, 0.8, 0);
      const len = 0.53;
      const hold = [0.46, 0.8].map((t) => len * t); // two loops, for the ends of the strap
      const m = lean(f, -0.165, 1.04, 0.68, Array.from({ length: 20 }, (_, i) => [0, (len * i) / 19, i > 17 ? 0.058 : 0.05 + 0.002 * (i / 19)]));
      const seg = k.seg(20, 10);
      const m0 = k.mark();
      // The tube, its bands and foot (y runs up it).
      k.add(revolve([[0, -0.004], [0.044, -0.004]], seg), GUNMETAL);
      k.add(revolve(k.fine ? [[0.044, -0.004], [0.05, 0.002], [0.05, 0.03], [0.0465, 0.033]] : [[0.044, -0.004], [0.05, 0.002], [0.05, 0.032]], seg), GUNMETAL);
      k.add(revolve(k.fine ? [[0.0455, 0.03], [0.0475, len * 0.4], [0.052, len * 0.96]] : [[0.0455, 0.03], [0.052, len * 0.96]], seg), leather);
      for (const y of hold) k.add(revolve(k.fine ? [[0.0475, y - 0.017], [0.052, y - 0.015], [0.0525, y + 0.015], [0.0485, y + 0.017]] : [[0.052, y - 0.016], [0.0525, y + 0.016]], seg), LEATHER);
      k.add(revolve(k.fine ? [[0.052, len * 0.925], [0.0565, len * 0.932], [0.058, len], [0.052, len + 0.004], [0.049, len], [0.047, len * 0.9]] : [[0.0565, len * 0.927], [0.058, len], [0.047, len * 0.9]], seg), GUNMETAL);
      k.add(revolve([[0.047, len * 0.9], [0, len * 0.9]], seg), surf(0x140d08, 0.9, 0));
      if (k.fine) {
        // A laced seam down the outside, studs on the rim.
        for (let i = 0; i < 26; i++) {
          const t = 0.06 + (i / 25) * 0.86;
          if (Math.min(...hold.map((y) => Math.abs(len * t - y))) < 0.021) continue;
          k.add(cbox(0, 0, 0, 0.0095, 0.0017, 0.0017, 0.0005).rotateZ(i % 2 ? 0.5 : -0.5).translate(0, len * t, 0.0465 + t * 0.0055), thread);
        }
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * PI * 2;
          k.add(ball(0.058 * Math.sin(a), len * 0.966, 0.058 * Math.cos(a), 0.0036, 1), STEEL);
        }
        for (const y of hold) k.add(new THREE.TorusGeometry(0.0145, 0.0023, 5, 4).rotateZ(PI / 4).translate(0, y, 0.0535), GOLD_DARK);
      }
      // Slugs, one in the middle and four round it.
      ([[0, 0, 0.118], [0.026, 0.008, 0.1], [-0.024, 0.013, 0.09], [0.011, -0.026, 0.108], [-0.016, -0.02, 0.094]] as const).forEach(([a, b, h]) => {
        const y = len * 0.9;
        k.add(cyl([a, y, b], [a, y + h * 0.82, b], 0.0068, 0.0068, k.fine ? 8 : 5, true), STEEL);
        k.add(cyl([a, y + h * 0.7, b], [a, y + h * 0.84, b], 0.0088, 0.0088, k.fine ? 8 : 5, !k.fine), GUNMETAL);
        k.add(octa(a, y + h + 0.004, b, 0.0112, 1.8), hardLight(0xffffff, 1.8, 1));
      });
      k.xf(m0, m);
      sling(k, { x: 0.092, to: [at(m, hold[1], -0.036), at(m, hold[0], -0.034)], w: 0.026, surf: WEB, clip: STEEL });
    },
  },

  // Field Radio — olive set with a lit dial, knobs, a grille, a handset on its hook,
  // and a whip antenna that sways.
  'back.radio': {
    build(k) {
      const f = k.form;
      const olive = paint(0x4f5a3a, 0.7, 0.2);
      const oliveDark = paint(0x3a432a, 0.75, 0.2);
      const dark = surf(0x22261c, 0.6, 0.3);
      const black = surf(0x14161a, 0.5, 0.4);
      const z = radioZ(f);
      k.add(backPlate(f, 0.095, 1.16, 1.4, z + 0.003), GUNMETAL);
      const c = z + 0.064;
      const o = z + 0.127; // its outer face
      k.add(cbox(0, 1.272, c, 0.23, 0.3, 0.126, 0.012), olive);
      k.add(cbox(0, 1.292, o, 0.194, 0.222, 0.006, 0.003), dark);
      // Corner guards and the lid's catches.
      for (const sx of [1, -1]) {
        for (const sy of [1, -1]) k.add(cbox(sx * 0.1045, 1.272 + sy * 0.1395, c, 0.03, 0.03, 0.132, 0.008), oliveDark);
        if (k.fine) k.add(cbox(sx * 0.1165, 1.32, c + 0.02, 0.006, 0.034, 0.016, 0.002), STEEL);
      }
      const knob = (x: number, y: number, r: number, turn: number) => {
        const m = k.mark();
        k.add(revolve(k.fine ? [[r * 1.25, 0], [r * 1.25, 0.003], [r, 0.004], [r * 0.9, 0.014], [0, 0.0145]] : [[r * 1.1, 0], [r * 0.9, 0.014], [0, 0.0145]], k.fine ? 18 : 6), black);
        if (k.fine) k.add(cbox(0, 0.0147, -r * 0.5, 0.0024, 0.0012, r * 0.75, 0.0003), surf(0xeeeeee, 0.5, 0));
        k.xf(m, new THREE.Matrix4().makeRotationX(PI / 2).premultiply(new THREE.Matrix4().makeRotationZ(turn)).setPosition(x, y, o + 0.003));
      };
      knob(0.055, 1.302, 0.0155, 0.7);
      knob(0.055, 1.256, 0.0115, -0.9);
      knob(0.0785, 1.21, 0.0085, 0.3);
      // The dial: lit glass, marks and a red hand.
      k.add(cbox(-0.026, 1.355, o + 0.0035, 0.106, 0.05, 0.006, 0.002), STEEL);
      k.add(cbox(-0.026, 1.355, o + 0.0068, 0.094, 0.038, 0.002, 0.0006), glow(0xffd27a, 0.55));
      if (k.fine) for (let i = 0; i < 13; i++) k.add(cbox(-0.026 + (i - 6) * 0.0068, 1.3655 - (i % 3 ? 0.001 : 0), o + 0.0081, 0.0011, i % 3 ? 0.006 : 0.0105, 0.0006, 0.0002), black);
      k.add(cbox(0, 0, 0, 0.0022, 0.03, 0.001, 0.0003).rotateZ(-0.35).translate(-0.012, 1.354, o + 0.0085), surf(0xd8262f, 0.5, 0, { e: 0.4 }));
      for (let i = 0; i < 6; i++) k.add(cbox(-0.034, 1.212 + i * 0.0135, o + 0.0035, 0.098, 0.0055, 0.005, 0.0015), black);
      k.add(ball(0.074, 1.372, o + 0.0035, 0.0055, k.fine ? 1 : 0), { c: 0x5bff7a, r: 0.3, m: 0, e: 1.8, fx: 2 });
      // Carrying handle.
      k.add(sweep([[-0.072, 1.419, c - 0.01], [-0.062, 1.447, c - 0.01], [0.05, 1.447, c - 0.01], [0.06, 1.419, c - 0.01]], 0.0065, k.fine ? 6 : 4, { smooth: k.fine ? 3 : 1 }), GUNMETAL);
      // Handset on its hook, and the coiled cord back to the set.
      const hx = 0.1385;
      k.add(sweep([[hx, 1.346, c - 0.008], [hx + 0.003, 1.3, c - 0.002], [hx + 0.003, 1.235, c - 0.002], [hx, 1.19, c - 0.008]], 0.0125, k.fine ? 8 : 5, { smooth: k.fine ? 2 : 1, sy: 0.7, up: [1, 0, 0] }), dark);
      for (const y of [1.348, 1.188]) k.add(cyl([hx - 0.016, y, c - 0.006], [hx + 0.009, y, c - 0.006], 0.0225, 0.019, k.seg(12, 7)), dark);
      k.add(cbox(hx - 0.015, 1.268, c - 0.004, 0.024, 0.02, 0.034, 0.003), STEEL);
      const coil: V3[] = [];
      const r = k.fine ? 0.0075 : 0;
      const turns = k.fine ? 11 : 0;
      const n = k.fine ? turns * 8 : 4;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const a = t * PI * 2 * turns;
        coil.push([hx + 0.002 - t * 0.036 + Math.cos(a) * r, 1.172 - 0.05 * Math.sin(t * PI) - t * 0.036, c + 0.002 + t * 0.03 + Math.sin(a) * r]);
      }
      k.add(sweep(coil, k.fine ? 0.0021 : 0.006, k.fine ? 3 : 4, { caps: false }), dark);
      const b = antenna(f);
      k.add(revolve(k.fine ? [[0.0165, -0.028], [0.0165, -0.016], [0.0125, -0.012], [0.0125, 0]] : [[0.0165, -0.028], [0.0125, 0]], k.seg(10, 6), { x0: b[0], z0: b[2] }).translate(0, b[1], 0), GUNMETAL);
      harness(k, { top: 1.39, foot: 1.22, w: 0.026, surf: WEB, clip: STEEL });
    },
    subs: [
      {
        pivot: (f) => antenna(f),
        anim: { kind: 'swing', dir: WHIP, len: 0.32, stiff: 30, damp: 2.8, grav: 0.08 },
        build(k) {
          const p = antenna(k.form);
          const at = (h: number): V3 => [p[0] + WHIP[0] * h, p[1] + WHIP[1] * h, p[2] + WHIP[2] * h];
          k.add(cyl(at(0), at(0.2), 0.0095, 0.0075, 6), surf(0x2a2e36, 0.4, 0.4));
          k.add(cyl(at(0.2), at(0.36), 0.0062, 0.0045, 6), surf(0x2a2e36, 0.4, 0.4));
          for (const h of k.fine ? [0.02, 0.028, 0.036, 0.044] : [0.032]) k.add(cyl(at(h), at(h + (k.fine ? 0.005 : 0.03)), 0.0155, 0.0155, k.seg(10, 7)), surf(0xd8dbe0, 0.5, 0.1));
          k.add(cyl(at(0.196), at(0.206), 0.0105, 0.0105, 7), STEEL);
          const q = at(0.372);
          k.add(ball(q[0], q[1], q[2], 0.0185, k.fine ? 2 : k.low ? 0 : 1), { c: 0xff2a2a, r: 0.3, m: 0, e: 1.5, fx: 2 });
        },
      },
    ],
  },

  // Crimson Cape — the classic: a mantle with a standing collar, gold clasps and
  // chain, spring-simulated cloth with a gold hem.
  'back.cape.crimson': {
    build: (k) => mantle(k, { cloth: paint(0x8c1220, 0.72, 0.04), lining: paint(0x5c0a14, 0.8, 0.03), trim: GOLD, clasp: GOLD }),
    cape: cape({
      bands: [
        [0, paint(0xa0131f, 0.75, 0.03)],
        [0.94, GOLD_DARK],
      ],
    }),
  },

  // Jetpack — twin polished tanks in a frame: valves and pipes on top, a gauge
  // between them, scorched bells with a lit throat below.
  'back.jetpack': {
    build(k) {
      const f = k.form;
      const tankS = surf(0xc4ccd6, 0.26, 0.85);
      const seg = k.seg(22, 11);
      const z = behind(f, 0.1, 1.2, 1.4) + 0.01;
      const c = z + 0.064;
      k.add(backPlate(f, 0.09, 1.18, 1.41, z + 0.004), GUNMETAL);
      const band = accent(0xdddddd, 0.35, 0.3);
      const m0 = k.mark();
      const x = 0.076;
      const o = { x0: x, z0: c };
      k.add(revolve(k.fine ? [[0.018, 1.138], [0.036, 1.143], [0.049, 1.155], [0.0555, 1.175], [0.0565, 1.2], [0.0565, 1.38], [0.0555, 1.398], [0.049, 1.418], [0.036, 1.43], [0.016, 1.435], [0, 1.4355]] : [[0.03, 1.14], [0.0565, 1.18], [0.0565, 1.39], [0.044, 1.426], [0, 1.4355]], seg, o), tankS);
      for (const [y, h] of [[1.37, 0.024], [1.206, 0.012]]) k.add(revolve(k.fine ? [[0.0562, y - h / 2], [0.0582, y - h / 2 + 0.0015], [0.0582, y + h / 2 - 0.0015], [0.0562, y + h / 2]] : [[0.0582, y - h / 2], [0.0582, y + h / 2]], seg, o), band);
      // Clamp to the frame, with its bolt.
      k.add(revolve(k.fine ? [[0.056, 1.278], [0.0595, 1.28], [0.0595, 1.296], [0.056, 1.298]] : [[0.0595, 1.278], [0.0595, 1.298]], seg, o), GUNMETAL);
      if (k.fine) {
        k.add(cbox(x, 1.288, c + 0.0605, 0.018, 0.02, 0.008, 0.002), GUNMETAL);
        k.add(cyl([x, 1.288, c + 0.0635], [x, 1.288, c + 0.0675], 0.0052, 0.0052, 6), STEEL);
        // Hazard marks on the lower band and a filling plate.
        for (let i = 0; i < 5; i++) k.add(cbox(0, 0, 0, 0.0045, 0.02, 0.001, 0.0003).rotateZ(-0.6).applyMatrix4(new THREE.Matrix4().makeRotationY(-0.36 + i * 0.18).setPosition(x + 0.0575 * Math.sin(-0.36 + i * 0.18), 1.232, c + 0.0575 * Math.cos(-0.36 + i * 0.18))), surf(0xf2b632, 0.6, 0));
      }
      // The bell: gunmetal, blued by the heat towards its lip, and a lit throat.
      k.add(revolve(k.fine ? [[0.018, 1.142], [0.027, 1.132], [0.029, 1.122], [0.036, 1.104]] : [[0.026, 1.142], [0.036, 1.104]], seg, o), GUNMETAL);
      k.add(revolve(k.fine ? [[0.036, 1.104], [0.0415, 1.088], [0.0445, 1.07], [0.041, 1.07], [0.031, 1.1]] : [[0.036, 1.104], [0.0445, 1.07], [0.031, 1.1]], seg, o), surf(0x584a5c, 0.34, 0.85));
      k.add(revolve([[0, 1.096], [0.0325, 1.092]], seg, o), { c: 0xff8a2a, r: 0.3, m: 0, e: 1.8, fx: 2 });
      // Valve, hand wheel, and the pipe to the middle.
      k.add(cyl([x, 1.432, c], [x, 1.458, c], 0.0125, 0.0105, k.seg(10, 6)), GUNMETAL);
      k.add(sweep([[x, 1.448, c], [x - 0.022, 1.456, c], [0.026, 1.44, c - 0.008], [0.018, 1.405, c - 0.012]], 0.0062, k.fine ? 7 : 4, { smooth: k.fine ? 4 : 1 }), surf(0xb87333, 0.32, 0.9));
      if (k.fine) {
        k.add(new THREE.TorusGeometry(0.0125, 0.0026, 5, 14).rotateX(PI / 2).translate(x, 1.4625, c), surf(0xd8303a, 0.5, 0.1));
        k.add(cbox(x, 1.4625, c, 0.024, 0.003, 0.004, 0.001), surf(0xd8303a, 0.5, 0.1));
      }
      // Fin.
      k.add(hull([[x + 0.053, 1.18, c - 0.004], [x + 0.053, 1.31, c - 0.004], [x + 0.098, 1.136, c - 0.002], [x + 0.098, 1.156, c - 0.002], [x + 0.053, 1.18, c + 0.006], [x + 0.053, 1.31, c + 0.006], [x + 0.098, 1.136, c + 0.004], [x + 0.098, 1.156, c + 0.004]]), accent(0xbbbbbb, 0.4, 0.3));
      k.mirrorFrom(m0);
      // The frame between them, the gauge, and a light in your colour.
      k.add(cbox(0, 1.285, c - 0.024, 0.05, 0.25, 0.072, 0.01), GUNMETAL);
      k.add(cbox(0, 1.276, c + 0.0135, 0.026, 0.05, 0.004, 0.001), hardLight(0xffffff, 1.1, 1));
      const dial = (r: number, d: number, s: Surf) => k.add(revolve([[r, 0.006], [r * 0.94, d], [0, d]], k.seg(18, 8)).rotateX(PI / 2).translate(0, 1.342, c), s);
      dial(0.021, 0.022, STEEL);
      dial(0.0172, 0.0232, surf(0xf4f1e6, 0.5, 0, { e: 0.12 }));
      k.add(cbox(0, 0.005, 0, 0.0024, 0.0145, 0.001, 0.0003).rotateZ(0.85).translate(0, 1.342, c + 0.024), surf(0xd8262f, 0.5, 0));
      if (k.fine) for (let i = 0; i < 9; i++) k.add(cbox(0, 0.0138, 0, 0.0012, 0.0035, 0.0006, 0.0002).rotateZ(2 - i * 0.5).translate(0, 1.342, c + 0.0238), surf(0x1b1e24, 0.6, 0));
      harness(k, { top: 1.41, foot: 1.24, w: 0.026, surf: WEB, clip: STEEL });
    },
  },

  // Katana — sheathed diagonally, hilt over the shoulder: black lacquer with its
  // curve, a pierced guard, a wrapped grip and a cord in your colour.
  'back.katana': {
    build(k) {
      const f = k.form;
      const m0 = k.mark();
      const lac = surf(0x121216, 0.18, 0.35);
      const cord = accent(0xdddddd, 0.7, 0);
      const seg = k.seg(12, 6);
      const L = 0.93;
      // The blade's curve, along y.
      const X = (y: number) => 0.13 * ((y - L / 2) / L) ** 2 * 1.2 - 0.02;
      const run = (a: number, b: number, n: number): V3[] => Array.from({ length: n + 1 }, (_, i) => { const y = a + ((b - a) * i) / n; return [X(y), y, 0]; });
      const saya = (a: number, b: number, s: Surf, r = 0.02, n = 1) => k.add(sweep(run(a, b, n), r, seg, { sy: 0.62, up: [1, 0, 0], caps: k.fine || s === GOLD }), s);
      saya(0.02, 0.69, lac, 0.02, k.fine ? 12 : 5);
      saya(-0.006, 0.036, GOLD, 0.0215);
      saya(0.655, 0.695, GOLD, 0.0217);
      if (k.fine) for (const y of [0.0345, 0.656]) saya(y, y + 0.004, GOLD_DARK, 0.0228);
      // The cord: bound round the sheath, knotted, its ends hanging.
      for (let i = 0; i < (k.fine ? 5 : 2); i++) saya(0.572 + i * (k.fine ? 0.009 : 0.022), 0.5785 + i * (k.fine ? 0.009 : 0.022), cord, 0.0222);
      const tie = X(0.59) - 0.019;
      k.add(ball(tie - 0.004, 0.594, 0.012, 0.0105, k.fine ? 1 : 0), cord);
      for (const [dx, l] of [[-0.022, 0.1], [-0.006, 0.125]]) {
        k.add(sweep([[tie - 0.004, 0.594, 0.014], [tie + dx - 0.014, 0.562, 0.02], [tie + dx - 0.012, 0.594 - l * 0.75, 0.017], [tie + dx, 0.594 - l, 0.015]], 0.0034, 4, { smooth: k.fine ? 3 : 1 }), cord);
        if (k.fine) k.add(cyl([tie + dx, 0.594 - l, 0.015], [tie + dx + 0.001, 0.594 - l - 0.022, 0.015], 0.0036, 0.0075, 7), cord);
      }
      // Guard.
      k.add(sweep([[X(0.7), 0.694, 0], [X(0.7), 0.7045, 0]], 0.041, k.fine ? 24 : 8, { sy: 0.86, up: [1, 0, 0] }), GOLD_DARK);
      if (k.fine) {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * PI * 2 + 0.5;
          k.add(cyl([X(0.7) + 0.0285 * Math.cos(a), 0.6935, 0.0245 * Math.sin(a)], [X(0.7) + 0.0285 * Math.cos(a), 0.705, 0.0245 * Math.sin(a)], 0.0052, 0.0052, 8), surf(0x17120a, 0.7, 0.3));
        }
        k.add(sweep([[X(0.7), 0.7045, 0], [X(0.7), 0.712, 0]], 0.021, 12, { sy: 0.7, up: [1, 0, 0] }), GOLD);
      }
      // Grip: pale ray skin under a dark crossed wrap.
      const ray = surf(0xe8e2d0, 0.7, 0);
      const wrap = surf(0x1a1a22, 0.8, 0);
      if (k.fine) {
        saya(0.708, 0.906, ray, 0.0162, 3);
        const n = 8;
        for (const s of [1, -1]) for (const w of [1, -1]) {
          const zig: V3[] = Array.from({ length: n * 2 + 1 }, (_, i) => {
            const y = 0.713 + (0.188 * i) / (n * 2);
            const t = ((i % 2 ? 1 : -1) * w);
            return [X(y) + t * 0.0158, y, s * (0.0045 + (i % 2 ? 0 : 0.0004))];
          });
          const mid = zig.flatMap((q, i): V3[] => (i + 1 < zig.length ? [q, [(q[0] + zig[i + 1][0]) / 2, (q[1] + zig[i + 1][1]) / 2, s * 0.0112]] : [q]));
          k.add(sweep(mid, 0.0046, 4, { sy: 0.45, up: [0, 0, 1] }), wrap);
        }
        for (const s of [1, -1]) k.add(ball(X(0.8), 0.8, s * 0.0105, 0.0048, 1, 1.9), GOLD);
      } else {
        const n = 7;
        for (let i = 0; i < n; i++) saya(0.705 + (i * 0.2) / n, 0.705 + ((i + 1) * 0.2) / n, i % 2 ? ray : wrap, i % 2 ? 0.0165 : 0.0175);
      }
      saya(0.903, 0.93, GOLD, 0.0182);
      // Two leather loops round the sheath take the ends of the strap.
      const hold = [0.31, 0.5];
      for (const y of hold) {
        saya(y - 0.0125, y + 0.0125, LEATHER, 0.0232);
        if (k.fine) for (const s of [1, -1]) k.add(ball(X(y) + s * 0.012, y, 0.0128, 0.0034, 1), GOLD);
      }
      const m = lean(f, -0.24, 1.0, 0.716, Array.from({ length: 28 }, (_, i) => [X(i / 40), i / 40, Math.min(...hold.map((y) => Math.abs(y - i / 40))) < 0.03 ? 0.0144 : 0.0125]));
      k.xf(m0, m);
      sling(k, { x: 0.092, to: [at(m, hold[1], -0.008, X(hold[1])), at(m, hold[0], -0.008, X(hold[0]))], w: 0.024, surf: WEB, clip: GOLD_DARK });
    },
  },

  // Kite Shield — your colour on a curved board: steel rim with rivets, cream
  // chevron, a boss, and the marks of a few blows.
  'back.shield': {
    build(k) {
      const f = k.form;
      const z = behind(f, 0.13, 1.14, 1.42) + 0.03;
      const cy = 1.215;
      const half = (y: number) => 0.172 * (1 - Math.min(1, Math.max(0, (0.1 - y) / 0.39)) ** 2.1) ** 0.8;
      const top = (u: number) => 0.232 - 0.018 * u * u;
      // Across (u, −1…1) and down (v, 0…1); it curves round the back.
      const at = (u: number, v: number, lift: number): V3 => {
        const y = top(u) + (-0.288 - top(u)) * v;
        const x = u * half(y);
        return [x + 4 * x * lift * 0.9, y + cy, z + 0.012 - 1.9 * x * x - 0.12 * y * y + lift];
      };
      const board = (lift: number, nu: number, nv: number, flip = false) => plate((u, v) => at((flip ? 1 - u : u) * 2 - 1, v, lift), nu, nv).top;
      const [nu, nv] = k.fine ? [14, 16] : k.low ? [6, 8] : [8, 9];
      k.add(board(0.0065, nu, nv, true), accent(0xd8d8d8, 0.38, 0.15));
      k.add(board(-0.0065, 4, 6), LEATHER);
      // Rim.
      const ring: V3[] = [];
      const m = k.fine ? 14 : 7;
      for (let i = 0; i < 8; i++) ring.push(at(-1 + (2 * i) / 8, 0, 0));
      for (let i = 0; i < m; i++) ring.push(at(1, i / m, 0));
      for (let i = m; i > 0; i--) ring.push(at(-1, i / m, 0));
      k.add(sweep([...ring, ring[0]], 0.0098, k.fine ? 7 : 4, { caps: false }), STEEL);
      if (k.fine) for (let i = 0; i < ring.length; i += 2) k.add(ball(ring[i][0] * 0.985, (ring[i][1] - cy) * 0.985 + cy, ring[i][2] + 0.0092, 0.0036, 1), GOLD_DARK);
      // Chevron: a raised cream band, edged in gold.
      const arm = (u: number, w: number, lift: number): V3 => {
        const x = u * 0.157;
        const y = 0.085 - 0.72 * Math.abs(x) + w;
        const v = (y - top(u)) / (-0.288 - top(u));
        const h = half(y);
        return at(Math.max(-0.97, Math.min(0.97, x / h)), v, lift);
      };
      const band = (w0: number, w1: number, lift: number) => plate((u, v) => arm(1 - u * 2, w0 + (w1 - w0) * v, lift), k.fine ? 16 : 8, 1).top;
      k.add(band(0.0065, -0.0625, 0.0092), GOLD_DARK);
      k.add(band(0.002, -0.058, 0.0106), surf(0xefe6cf, 0.45, 0.1));
      // Boss on a riveted flange.
      const seg = k.seg(20, 9);
      const boss = (g: THREE.BufferGeometry) => g.rotateX(PI / 2).translate(0, cy + 0.137, z + 0.0155);
      k.add(boss(revolve(k.fine ? [[0.042, 0], [0.042, 0.004], [0.032, 0.0055], [0.03, 0.013], [0.022, 0.0215], [0.011, 0.0255], [0, 0.0265]] : [[0.042, 0], [0.031, 0.006], [0.02, 0.0225], [0, 0.0265]], seg)), STEEL);
      if (k.fine) {
        for (let i = 0; i < 6; i++) k.add(ball(0.0368 * Math.cos((i * PI) / 3), cy + 0.137 + 0.0368 * Math.sin((i * PI) / 3), z + 0.0205, 0.0033, 1), GOLD_DARK);
        // Nicks from old fights, down to the steel.
        for (const [x, y, a, l] of [[-0.09, 0.05, 0.9, 0.05], [-0.075, 0.034, 0.95, 0.026], [0.055, -0.13, -0.7, 0.042], [0.1, 0.16, 0.5, 0.03]]) {
          const zz = z + 0.012 - 1.9 * x * x - 0.12 * y * y + 0.0065;
          k.add(cbox(0, 0, 0, l, 0.0022, 0.0016, 0.0006).rotateZ(a).rotateY(3.8 * x).translate(x, y + cy, zz), surf(0x9aa3ae, 0.35, 0.7));
        }
      }
      // Two leather grips on the inside, on the plate that carries it.
      k.add(backPlate(f, 0.085, 1.17, 1.41, z - 0.013), GUNMETAL);
      for (const y of [1.36, 1.22]) k.add(cbox(0, y, z - 0.008, 0.19, 0.03, 0.018, 0.005), LEATHER);
      sling(k, { x: 0.092, to: [new THREE.Vector3(0.08, 1.37, z - 0.016), new THREE.Vector3(-0.08, 1.2, z - 0.016)], w: 0.026, surf: WEB, clip: STEEL });
    },
  },

  // Bat Wings — leathery, folded: veined skin sagging between finger bones, hooked
  // thumbs, buckled on.
  'back.wings.bat': {
    build(k) {
      const f = k.form;
      const z = behind(f, 0.075, 1.24, 1.42) + 0.012;
      const dz = z - 0.2;
      const m0 = k.mark();
      const mem = surf(0x8f2f48, 0.72, 0.03);
      const vein = surf(0x5e1c30, 0.7, 0.03);
      const boneS = surf(0x33202a, 0.5, 0.15);
      const claw = surf(0xe6dcc6, 0.4, 0.1);
      const at = (x: number, y: number, q: number) => new THREE.Vector3(x, y, q + dz);
      const R0 = at(0.045, 1.35, 0.212);
      const E = at(0.2, 1.5, 0.25);
      const W = at(0.305, 1.665, 0.272);
      const F = [at(0.47, 1.51, 0.292), at(0.415, 1.28, 0.284), at(0.265, 1.11, 0.262)];
      const R1 = at(0.06, 1.2, 0.212);
      const bow = (a: THREE.Vector3, b: THREE.Vector3, out: number) => new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.45).add(new THREE.Vector3(out, out * 0.4, 0.008)), b);
      const bones = [bow(W, F[0], 0.02), bow(W, F[1], 0.016), bow(W, F[2], 0.006)];
      // Skin between two ribs: it sags and its edge is scalloped.
      const skin = (a: THREE.Curve<THREE.Vector3>, b: THREE.Curve<THREE.Vector3>, pull: number, sag: number) => {
        const n = k.fine ? 8 : 4;
        const fn = (u: number, v: number): V3 => {
          const w = 4 * u * (1 - u);
          const t = v * (1 - pull * w * v);
          const p = a.getPoint(t).lerp(b.getPoint(t), u);
          return [p.x, p.y, p.z + sag * w * Math.sin(Math.min(1, v * 1.1) * PI * 0.7)];
        };
        k.add(plate(fn, n, k.fine ? 8 : 3).top, mem);
        if (k.fine) {
          k.add(sweep(Array.from({ length: n + 1 }, (_, i) => fn(i / n, 1)), 0.0024, 4), vein);
          for (const u of [0.33, 0.67]) k.add(sweep(Array.from({ length: 7 }, (_, i) => { const q = fn(u + 0.03 * Math.sin(i * 1.7), 0.25 + i * 0.11); return [q[0], q[1], q[2] + 0.0006] as V3; }), (t) => 0.0021 * (1 - 0.7 * t), 3), vein);
        }
      };
      const arm = new THREE.CatmullRomCurve3([W, E, R0], false, 'centripetal');
      const inner = new THREE.CatmullRomCurve3([W, E, at(0.105, 1.38, 0.224), R1], false, 'centripetal');
      skin(bones[0], bones[1], 0.3, -0.02);
      skin(bones[1], bones[2], 0.28, -0.022);
      skin(bones[2], inner, 0.2, -0.024);
      k.add(sweep(arm.getPoints(k.fine ? 14 : 5).reverse().map((p) => p.toArray()), (t) => 0.0195 - 0.0085 * t, k.fine ? 8 : 5), boneS);
      bones.forEach((b) => k.add(sweep(b.getPoints(k.fine ? 8 : 3).map((p) => p.toArray()), (t) => 0.0088 - 0.0062 * t, k.fine ? 6 : 4), boneS));
      if (k.fine) for (const p of [E, W, ...bones.map((b) => b.getPoint(0.42))]) k.add(ball(p.x, p.y, p.z, p === E ? 0.0175 : p === W ? 0.0145 : 0.0092, 1), boneS);
      // Thumb hook and the finger tips' nails.
      k.add(sweep([W.toArray(), [W.x + 0.004, W.y + 0.03, W.z + 0.002], [W.x + 0.022, W.y + 0.05, W.z + 0.004]], (t) => 0.0115 * (1 - t) + 0.0006, k.fine ? 7 : 5, { smooth: k.fine ? 3 : 1 }), claw);
      foldWing(k, m0, [0.045, 1.35, 0.212 + dz], 0.75, 0.9, 0.45);
      // Shoulder joint on the plate.
      k.add(ball(0.045, 1.35, z + 0.014, 0.024, k.fine ? 2 : 0), boneS);
      k.add(revolve([[0.031, 0], [0.027, 0.012], [0.015, 0.012]], k.seg(18, 8)).rotateX(PI / 2).translate(0.045, 1.35, z - 0.002), GOLD_DARK);
      k.mirrorFrom(m0);
      k.add(backPlate(f, 0.075, 1.29, 1.415, z, 0.9), LEATHER);
      if (k.fine) for (const sx of [1, -1]) for (const y of [1.304, 1.4]) k.add(ball(sx * 0.06, y, z, 0.005, 1), GOLD_DARK);
      harness(k, { top: 1.4, foot: 1.27, w: 0.024, surf: WEB, clip: GOLD_DARK });
    },
  },

  // Axe of Rock — a flying-V in your colour, slung on a strap: bound edges, two
  // pickups, six strings to six pegs.
  'back.guitar': {
    build(k) {
      const f = k.form;
      const m0 = k.mark();
      const body = new THREE.Shape();
      body.moveTo(-0.03, 0.02);
      body.lineTo(-0.2, -0.29);
      body.quadraticCurveTo(-0.196, -0.326, -0.14, -0.32);
      body.lineTo(0, -0.1);
      body.lineTo(0.14, -0.32);
      body.quadraticCurveTo(0.196, -0.326, 0.2, -0.29);
      body.lineTo(0.03, 0.02);
      body.closePath();
      const curve = k.fine ? 5 : 1;
      k.add(extrude(body, 0.032, 0.004, curve), accent(0xe2e2e2, 0.22, 0.25));
      const white = surf(0xf2efe8, 0.4, 0.05);
      const black = surf(0x15151a, 0.4, 0.5);
      // Binding round the front edge.
      if (k.fine) k.add(sweep([...body.getPoints(curve), body.getPoints(curve)[0]].map((q) => [q.x, q.y, 0.0175] as V3), 0.0036, 5, { caps: false }), white);
      const guard = new THREE.Shape();
      guard.moveTo(-0.028, 0.0);
      guard.lineTo(-0.12, -0.18);
      guard.lineTo(-0.08, -0.19);
      guard.lineTo(0, -0.05);
      guard.lineTo(0.03, -0.02);
      guard.closePath();
      k.add(extrude(guard, 0.002).translate(0, 0, 0.0215), white);
      // Neck, fingerboard, frets, dots.
      k.add(cbox(0, 0.2, 0.0, 0.042, 0.42, 0.02, 0.006), surf(0x6a4428, 0.6, 0.05));
      k.add(cbox(0, 0.22, 0.012, 0.038, 0.38, 0.005, 0.001), surf(0x1c140e, 0.6, 0.05));
      if (k.fine) {
        for (let i = 0; i < 14; i++) k.add(cbox(0, 0.4 - 0.375 * (1 - 0.918 ** i) * 1.42, 0.0151, 0.036, 0.0016, 0.0014, 0.0004), STEEL);
        for (const y of [0.33, 0.275, 0.222, 0.175, 0.09]) k.add(cyl([0, y, 0.0144], [0, y, 0.0151], 0.0034, 0.0034, 8), white);
      }
      const head = new THREE.Shape();
      head.moveTo(-0.024, 0);
      head.lineTo(-0.045, 0.1);
      head.lineTo(0, 0.08);
      head.lineTo(0.045, 0.12);
      head.lineTo(0.024, 0);
      head.closePath();
      k.add(extrude(head, 0.018, k.fine ? 0.002 : 0).translate(0, 0.41, 0), surf(0x16161a, 0.3, 0.3));
      k.add(cbox(0, 0.408, 0.0145, 0.036, 0.005, 0.008, 0.001), white);
      for (let i = 0; i < 6; i++) {
        const s = i < 3 ? -1 : 1;
        const j = i < 3 ? i : 5 - i;
        const y = 0.43 + j * 0.023;
        const x = s * (0.017 + j * 0.0055);
        if (k.fine) {
          k.add(cyl([x, y, 0.006], [x, y, 0.0185], 0.0036, 0.0032, 7), CHROME);
          k.add(cyl([x, y, 0], [x + s * 0.024, y - 0.004, 0], 0.0022, 0.0022, 5), CHROME);
          k.add(cbox(x + s * 0.027, y - 0.004, 0, 0.009, 0.012, 0.005, 0.0018), white);
        } else if (j < 2) k.add(cbox(x + s * 0.02, y, 0, 0.03, 0.009, 0.006, 0.002), CHROME);
        // Strings, nut to bridge, then on to their peg.
        const sx = -0.0125 + i * 0.005;
        const str = surf(0xe8e8e8, 0.2, 1, { e: 0.15 });
        if (k.fine) k.add(sweep([[sx, -0.155, 0.0275], [sx, 0.408, 0.0195], [x, y, 0.0165]], 0.0007, 3, { caps: false }), str);
        else if (i % 2) k.add(cbox(sx - 0.0025, 0.125, 0.0225, 0.0016, 0.55, 0.0012, 0.0003), str);
      }
      for (const y of [-0.045, -0.1]) {
        k.add(cbox(0, y, 0.0215, 0.054, 0.025, 0.007, 0.0025), black);
        if (k.fine) for (let i = 0; i < 6; i++) k.add(cyl([-0.0125 + i * 0.005, y, 0.0245], [-0.0125 + i * 0.005, y, 0.0256], 0.0017, 0.0017, 6), CHROME);
      }
      k.add(cbox(0, -0.155, 0.0225, 0.05, 0.013, 0.009, 0.003), CHROME);
      for (const [x, y] of [[0.1, -0.2], [0.128, -0.238], [0.156, -0.276]] as [number, number][]) k.add(revolve([[0.0105, 0], [0.009, 0.01], [0, 0.0105]], k.seg(12, 6)).rotateX(PI / 2).translate(x, y, 0.0205), GOLD);
      // Slung low and tilted: the V hangs past the hip, the head over the other shoulder.
      const flat: [number, number, number][] = [];
      for (let i = 0; i <= 10; i++) flat.push([0, i * 0.041, 0.0105], [0, -i * 0.011, 0.0205], [0.02 + i * 0.015, -0.12 - i * 0.02, 0.0205], [-0.02 - i * 0.015, -0.12 - i * 0.02, 0.0205]);
      const m = lean(f, -0.115, 1.13, 0.75, flat, 0.92, 0.04);
      k.xf(m0, m);
      // The strap goes from the neck to the heel.
      sling(k, { x: 0.094, to: [at(m, 0.31, -0.006), at(m, 0.09, -0.008)], w: 0.03, surf: WEB, clip: GOLD_DARK });
    },
  },

  // Royal Cape — velvet in deep purple, ermine collar + hem, gold piping.
  'back.cape.royal': {
    build(k) {
      const ermine = surf(0xf4f1ea, 0.9, 0.02);
      mantle(k, { cloth: ermine, lining: paint(0x4b1a78, 0.78, 0.05), trim: GOLD, clasp: GOLD, spots: surf(0x121214, 0.8, 0) });
    },
    cape: cape({
      width: 0.32,
      hemWidth: 0.56,
      length: 0.745,
      bands: [
        [0, paint(0x4b1a78, 0.78, 0.05)],
        [0.86, GOLD],
        [0.885, surf(0xf4f1ea, 0.9, 0.02)],
      ],
      edge: { s: GOLD, w: 0.05 },
    }),
  },

  // Angel Wings — three rows of white feathers on a gilded arm, set in a gold mount
  // with a light at its heart.
  'back.wings.angel': {
    build(k) {
      const f = k.form;
      const z = behind(f, 0.075, 1.25, 1.42) + 0.012;
      const dz = z - 0.2;
      const m0 = k.mark();
      const feather = surf(0xf6f2ea, 0.62, 0.02, { e: 0.16 });
      const featherB = surf(0xe4ddcf, 0.64, 0.02, { e: 0.1 });
      const quill = surf(0xcdbf9f, 0.5, 0.05, { e: 0.08 });
      const arm = new THREE.CatmullRomCurve3(
        [new THREE.Vector3(0.045, 1.355, 0.214 + dz), new THREE.Vector3(0.165, 1.515, 0.25 + dz), new THREE.Vector3(0.3, 1.625, 0.29 + dz), new THREE.Vector3(0.43, 1.605, 0.31 + dz)],
        false,
        'centripetal',
      );
      const line = arm.getPoints(k.fine ? 16 : 5);
      k.add(sweep(line.map((p) => p.toArray()), (t) => 0.025 - 0.012 * t, k.fine ? 9 : 5), feather);
      k.add(sweep(line.map((p) => [p.x, p.y + 0.013, p.z + 0.013] as V3), (t) => 0.007 - 0.003 * t, k.fine ? 6 : 3), GOLD);
      // A broad feather: rounded tip, raised quill, bent a little to the tip.
      const side = new THREE.Vector3();
      const addFeather = (root: THREE.Vector3, dir: THREE.Vector3, L: number, w: number, lift: number, s: Surf) => {
        side.set(-dir.y, dir.x, 0).normalize();
        const p = (t: number, sw: number, h: number): V3 => {
          const q = root.clone().addScaledVector(dir, L * t).addScaledVector(side, sw - 0.02 * t * t * L);
          return [q.x, q.y, q.z + lift + h + 0.014 * t * t];
        };
        if (!k.fine) {
          k.add(hull([p(0, -w * 0.5, 0), p(0, w * 0.5, 0), p(0.55, -w, 0), p(0.55, w, 0), p(0.88, -w * 0.7, 0), p(0.88, w * 0.7, 0), p(1, 0, 0), p(0.5, 0, 0.006)]), s);
          return;
        }
        const W = (t: number) => w * (0.45 + 0.75 * Math.sin(Math.min(1, t * 1.25) * PI * 0.5)) * Math.sqrt(Math.max(0, 1 - t ** 5)) * 0.92;
        k.addPlate(plate((u, v) => { const e = u * 2 - 1; return p(v, e * W(v), 0.0055 * (1 - Math.abs(e)) - 0.0035 * Math.abs(e) * v); }, 4, 6), s);
        k.add(sweep([0, 0.45, 0.94].map((t) => p(t, 0, 0.0062)), (t) => 0.0022 * (1 - 0.7 * t), 3, { caps: false }), quill);
      };
      // Primaries (long, outer) → secondaries (shorter, inner), overlapping.
      const n = k.low ? 7 : k.fine ? 12 : 9;
      for (let i = 0; i < n; i++) {
        const t = 0.12 + (0.88 * i) / (n - 1);
        const a = 0.05 + 0.75 * t * t;
        addFeather(arm.getPoint(t), new THREE.Vector3(Math.sin(a), -Math.cos(a), 0), 0.2 + 0.24 * Math.sin(Math.min(1, t * 1.15) * PI * 0.6), 0.034, 0.002 + i * 0.0018, i % 2 ? featherB : feather);
      }
      // Coverts: a middle row, then short ones over the arm.
      if (k.fine) for (let i = 0; i < 9; i++) {
        const t = 0.13 + (0.84 * i) / 8;
        addFeather(arm.getPoint(t), new THREE.Vector3(0.14 + 0.5 * t, -1, 0).normalize(), 0.15, 0.029, 0.02 + i * 0.0008, i % 2 ? feather : featherB);
      }
      const nc = k.low ? 4 : k.fine ? 9 : 6;
      for (let i = 0; i < nc; i++) {
        const t = 0.12 + (0.84 * i) / (nc - 1);
        addFeather(arm.getPoint(t), new THREE.Vector3(0.25 + 0.4 * t, -1, 0).normalize(), k.fine ? 0.082 : 0.1, 0.027, 0.029, feather);
      }
      foldWing(k, m0, [0.045, 1.355, 0.214 + dz], 0.6, 0.87, 0.35, 0.6);
      // The joint in its gold cup.
      k.add(ball(0.045, 1.355, z + 0.014, 0.0235, k.fine ? 2 : 0), feather);
      k.add(revolve(k.fine ? [[0.034, -0.012], [0.034, 0], [0.028, 0.006], [0.021, 0.004]] : [[0.034, -0.012], [0.03, 0.005], [0.021, 0.004]], k.seg(20, 8)).rotateX(PI / 2).translate(0.045, 1.355, z + 0.006), GOLD);
      k.mirrorFrom(m0);
      const gilt = surf(0xe2b04a, 0.42, 0.55);
      k.add(backPlate(f, 0.072, 1.3, 1.41, z, 0.95), GOLD_DARK);
      // A sunburst round the light.
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * PI * 2;
        const long = i % 5 === 0;
        k.add(hull([[-0.006, 0.012, 0], [0.006, 0.012, 0], [0, long ? 0.072 : i % 2 ? 0.05 : 0.043, 0], [0, 0.018, 0.0065]]).rotateZ(a).translate(0, 1.355, z), gilt);
      }
      k.add(octa(0, 1.355, z + 0.006, 0.016, 1.35), hardLight(0xfff4d6, 1.8));
      if (k.fine) k.add(new THREE.TorusGeometry(0.0215, 0.0026, 5, 4).scale(0.8, 1.15, 1).translate(0, 1.355, z + 0.005), gilt);
      harness(k, { top: 1.4, foot: 1.27, w: 0.022, surf: WEB, clip: GOLD_DARK });
    },
  },

  // Hardlight Wings (Relic) — a projector pack on the back; two steel arms carry
  // five emitters a side and each throws a blade of light, in your colour.
  'back.wings.energy': {
    build(k) {
      const f = k.form;
      const face = Math.max(f.back(0, 1.4), f.back(0, 1.3), f.back(0.06, 1.35)) + 0.016;
      const dz = face - 0.236;
      const steel = surf(0x4a5262, 0.32, 0.85);
      k.add(backPlate(f, 0.074, 1.262, 1.428, face), GUNMETAL);
      k.add(cbox(0, 1.35, face + 0.006, 0.1, 0.124, 0.02, 0.008), steel);
      k.add(cbox(0, 1.35, face + 0.0165, 0.066, 0.088, 0.004, 0.0015), hardLight(0xffffff, 1.6, 1));
      for (const y of [1.318, 1.35, 1.382]) k.add(cbox(0, y, face + 0.0185, 0.07, 0.005, 0.004, 0.001), GUNMETAL);
      const m0 = k.mark();
      const angles = [0.95, 1.2, 1.45, 1.7, 1.95];
      const lens = [0.5, 0.46, 0.4, 0.33, 0.25];
      const root = (i: number): V3 => [0.105 + i * 0.012, 1.445 - i * 0.031, 0.25 + dz + i * 0.004];
      // The arm all five sit on, and the bracket that carries it.
      k.add(sweep([[0.096, 1.468, 0.247 + dz], root(0), root(2), root(4), [0.154, 1.302, 0.264 + dz]], 0.0125, k.seg(7, 4), { sy: 0.8, up: [0, 0, 1], smooth: k.fine ? 2 : 0 }), steel);
      const slab = (z: number): V3[] => [[0.03, 1.412, z - 0.006], [0.03, 1.292, z - 0.006], [root(0)[0], root(0)[1] - 0.004, z], [root(4)[0], root(4)[1] + 0.004, z + 0.012]];
      k.add(hull([...slab(0.24 + dz), ...slab(0.254 + dz)]), GUNMETAL);
      k.add(sweep([[0.056, 1.352, 0.2545 + dz], [0.09, 1.366, 0.2565 + dz], [0.112, 1.392, 0.258 + dz]], 0.0032, k.fine ? 4 : 3, { up: [0, 0, 1], smooth: k.fine ? 2 : 0 }), hardLight(0xffffff, 2.2, 1));
      angles.forEach((a, i) => {
        const base = new THREE.Vector3(...root(i));
        const dir = new THREE.Vector3(Math.sin(a), Math.cos(a) + 0.25, 0.1).normalize();
        const side = new THREE.Vector3(-dir.y, dir.x, 0).normalize();
        const p = (d: number): V3 => base.clone().addScaledVector(dir, d).toArray();
        // The emitter: a stub with a lit mouth.
        if (k.fine) {
          k.add(cyl(p(-0.004), p(0.034), 0.0125, 0.0185, 8), GUNMETAL);
          k.add(cyl(p(0.034), p(0.039), 0.0195, 0.0195, 8), hardLight(0xffffff, 2.2, 1));
        } else k.add(cyl(p(0), p(0.038), 0.0125, 0.0185, 5, true), GUNMETAL);
        const L = lens[i];
        const pt = (t: number, s: number, z: number): V3 => {
          const w = s * (0.016 + 0.034 * Math.min(1, t * 6) - 0.036 * t);
          const q = base.clone().addScaledVector(dir, 0.036 + L * t).addScaledVector(side, w);
          return [q.x, q.y, q.z + z];
        };
        // The blade: a thin ridge of light, brightest along its edge.
        k.add(hull([pt(0, -1, 0), pt(0, 1, 0), pt(0.17, -1, 0), pt(0.17, 1, 0), pt(0.6, 1, 0), pt(1, -0.2, 0), pt(0.1, 0, 0.0045), pt(0.1, 0, -0.0045), pt(0.75, 0.1, 0.002), pt(0.75, 0.1, -0.002)]), hardLight(0xffffff, 1.1, 1));
        k.add(sweep([pt(0, 1, 0), pt(0.17, 1, 0), pt(0.6, 1, 0), pt(1, -0.2, 0)], 0.0034, k.fine ? 4 : 3), hardLight(0xffffff, 2.4, 1));
      });
      foldWing(k, m0, [0.03, 1.39, 0.24 + dz], 0.72, 0.85, 0.4, 0.8);
      k.mirrorFrom(m0);
      harness(k, { top: 1.41, foot: 1.28, w: 0.022, surf: WEB, clip: hardLight(0xffffff, 1.2, 1) });
    },
  },

  // Sovereign Mantle (staff) — a white-and-gold cloak and a hard-light halo
  // ring turning behind the shoulders.
  'back.sovereign': {
    build(k) {
      mantle(k, { cloth: surf(0xf6f3ec, 0.4, 0.1), lining: GOLD_DARK, trim: GOLD, clasp: hardLight(0xfff4d6, 2.2) });
    },
    cape: cape({
      width: 0.3,
      hemWidth: 0.52,
      length: 0.745,
      bands: [
        [0, paint(0xf6f3ec, 0.55, 0.05)],
        [0.9, GOLD],
        [0.94, hardLight(0xfff1c8, 1.4)],
      ],
      edge: { s: GOLD, w: 0.06 },
    }),
    subs: [
      {
        pivot: ringAt,
        anim: { kind: 'spin', axis: [0, 0, 1], rate: 0.35, clear: 0.18 },
        build(k) {
          const c = ringAt(k.form);
          const seg = k.seg(40, 24);
          const ring = revolve([[0.132, -0.005], [0.148, -0.005], [0.148, 0.005], [0.132, 0.005], [0.132, -0.005]], seg);
          ring.rotateX(PI / 2);
          ring.translate(c[0], c[1], c[2]);
          k.add(ring, hardLight(0xffe7a8, 1.6));
          const inner = revolve([[0.118, 0], [0.124, 0]], seg);
          inner.rotateX(PI / 2);
          inner.translate(c[0], c[1], c[2] + 0.002);
          k.add(inner, hardLight(0xffffff, 2.4));
          const n = 12;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * PI * 2;
            const long = i % 2 === 0;
            const g = octa(0, 0, 0, 0.007, long ? 3.0 : 1.8);
            g.rotateZ(-a);
            const r = 0.148 + (long ? 0.02 : 0.012);
            g.translate(c[0] + Math.sin(a) * r, c[1] + Math.cos(a) * r, c[2]);
            k.add(g, hardLight(long ? 0xffffff : 0xffd98a, 2.2));
          }
        },
      },
    ],
  },
};
