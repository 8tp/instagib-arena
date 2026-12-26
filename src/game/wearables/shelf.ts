import * as THREE from 'three';
import { pressOf, type Form } from './form';
import { DARK, GOLD, GOLD_DARK, HELM_Z0, STEEL, accent, aim, ball, cbox, cyl, faceOut, glow, hull, octa, paint, plate, revolve, surf, sweep, type Kit, type Surf, type V3 } from './kit';
import { Wall, arch, circletAt, roll, spot as dot, sweatband, type Profile } from './hatkit';
import { WEEK_HATS } from './shelf-week';
import type { WearSpec } from './spec';
import { backPlate, behind, harness, spot, temple } from './straps';

// Wearables of the Top Shelf (src/game/top-shelf.ts): earned first, then bought. Merged
// into HAT_SPECS / FACE_SPECS / BACK_SPECS. Same kit, same limits as all the others.

const PI = Math.PI;
const TAU = PI * 2;
const BRASS = surf(0xe7b04c, 0.3, 0.72, { e: 0.05 });
const BRASS_DARK = surf(0x9a6a24, 0.4, 0.7);

// ── Beehive ──────────────────────────────────────────────────────────────────
const HIVE = { y0: 1.69, R: 0.166, H: 0.202, coils: 7 } as const;
const hiveAt = (t: number): [number, number] => {
  // A skep: nearly straight at the foot, round at the top.
  const a = (t * PI) / 2;
  return [HIVE.R * Math.cos(a) ** 0.62, HIVE.y0 + HIVE.H * Math.sin(a) ** 1.12];
};

function bee(k: Kit, at: V3, turn: number, tilt: number, s = 1): void {
  const m = k.mark();
  const yellow = surf(0xffc21a, 0.55, 0, { e: 0.12 });
  const black = surf(0x17120c, 0.6, 0);
  // Along z: head in front (−z).
  const seg = k.seg(10, 5);
  const part = (prof: Profile, c: Surf) => k.add(revolve(prof, seg).rotateX(-PI / 2), c);
  part([[0, 0.0165], [0.0062, 0.014], [0.0066, 0.0105]], black);
  part([[0.0066, 0.0105], [0.0105, 0.0055], [0.0113, 0.002]], yellow);
  part([[0.0113, 0.002], [0.0115, -0.003]], black);
  part([[0.0115, -0.003], [0.0108, -0.008]], yellow);
  part([[0.0108, -0.008], [0.0088, -0.0125]], black);
  part(k.low ? [[0.0088, -0.0125], [0, -0.0205]] : [[0.0088, -0.0125], [0.004, -0.0175], [0, -0.0215]], yellow);
  const wing = surf(0xf4fbff, 0.2, 0, { e: 0.35 });
  for (const side of [1, -1]) k.add(new THREE.CircleGeometry(0.0125, k.low ? 5 : 8).scale(0.62, 1, 1).translate(0, 0.0115, 0).rotateZ(-side * 0.85).rotateY(side * 0.5).translate(side * 0.003, 0.009, -0.002), wing);
  k.xf(m, new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, turn, 0, 'YXZ')), new THREE.Vector3(s, s, s)));
}
// Bees on their way round the hive: [angle, height, how far out].
const swarm = (list: readonly (readonly [number, number, number])[], rate: number) => ({
  pivot: [0, HIVE.y0 + 0.1, HELM_Z0] as V3,
  anim: { kind: 'spin', axis: [0, 1, 0] as V3, rate, move: rate * 0.25 } as const,
  build(k: Kit) {
    // They fly head first, whichever way the ring turns.
    for (const [a, y, r] of list) bee(k, [r * Math.sin(a), y, HELM_Z0 + r * Math.cos(a)], a + (rate > 0 ? -PI / 2 : PI / 2), 0.12, 1.22);
  },
});

// ── Laurels ──────────────────────────────────────────────────────────────────
// A leaf along +y, folded along its rib and curled back at the tip.
function leaf(k: Kit, len: number, wide: number, fold: number): THREE.BufferGeometry {
  const rows = k.fine ? 6 : k.low ? 2 : 3;
  return plate(
    (u, v) => {
      const w = wide * Math.sin(PI * Math.min(1, 0.06 + u * 0.94)) ** 0.8 * (1 - 0.25 * u);
      const s = v * 2 - 1;
      return [s * w, u * len, fold * Math.abs(s) * w + 0.16 * len * u * u];
    },
    rows,
    2,
  ).top;
}

// ── First Wave Hat ───────────────────────────────────────────────────────────
// One printed sheet rolled into a cone. It was rolled a little askew, so the stripes
// climb round it and miss each other at the seam.
const YELLOW = surf(0xffc928, 0.72, 0);
const PURPLE = surf(0x6b2fa8, 0.72, 0);
const PAPER = surf(0xf6ecd8, 0.85, 0);
const CONE = { y0: 1.7, r: 0.1475, tip: 1.884, bands: 5, climb: 1.62, seam: PI - 0.95 } as const;
// On a broad flat head it is a small hat that stands on top: bent over all of that it
// would be a plate.
const PERCH = { ...CONE, y0: 1.798, r: 0.098, tip: 1.887 } as const;
const perched = (f: Form) => f.face.top.top > 1.82;
const dent: (v: THREE.Vector3) => void = (v) => {
  // Somebody sat on it once.
  const a = Math.atan2(v.x, v.z - HELM_Z0);
  const d = Math.atan2(Math.sin(a - 2.35), Math.cos(a - 2.35));
  const q = 1 - 0.1 * Math.exp(-((d / 0.42) ** 2) - ((v.y - 1.782) / 0.024) ** 2);
  v.x *= q;
  v.z = HELM_Z0 + (v.z - HELM_Z0) * q;
};
// A strip round a wall between two heights, without the triangles that have no area.
function between(n: number, lo: (i: number) => V3, hi: (i: number) => V3): THREE.BufferGeometry | null {
  const pos: number[] = [];
  const far = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 1e-5;
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [lo(i), lo(i + 1), hi(i + 1), hi(i)];
    if (far(b, c)) pos.push(...a, ...b, ...c);
    if (far(a, d)) pos.push(...a, ...c, ...d);
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

export const SHELF_HATS: Record<string, WearSpec> = {
  ...WEEK_HATS,
  // First Wave Hat: for who was here before 2.0. Yellow and purple paper, a staple, a
  // tuft of cut strips and a rubber band under the chin.
  'hat.firstwave': {
    seat: 'top',
    press: (f) => pressOf(f, perched(f) ? 'top' : 'on'),
    build(k) {
      const f = k.form;
      const small = perched(f);
      const { y0, r, tip, bands, climb, seam } = small ? PERCH : CONE;
      const wall = new Wall([[r + 0.006, y0 - 0.0125], [r, y0], ...Array.from({ length: k.fine ? 10 : 3 }, (_, i): [number, number] => { const t = (i + 1) / (k.fine ? 10 : 3); return [r + (0.007 - r) * t, y0 + (tip - y0) * t]; })], { warp: dent });
      const n = k.fine ? 90 : k.seg(30, 14);
      const over = 0.24; // the sheet goes round once and a bit
      const phi = (i: number) => seam + ((TAU + over) * i) / n;
      const lift = (i: number) => 0.0022 * Math.min(1, Math.max(0, ((TAU + over) * i) / n - TAU + 0.12) / 0.12);
      const off = (a: number, c: number) => Math.abs(Math.atan2(Math.sin(a - c), Math.cos(a - c)));
      // The edge has lost a few bits.
      const bit = (i: number) => (k.fine ? 0.045 * Math.max(0, 1 - off(phi(i), PI + 0.5) / 0.09) + 0.028 * Math.max(0, 1 - off(phi(i), 1.1) / 0.08) + 0.03 * Math.max(0, 1 - off(phi(i), -1.4) / 0.08) : 0);
      const top = k.fine ? 5 : 1;
      for (let b = -Math.ceil(climb) - 1; b < bands; b++) {
        const h = (i: number, v: number) => Math.min(1, Math.max(bit(i), (b + v + (climb * i) / n) / bands));
        for (let j = 0; j < top; j++) k.add(between(n, (i) => wall.at(phi(i), h(i, j / top) * wall.len, lift(i)), (i) => wall.at(phi(i), h(i, (j + 1) / top) * wall.len, lift(i))), b & 1 ? PURPLE : YELLOW);
      }
      // Where the print has rubbed off, and the white of the inside.
      if (!k.low) {
        const worn = (i: number) => bit(i) + 0.016 + 0.009 * Math.sin(i * 1.7) * Math.sin(i * 0.61 + 1) + 0.012 * Math.max(0, 1 - off(phi(i), PI + 0.5) / 0.3);
        k.add(between(n, (i) => wall.at(phi(i), bit(i) * wall.len, lift(i) + 0.0006), (i) => wall.at(phi(i), worn(i) * wall.len, lift(i) + 0.0006)), PAPER);
      }
      k.add(new Wall([[r - 0.03, y0 - 0.006], [r + 0.0055, y0 - 0.0115]]).mesh(k.seg(36, 14)), PAPER);
      if (!k.low) k.add(new Wall([[r + 0.0035, y0 - 0.0115], [r - 0.003, y0 + 0.001], [r * 0.45, y0 + (tip - y0) * 0.54]], { warp: dent }).mesh(k.seg(36, 14)), PAPER);
      // The cut edge of the sheet, two staples, and one corner that will not lie down.
      const end = seam + over;
      k.add(wall.seam(end, 0.002, wall.len * 0.97, 0.0011, k.fine ? 10 : 3, { lift: 0.0022 }), PAPER);
      if (k.fine) {
        for (const v of [0.03, 0.105]) k.add(wall.lay(cbox(0, 0, 0, 0.0015, 0.013, 0.0016, 0.0005), end - 0.07, v, 0.0034), STEEL);
        const [p, q, s] = [wall.at(end, 0.001, 0.0024), wall.at(end - 0.15, 0.001, 0.0024), wall.at(end, 0.03, 0.0024)];
        const curl = wall.at(end - 0.11, 0.021, 0.0135);
        k.add(plate((u, v) => [0, 1, 2].map((i) => { const a = q[i] + (s[i] - q[i]) * u; return a + (curl[i] - a) * v; }) as unknown as V3, 1, 2).top, PAPER);
        k.add(sweep([p, wall.at(end - 0.075, 0.001, 0.0024), q], 0.0007, 3), PAPER);
      }
      // The tuft: strips of the same paper, cut with scissors.
      const T: V3 = [0, tip - 0.003, HELM_Z0];
      const m0 = k.mark();
      const strips = k.fine ? 26 : k.low ? 8 : 13;
      for (let i = 0; i < strips; i++) {
        const a = i * 2.39996;
        const inner = i / strips;
        const len = 0.056 - 0.026 * inner + 0.005 * Math.sin(i * 5.1);
        const rise = 0.0195 + 0.0165 * inner - 0.003 * Math.abs(Math.sin(i * 3.3));
        const w = (k.low ? 0.0058 : 0.0044) * (1 - 0.2 * inner);
        const tw = 0.5 * Math.sin(i * 7.7);
        k.add(plate((t, v) => {
          const [o, y] = [0.004 + len * t, rise * (1 - (1 - 1.55 * t) ** 2)];
          const x = (v * 2 - 1) * w * (0.55 + 0.45 * Math.min(1, t * 3));
          return [T[0] + o * Math.sin(a) + x * Math.cos(a), T[1] + y + x * tw * t, T[2] + o * Math.cos(a) - x * Math.sin(a)];
        }, k.fine ? 6 : k.low ? 2 : 3, 1).top, i % 5 === 2 ? PAPER : i & 1 ? PURPLE : YELLOW);
      }
      if (small) k.pin(0, null);
      else k.pin(m0, T);
      // A thin rubber band, from hole to hole under this robot's own chin.
      const m1 = (k.band = k.mark());
      const a0 = PI / 2 + 0.2;
      const eye = wall.at(a0, 0.016, 0.0005);
      const hole = small ? eye : k.on(eye, 'on');
      const foot = Math.min(f.face.chin, f.face.jaw) - 0.0015;
      const steps = (k.fine ? 9 : k.low ? 3 : 5) + (small ? 2 : 0);
      const side = Array.from({ length: steps + 1 }, (_, i): V3 => {
        const t = i / steps;
        const y = hole[1] + (foot + 0.006 - hole[1]) * (small ? t ** 1.6 : t);
        const p = f.at(a0 + 0.2 * t, y, small ? 0.0035 : 0.002);
        return t ? [p[0], y, p[2]] : hole;
      });
      const last = side[steps];
      const under: V3 = [last[0] * 0.5, foot - 0.002, last[2] + 0.004];
      const half = [...side, under];
      k.add(sweep([...half, [0, foot - 0.003, last[2] + 0.005], ...half.map(([x, y, z]): V3 => [-x, y, z]).reverse()], 0.0017, k.fine ? 5 : 3, { caps: false, up: [0, 0, 1] }), surf(0xe9d6ba, 0.6, 0));
      if (k.fine) for (const s of [1, -1]) k.add(ball(s * hole[0], hole[1], hole[2], 0.0034, 1), surf(0xe9d6ba, 0.6, 0));
      k.pin(m1, null);
    },
  },

  // Beehive: a skep of coiled straw with a door, honey down one side, and tenants.
  'hat.beehive': {
    build(k) {
      const n = HIVE.coils;
      const seg = k.fine ? 56 : k.seg(30, 15);
      const straw = [surf(0xe3b353, 0.85, 0), surf(0xd39c3c, 0.88, 0)];
      const prof: Profile = Array.from({ length: n + 1 }, (_, i) => hiveAt(i / n));
      const wall = new Wall(prof);
      // One roll of straw above the other, each stitched to the last.
      for (let i = 0; i < n; i++) {
        const [r0, y0] = prof[i];
        const [r1, y1] = prof[i + 1];
        const [dr, dy] = [r1 - r0, y1 - y0];
        const l = Math.hypot(dr, dy);
        const puff = l * 0.36;
        const steps = k.fine ? [0, 0.12, 0.32, 0.5, 0.68, 0.88, 1] : [0, 0.5, 1];
        const row = steps.map((t): [number, number] => {
          const b = puff * Math.sin(PI * t) ** 0.7;
          return [Math.max(0, r0 + dr * t + (dy / l) * b), y0 + dy * t - (dr / l) * b];
        });
        k.add(new Wall(row).mesh(seg), straw[i % 2]);
        if (k.fine) {
          const m = Math.max(5, Math.round(26 * (r0 / HIVE.R) ** 1.1));
          const band = surf(0x8a5a22, 0.8, 0);
          const w = new Wall(row);
          for (let j = 0; j < m; j++) k.add(w.lay(new THREE.PlaneGeometry(0.0034, w.len * 0.98, 1, 5).translate(0, w.len / 2, 0), ((j + (i % 2) * 0.5) / m) * TAU, 0, 0.0009), band);
        }
      }
      // The rim, and the loop it is lifted by.
      k.add(new Wall(roll(HIVE.R - 0.004, HIVE.y0 + 0.002, k.fine ? 0.0075 : 0.007, k.fine)).mesh(seg), surf(0xb98230, 0.85, 0));
      // Closed underneath, as far as the head.
      k.add(new Wall([[HIVE.R - 0.03, HIVE.y0 + 0.003], [HIVE.R - 0.004, HIVE.y0 - 0.002]]).mesh(seg), surf(0x8a5a22, 0.9, 0));
      const top = HIVE.y0 + HIVE.H;
      const m0 = k.mark();
      k.add(sweep(Array.from({ length: k.fine ? 11 : 5 }, (_, i, ): V3 => { const a = (i / (k.fine ? 10 : 4)) * PI; return [0.021 * Math.cos(a), top - 0.003 + 0.017 * Math.sin(a), HELM_Z0]; }), 0.0052, k.fine ? 7 : 4, { caps: false, up: [0, 0, 1] }), straw[1]);
      k.pin(m0, [0, top, HELM_Z0]);
      // The door over the brow, with a sill to land on.
      const door = wall.v(HIVE.y0 + 0.06);
      const m1 = k.mark();
      k.add(wall.lay(dot(0.027, k.seg(20, 9)).scale(1, 1.12, 1), PI, door, 0.0158), surf(0xf0cf86, 0.7, 0));
      k.add(wall.lay(dot(0.02, k.seg(18, 8)).scale(1, 1.14, 1), PI, door, 0.0168), surf(0x1c1108, 0.95, 0));
      if (k.fine) k.add(wall.lay(new THREE.TorusGeometry(0.0235, 0.0032, 6, 26).scale(1, 1.12, 1), PI, door, 0.0162), surf(0xa66f2a, 0.7, 0));
      const sill = wall.at(PI, door - 0.026, 0.006);
      k.add(cbox(sill[0], sill[1], sill[2] - 0.011, 0.05, 0.0055, 0.034, 0.0018), surf(0xa0672c, 0.7, 0));
      k.pin(m1, sill);
      // Honey: out over the top coil and down on the left.
      const honey = { c: 0xf07a00, r: 0.06, m: 0, e: 0.22 } as Surf;
      const drips: [number, number, number][] = k.low ? [[2.2, 0.075, 0.014], [2.75, 0.125, 0.0145]] : [[1.62, 0.05, 0.0105], [2.02, 0.098, 0.0135], [2.42, 0.066, 0.0125], [2.78, 0.138, 0.0145], [3.12, 0.05, 0.0115]];
      for (const [phi, len, r] of drips) {
        const steps = k.fine ? 12 : 4;
        const from = wall.len - 0.052;
        const pts = Array.from({ length: steps + 1 }, (_, i) => wall.at(phi, from - (len * i) / steps, 0.0125 + (k.fine ? 0.0035 * Math.abs(Math.sin(((from - (len * i) / steps) / wall.len) * PI * n)) : 0.002)));
        k.add(sweep(pts, (t) => r * (0.72 + 0.38 * t ** 5), k.fine ? 8 : 4, { sy: 0.5, up: [Math.sin(phi), 0.3, Math.cos(phi)] }), honey);
        const end = pts[steps];
        k.add(ball(end[0], end[1] - 0.001, end[2], r * 1.05, k.fine ? 2 : 0, 1.15), honey);
      }
      const pool = plate((u, v) => { const phi = 1.4 + u * 1.95; return wall.at(phi, wall.len - 0.072 + v * 0.066 - 0.006 * Math.sin(u * PI * 3) * (1 - v), 0.0185); }, k.fine ? 18 : 6, k.fine ? 3 : 1);
      k.add(pool.top, honey);
      // One has sat down.
      if (!k.low) {
        const p = wall.at(PI + 0.62, wall.v(HIVE.y0 + 0.095), 0.0165);
        const m2 = k.mark();
        bee(k, [0, 0, 0], 0, 0, 1.25);
        k.xf(m2, new THREE.Matrix4().makeRotationX(PI / 2 - 0.25));
        k.xf(m2, new THREE.Matrix4().makeRotationY(0.62).setPosition(p[0], p[1], p[2]));
        k.pin(m2, p);
      }
      if (k.fine) k.add(sweatband(k.seg(36)), surf(0x7a5426, 0.8, 0));
    },
    subs: [swarm([[0.4, HIVE.y0 + 0.125, 0.19], [2.7, HIVE.y0 + 0.07, 0.205]], 1.25), swarm([[1.6, HIVE.y0 + 0.165, 0.168], [4.6, HIVE.y0 + 0.045, 0.21]], -0.85)],
  },

  // Laurels: two gilded branches tied behind with a ribbon in your color.
  'hat.laurels': {
    seat: 'top',
    fitted: true,
    keepCrest: true,
    build(k) {
      const f = k.form;
      const y0 = f.face.brow > 1.74 ? 0.001 : 0.0135;
      const on = (a: number, up: number, off: number): V3 => circletAt(f, a, y0 + up, off);
      const shine = surf(0xffcb52, 0.26, 0.72, { e: 0.07 });
      const deep = surf(0xc98f2a, 0.32, 0.72, { e: 0.04 });
      const pairs = k.fine ? 12 : k.low ? 8 : 10;
      const m0 = k.mark();
      const [a0, a1] = [0.16, PI - 0.2]; // from the knot behind to beside the brow
      const twig = Array.from({ length: k.fine ? 25 : 9 }, (_, i) => on(a0 + ((a1 - a0) * i) / (k.fine ? 24 : 8), 0.012, 0.0032));
      k.add(sweep(twig, (t) => 0.0036 * (1 - 0.55 * t), k.fine ? 6 : 3, { up: [0, 1, 0] }), deep);
      const T = new THREE.Vector3();
      const N = new THREE.Vector3();
      const U = new THREE.Vector3();
      const put = (a: number, up: number, off: number, lean: number, lift: number, len: number, wide: number, s: Surf) => {
        const p = new THREE.Vector3(...on(a, up, off));
        const q = new THREE.Vector3(...on(a + 0.04, up, off));
        T.subVectors(q, p).normalize();
        N.set(p.x, 0, p.z - HELM_Z0).normalize();
        U.crossVectors(N, T).normalize();
        if (U.y < 0) U.negate();
        // Along the branch, away from it, and a little off the head.
        const y = T.clone().multiplyScalar(Math.cos(lean)).addScaledVector(U, Math.sin(lean)).multiplyScalar(Math.cos(lift)).addScaledVector(N, Math.sin(lift)).normalize();
        const x = new THREE.Vector3().crossVectors(y, N).normalize();
        const z = new THREE.Vector3().crossVectors(x, y).normalize();
        if (z.dot(N) < 0) { z.negate(); x.negate(); }
        k.add(leaf(k, len, wide, 0.55).applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition(p)), s);
      };
      for (let i = 0; i < pairs; i++) {
        const t = i / (pairs - 1);
        const a = a0 + 0.08 + (a1 - a0 - 0.1) * t;
        const s = 1 - 0.3 * Math.abs(t - 0.45) ** 1.5 - 0.12 * t;
        put(a, 0.013, 0.004, 0.72, 0.24, 0.07 * s, 0.0165 * s, shine);
        put(a + 0.035, 0.0115, 0.0045, -0.2, 0.26, 0.056 * s, 0.0145 * s, i % 2 ? shine : deep);
        if (!k.low) put(a + 0.02, 0.0125, 0.0065, 0.3, 0.5, 0.056 * s, 0.0142 * s, i % 2 ? deep : shine);
        if (k.fine && i % 2 === 0) {
          const p = on(a + 0.055, 0.021, 0.0095);
          k.add(ball(p[0], p[1], p[2], 0.0052, 1), surf(0xd8283a, 0.25, 0.1, { e: 0.08 }));
        }
      }
      put(a1 - 0.02, 0.012, 0.004, 0.2, 0.16, 0.05, 0.0125, shine);
      k.mirrorFrom(m0);
      // The ribbon: a knot, two loops, two tails down the back of the head.
      const cloth = accent(0xffffff, 0.5, 0.05);
      const c = on(0, 0.012, 0.0085);
      k.add(cbox(c[0], c[1], c[2], 0.014, 0.0155, 0.011, 0.003), cloth);
      const m1 = k.mark();
      const loop = k.fine ? 10 : 5;
      k.add(plate((u, v) => { const t = u * TAU; const r = 0.5 - 0.5 * Math.cos(t); return [0.005 + 0.036 * r, c[1] + (v - 0.5) * (0.012 + 0.006 * r) + 0.006 * r, c[2] + 0.002 + 0.0085 * Math.sin(t)] as V3; }, loop, 1).top, cloth);
      k.add(plate((u, v) => { const y = c[1] - 0.006 - 0.072 * u; const x = 0.003 + 0.02 * u + (v - 0.5) * 0.0135; const z = Math.max(f.at(x / 0.16, y, 0.003)[2], c[2] - 0.004 - 0.012 * u) + 0.004 * Math.sin(u * 5); const cut = u > 0.99 ? 0.007 * Math.abs(v - 0.5) * 2 : 0; return [x, y - cut, z] as V3; }, k.fine ? 9 : 4, 2).top, cloth);
      k.mirrorFrom(m1);
    },
  },
};

export const SHELF_FACES: Record<string, WearSpec> = {
  // Incognito: the oldest disguise there is. Glasses, eyebrows, a nose, a moustache.
  'face.incognito': {
    tucks: true,
    build(k) {
      const f = k.form;
      const [ex, eye] = f.face.eye;
      const w = Math.min(0.037, ex - 0.011);
      const ey = Math.min(eye, Math.min(k.brim(ex), k.brim(ex + w), k.brim(Math.max(0, ex - w))) - w - 0.0185);
      const M = spot(f, ex, ey, 0.013, 0.6);
      const black = surf(0x16171b, 0.22, 0.1);
      const hair = surf(0x2a1a10, 0.85, 0);
      const strand = surf(0x4c3220, 0.75, 0);
      const skin = surf(0xf0a582, 0.5, 0, { e: 0.06 });
      const on = (x: number, y: number, z = 0): V3 => new THREE.Vector3(x, y, z).applyMatrix4(M).toArray();
      const m0 = k.mark();
      // Thick round rims with a glint, no glass to speak of.
      k.add(new THREE.TorusGeometry(w, 0.0062, k.fine ? 10 : k.low ? 4 : 5, k.seg(34, 12)).applyMatrix4(M), black);
      if (k.fine) k.add(sweep(Array.from({ length: 9 }, (_, i): V3 => { const a = 2 + i * 0.09; return [w * Math.cos(a), w * Math.sin(a), 0.0058]; }), 0.0013, 4).applyMatrix4(M), glow(0xffffff, 0.9));
      temple(k, on(w * 1.12, w * 0.3, -0.001), { r: 0.0046, surf: black });
      if (k.fine) k.add(cbox(w * 1.12, w * 0.3, -0.002, 0.01, 0.013, 0.011, 0.002).applyMatrix4(M), black);
      // An eyebrow with opinions.
      const brow = (t: number, lift: number, up = 0): V3 => on(-w * 0.86 + w * 1.96 * t, w + 0.0062 + 0.0075 * Math.sin(PI * (0.15 + 0.75 * t)) - 0.004 * t + up, 0.0035 + lift);
      const bn = k.fine ? 9 : 4;
      k.add(sweep(Array.from({ length: bn + 1 }, (_, i) => brow(i / bn, 0)), (t) => 0.0084 * (1 - 0.5 * t) * Math.min(1, 0.5 + 5 * t), k.fine ? 8 : 5, { sy: 0.7, up: [0, 1, 0] }), hair);
      if (k.fine) for (let i = 0; i < 9; i++) { const t = 0.06 + i * 0.1; k.add(sweep([brow(t, 0.0052, -0.004), brow(t + 0.05, 0.0062, 0.002), brow(t + 0.13, 0.0045, 0.0055)], (u) => 0.0014 * (1 - 0.7 * u), 4), strand); }
      k.mirrorFrom(m0);
      // The nose: a bridge, a bulb and two wings, all one piece of rubber.
      const z0 = f.onFace(0, ey, 0)[2];
      const bridge = on(-w * 0.98, w * 0.12, 0.001);
      const nz = Math.min(z0, bridge[2]) - 0.004;
      k.add(sweep([[-bridge[0], bridge[1], bridge[2]], [0, bridge[1] + 0.005, nz - 0.001], bridge], 0.0048, k.fine ? 8 : 4, { smooth: k.fine ? 4 : 2 }), black);
      const tip = Math.min(f.onFace(0, ey - 0.046, 0)[2], z0) - 0.033;
      const seg = k.fine ? 18 : k.low ? 7 : 9;
      const rows: [number, number, number, number][] = [[ey + 0.004, 0.0072, 0.007, nz], [ey - 0.012, 0.0095, 0.012, nz - 0.006], [ey - 0.029, 0.0135, 0.0165, (nz + tip) / 2 - 0.002], [ey - 0.043, 0.0185, 0.0185, tip + 0.006], [ey - 0.0545, 0.0155, 0.0155, tip + 0.0075], [ey - 0.0605, 0.006, 0.0075, tip + 0.0095]];
      const use = k.low ? rows.filter((_, i) => i !== 1 && i !== 4) : rows;
      const at = (u: number, v: number): V3 => {
        const q = v * (use.length - 1);
        const i = Math.min(use.length - 2, Math.floor(q));
        const s = q - i;
        const [y, rx, rz, z] = use[i].map((x, j) => x + (use[i + 1][j] - x) * s);
        return [rx * Math.sin(u * TAU), y, z + rz * Math.cos(u * TAU)];
      };
      k.add(plate(at, seg, k.fine ? 10 : use.length - 1).top, skin);
      for (const s of [1, -1]) k.add(ball(s * 0.0155, ey - 0.0505, tip + 0.0145, 0.0096, k.fine ? 2 : k.low ? 0 : 1, 0.85), skin);
      if (k.fine) k.add(ball(0.004, ey - 0.039, tip - 0.0105, 0.0032, 1), surf(0xffd9c4, 0.3, 0, { e: 0.3 }));
      // And the brush under it.
      const m1 = k.mark();
      const my = ey - 0.071;
      const lip = (s: number, y: number, l: number): V3 => f.onFace(s, y, l) as unknown as V3;
      const line: [number, number][] = [[0, 0.002], [0.016, 0.003], [0.034, -0.002], [0.05, -0.0115], [0.057, -0.018]];
      k.add(sweep(line.map(([s, y]) => lip(s, my + y, 0.0095)), (t) => 0.0128 * (1 - 0.72 * t ** 1.6), k.fine ? 10 : 5, { smooth: k.fine ? 3 : 1, sy: 0.85, up: [0, 1, 0] }), hair);
      if (k.fine) for (let i = 0; i < 11; i++) { const s = 0.003 + i * 0.0046; const d = -0.0016 * i; k.add(sweep([lip(s, my + 0.0105 + d * 0.6, 0.0155), lip(s + 0.0025, my + d, 0.0205), lip(s + 0.0055, my - 0.0095 + d * 0.9, 0.0175)], (u) => 0.0019 * (1 - 0.6 * u), 4), i % 2 ? strand : hair); }
      k.mirrorFrom(m1);
    },
  },
};

const KEY = { y: 1.275, shaft: 0.066, bow: 0.074, r: 0.05 } as const;

export const SHELF_BACKS: Record<string, WearSpec> = {
  // Wind-up Key: a big brass key between the shoulders. It turns, and faster when you run.
  'back.windup': {
    build(k) {
      const f = k.form;
      const z = behind(f, 0.075, KEY.y - 0.075, KEY.y + 0.075) + 0.006;
      k.add(backPlate(f, 0.084, KEY.y - 0.088, KEY.y + 0.088, z, 0.94), surf(0x343a45, 0.45, 0.5));
      const seg = k.fine ? 44 : k.seg(24, 12);
      const turn = (prof: Profile, s: Surf) => k.add(revolve(prof, seg).rotateX(PI / 2).translate(0, KEY.y, z), s);
      // The escutcheon: a stepped brass rose with a ring in your color.
      turn(k.fine ? [[0.076, -0.002], [0.076, 0.004], [0.073, 0.0068], [0.059, 0.0075]] : [[0.076, -0.002], [0.075, 0.006], [0.059, 0.0075]], BRASS);
      turn([[0.059, 0.0075], [0.0565, 0.0062], [0.047, 0.0062], [0.0445, 0.0085]], accent(0xffffff, 0.35, 0.1, { e: 0.3 }));
      turn(k.fine ? [[0.0445, 0.0085], [0.04, 0.0125], [0.03, 0.0145], [0.0265, 0.021], [0.0225, 0.0225], [0.0185, 0.0225], [0.0185, 0.01]] : [[0.0445, 0.0085], [0.03, 0.0145], [0.0235, 0.0225], [0.0185, 0.0225]], BRASS);
      if (!k.low) {
        for (let i = 0; i < 4; i++) {
          const a = (i + 0.5) * (PI / 2);
          const p: V3 = [0.0668 * Math.sin(a), KEY.y + 0.0668 * Math.cos(a), z + 0.0068];
          k.add(aim(revolve([[0.0056, 0], [0.0045, 0.0026], [0, 0.0034]], k.fine ? 12 : 6), p, [0, 0, 1]), STEEL);
          if (k.fine) k.add(cbox(0, 0, 0, 0.0078, 0.0013, 0.0008, 0.0002).rotateZ(a * 1.7).translate(p[0], p[1], p[2] + 0.0034), DARK);
        }
      }
      if (k.fine) {
        // Which way, engraved: two arrows round the rose.
        for (const a0 of [0.5, 0.5 + PI]) {
          const arc = Array.from({ length: 9 }, (_, i): V3 => { const a = a0 + i * 0.12; return [0.0355 * Math.sin(a), KEY.y + 0.0355 * Math.cos(a), z + 0.0139]; });
          k.add(sweep(arc, 0.0011, 4, { caps: false }), DARK);
          const e = arc[8];
          k.add(new THREE.CircleGeometry(0.0046, 3).rotateZ(-a0 - 0.96 - PI / 2 + PI / 6 - 0.52).translate(e[0], e[1], z + 0.0148), DARK);
        }
      }
      harness(k, { top: 1.4, foot: 1.22, w: 0.026, surf: accent(0x7d838b, 0.8, 0.05), clip: BRASS });
    },
    subs: [
      {
        pivot: (f) => [0, KEY.y, behind(f, 0.075, KEY.y - 0.075, KEY.y + 0.075) + 0.012],
        anim: { kind: 'spin', axis: [0, 0, 1], rate: 0.9, move: 0.55, clear: 0.15 },
        build(k) {
          const z = behind(k.form, 0.075, KEY.y - 0.075, KEY.y + 0.075) + 0.012;
          const seg = k.seg(20, 8);
          const m0 = k.mark();
          // Drawn along +z from the plate: the stem with its collars …
          k.add(revolve(k.fine ? [[0.0135, 0], [0.0135, 0.02], [0.0175, 0.022], [0.0185, 0.0255], [0.0175, 0.029], [0.0125, 0.031], [0.0118, 0.05], [0.017, 0.053], [0.0185, 0.057], [0.017, 0.061], [0.012, 0.064], [0.012, 0.08], [0, 0.084]] : [[0.0135, 0], [0.0135, 0.022], [0.0185, 0.0255], [0.012, 0.031], [0.012, 0.052], [0.0185, 0.057], [0.012, 0.064], [0, 0.082]], seg).rotateX(PI / 2), BRASS);
          // … and the bow: two rings, thick enough to be seen edge on, joined over the stem.
          const c = KEY.shaft + KEY.r * 0.72;
          for (const s of [1, -1]) {
            const rows = k.fine ? 12 : 6;
            const ring = plate((u, v) => {
              const a = u * TAU;
              const b = v * TAU;
              const pull = 1 + 0.2 * Math.max(0, -Math.cos(a)) ** 2; // drawn in to the stem
              const r = KEY.r * pull + 0.0135 * Math.cos(b);
              return [s * (KEY.bow + r * Math.cos(a) * 0.98), 0.0118 * Math.sin(b), c + r * Math.sin(a) * 0.92] as V3;
            }, k.fine ? 40 : k.seg(24, 12), rows);
            k.add(ring.top, BRASS);
            // A leaf of brass inside, pierced with a heart of light.
            if (!k.low) k.add(plate((u, v) => { const a = u * TAU; const r = 0.022 + v * 0.018; return [s * (KEY.bow + r * Math.cos(a)), 0.0036, c + r * Math.sin(a) * 0.92] as V3; }, k.fine ? 32 : 12, 1, 0.0072).top, BRASS_DARK);
            k.add(octa(s * KEY.bow, 0, c, 0.0125, 1), accent(0xffffff, 0.25, 0.1, { e: 0.9 }));
          }
          k.add(hull([[0.026, 0.0085, KEY.shaft - 0.008], [-0.026, 0.0085, KEY.shaft - 0.008], [0.026, -0.0085, KEY.shaft - 0.008], [-0.026, -0.0085, KEY.shaft - 0.008], [0.03, 0.0085, c + 0.012], [-0.03, 0.0085, c + 0.012], [0.03, -0.0085, c + 0.012], [-0.03, -0.0085, c + 0.012], [0, 0.0085, c + 0.028], [0, -0.0085, c + 0.028]]), BRASS);
          if (k.fine) for (const y of [1, -1]) k.add(faceOut(dot(0.0085, 20), 0, [0, 0, 0]).rotateX(-y * (PI / 2)).translate(0, y * 0.0092, c + 0.002), GOLD_DARK);
          k.add(ball(0, 0, c + 0.031, 0.0088, k.fine ? 2 : 1), GOLD);
          k.xf(m0, new THREE.Matrix4().makeRotationZ(0.5).setPosition(0, KEY.y, z));
        },
      },
    ],
  },
};
