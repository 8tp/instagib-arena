// How well worn things sit, in numbers: does every part hold on to the robot, how
// wide is the gap round a brim, does the head come through, how much of the eyes
// is left, and do two items cut through each other. No browser.
import * as THREE from 'three';
import { B } from '../src/game/character/rig';
import type { BodyId } from '../src/game/character/robots/registry';
import type { GearSlot } from '../src/game/wearables';
import { dressed, type Dress, type Soup } from './wear-scene';

export const HEAD: readonly number[] = [B.head, B.crest];
export const TRUNK: readonly number[] = [B.chest, B.spine, B.neck];
const SHOULDERS: readonly number[] = [B.clavicleL, B.clavicleR, B.upperArmL, B.upperArmR];

// ── Triangles ────────────────────────────────────────────────────────────────
export function bonesOf(s: Soup, bones: readonly number[]): Float32Array {
  const out: number[] = [];
  for (let i = 0; i < s.bone.length; i += 3) if (bones.includes(s.bone[i])) for (let k = 0; k < 9; k++) out.push(s.pos[i * 3 + k]);
  return new Float32Array(out);
}
export function join(...list: Float32Array[]): Float32Array {
  const out = new Float32Array(list.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of list) {
    out.set(a, o);
    o += a.length;
  }
  return out;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Vector3();
const _t = new THREE.Triangle();

// Points spread over a surface, `step` metres apart. Returns x, y, z, triangle.
export function spread(p: Float32Array, step: number): Float32Array {
  const out: number[] = [];
  for (let t = 0; t < p.length; t += 9) {
    _a.fromArray(p, t);
    _b.fromArray(p, t + 3).sub(_a);
    _c.fromArray(p, t + 6).sub(_a);
    const n = Math.max(1, Math.ceil(Math.max(_b.length(), _c.length(), _p.copy(_b).sub(_c).length()) / step));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n - i; j++) {
        const u = (i + 1 / 3) / n;
        const v = (j + 1 / 3) / n;
        out.push(_a.x + _b.x * u + _c.x * v, _a.y + _b.y * u + _c.y * v, _a.z + _b.z * u + _c.z * v, t / 9);
      }
    }
  }
  return new Float32Array(out);
}

// Distance from a point to a triangle soup, up to `max`.
export function distance(x: number, y: number, z: number, p: Float32Array, box: Float32Array, max = 0.2): number {
  let best = max;
  _q.set(x, y, z);
  for (let t = 0, i = 0; t < p.length; t += 9, i += 6) {
    if (x < box[i] - best || x > box[i + 3] + best || y < box[i + 1] - best || y > box[i + 4] + best || z < box[i + 2] - best || z > box[i + 5] + best) continue;
    _t.a.fromArray(p, t);
    _t.b.fromArray(p, t + 3);
    _t.c.fromArray(p, t + 6);
    const d = _t.closestPointToPoint(_q, _p).distanceTo(_q);
    if (d < best) best = d;
  }
  return best;
}
export function boxes(p: Float32Array): Float32Array {
  const out = new Float32Array((p.length / 9) * 6);
  for (let t = 0, i = 0; t < p.length; t += 9, i += 6) {
    for (let k = 0; k < 3; k++) {
      out[i + k] = Math.min(p[t + k], p[t + 3 + k], p[t + 6 + k]);
      out[i + 3 + k] = Math.max(p[t + k], p[t + 3 + k], p[t + 6 + k]);
    }
  }
  return out;
}
// Winding number: above ½ the point is inside one of the closed parts.
export function inside(x: number, y: number, z: number, p: Float32Array): boolean {
  let sum = 0;
  for (let t = 0; t < p.length; t += 9) {
    const ax = p[t] - x, ay = p[t + 1] - y, az = p[t + 2] - z;
    const bx = p[t + 3] - x, by = p[t + 4] - y, bz = p[t + 5] - z;
    const cx = p[t + 6] - x, cy = p[t + 7] - y, cz = p[t + 8] - z;
    const la = Math.sqrt(ax * ax + ay * ay + az * az), lb = Math.sqrt(bx * bx + by * by + bz * bz), lc = Math.sqrt(cx * cx + cy * cy + cz * cz);
    const det = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    sum += Math.atan2(det, la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (bx * cx + by * cy + bz * cz) * la + (cx * ax + cy * ay + cz * az) * lb);
  }
  return Math.abs(sum) > Math.PI;
}

// ── Pictures as numbers ──────────────────────────────────────────────────────
const CELL = 0.003;
const N = 300;
export type Depth = { d: Float32Array; id: Int32Array; m: THREE.Matrix4 };
// Nearest surface seen from azimuth `az` (0 = in front) and elevation `el`.
export function depth(list: readonly Float32Array[], az: number, el: number, c: readonly [number, number, number]): Depth {
  const d = new Float32Array(N * N).fill(1e9);
  const id = new Int32Array(N * N).fill(-1);
  const m = new THREE.Matrix4()
    .makeRotationX(el)
    .multiply(new THREE.Matrix4().makeRotationY(Math.PI + az))
    .multiply(new THREE.Matrix4().makeTranslation(-c[0], -c[1], -c[2]));
  const e = m.elements;
  list.forEach((p, li) => {
    const X = (i: number) => (e[0] * p[i] + e[4] * p[i + 1] + e[8] * p[i + 2] + e[12]) / CELL + N / 2;
    const Y = (i: number) => (e[1] * p[i] + e[5] * p[i + 1] + e[9] * p[i + 2] + e[13]) / CELL + N / 2;
    const Z = (i: number) => -(e[2] * p[i] + e[6] * p[i + 1] + e[10] * p[i + 2] + e[14]);
    for (let t = 0; t < p.length; t += 9) {
      const x0 = X(t), y0 = Y(t), z0 = Z(t), x1 = X(t + 3), y1 = Y(t + 3), z1 = Z(t + 3), x2 = X(t + 6), y2 = Y(t + 6), z2 = Z(t + 6);
      const q = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(q) < 1e-9) continue;
      const hx = Math.min(N - 1, Math.floor(Math.max(x0, x1, x2) - 0.5));
      const hy = Math.min(N - 1, Math.floor(Math.max(y0, y1, y2) - 0.5));
      for (let y = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5)); y <= hy; y++) {
        for (let x = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5)); x <= hx; x++) {
          const px = x + 0.5 - x0;
          const py = y + 0.5 - y0;
          const u = (px * (y2 - y0) - (x2 - x0) * py) / q;
          const v = ((x1 - x0) * py - px * (y1 - y0)) / q;
          if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
          const z = z0 + u * (z1 - z0) + v * (z2 - z0);
          const k = y * N + x;
          if (z < d[k]) {
            d[k] = z;
            id[k] = li;
          }
        }
      }
    }
  });
  return { d, id, m };
}
export const px = (n: number) => n * CELL * CELL * 1e4; // cm²

const AROUND: readonly (readonly [number, number])[] = [[0, 0], [0.8, 0.12], [Math.PI / 2, 0], [2.4, 0.12], [Math.PI, 0], [-2.4, 0.12], [-Math.PI / 2, 0], [-0.8, 0.12], [0.4, 0.8], [Math.PI + 0.4, 0.8], [0.3, -0.45], [Math.PI - 0.3, -0.45]];
const HEAD_AT = [0, 1.7, 0] as const;
const BACK_AT = [0, 1.32, 0.12] as const;

// ── One item on one robot ────────────────────────────────────────────────────
export type Fit = {
  loose: number; // cm² of the item with nothing holding it to the robot
  gap: number; // mm between the item and the robot: the widest place on its way round
  sink: number; // mm the item goes into the robot, at the deepest
  poke: number; // cm² of the robot coming through the item
  off: number; // mm the item's hold sits off the middle
  tilt: number; // degrees its hold leans to one side
  eyes: number; // % of the eyes it covers, seen level from in front
  ends: number; // strap ends in the air
  top: number; // m
  tris: number;
};

const LINK = 0.0045; // two surfaces this close count as touching

export function fit(body: BodyId, slot: GearSlot, id: string): Fit {
  const all = dressed({ body, [slot]: id });
  const robot = all[0];
  const item = all.filter((s) => s.tag !== 'body');
  const solid = item.filter((s) => s.tag !== 'cape');
  const bones = slot === 'back' ? TRUNK : HEAD;
  const host = bonesOf(robot, bones);
  const p = join(...solid.map((s) => s.pos));
  const c = slot === 'back' ? BACK_AT : HEAD_AT;
  const box = boxes(host);

  // What holds it: walk over the item from everywhere it touches the robot.
  const pts = spread(p, 0.004);
  const n = pts.length / 4;
  const near = new Float32Array(n);
  const cells = new Map<number, number[]>();
  const key = (x: number, y: number, z: number) => (Math.floor(x / LINK) + 500) * 1e8 + (Math.floor(y / LINK) + 500) * 1e4 + (Math.floor(z / LINK) + 500);
  for (let i = 0; i < n; i++) {
    near[i] = distance(pts[i * 4], pts[i * 4 + 1], pts[i * 4 + 2], host, box, 0.08);
    const k = key(pts[i * 4], pts[i * 4 + 1], pts[i * 4 + 2]);
    const l = cells.get(k);
    if (l) l.push(i);
    else cells.set(k, [i]);
  }
  const held = new Uint8Array(n);
  const todo: number[] = [];
  for (let i = 0; i < n; i++) if (near[i] < LINK || inside(pts[i * 4], pts[i * 4 + 1], pts[i * 4 + 2], host)) { held[i] = near[i] < LINK ? 1 : 2; todo.push(i); }
  while (todo.length) {
    const i = todo.pop()!;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const l = cells.get(key(pts[i * 4] + dx * LINK, pts[i * 4 + 1] + dy * LINK, pts[i * 4 + 2] + dz * LINK));
      if (l) for (const j of l) if (!held[j]) { held[j] = 3; todo.push(j); }
    }
  }
  let area = 0;
  let loose = 0;
  let sink = 0;
  const per = new Map<number, number>();
  for (let i = 0; i < n; i++) per.set(pts[i * 4 + 3], (per.get(pts[i * 4 + 3]) ?? 0) + 1);
  for (let i = 0; i < n; i++) {
    const t = pts[i * 4 + 3] * 9;
    const a = _a.fromArray(p, t + 3).sub(_b.fromArray(p, t)).cross(_c.fromArray(p, t + 6).sub(_b)).length() / 2 / per.get(pts[i * 4 + 3])!;
    area += a;
    if (!held[i]) loose += a;
    if (held[i] === 2) sink = Math.max(sink, near[i]);
  }
  void area;

  // The way round: the closest the item comes to the robot in each direction.
  const S = 32;
  const round = new Float32Array(S).fill(0.08);
  let hold = 0;
  let hx = 0;
  let lx = 0, ly = 0, ln = 0, rx = 0, ry = 0, rn = 0;
  for (let i = 0; i < n; i++) {
    const x = pts[i * 4];
    const y = pts[i * 4 + 1];
    const z = pts[i * 4 + 2];
    const k = Math.floor(((Math.atan2(x, z - 0.006) + Math.PI) / (Math.PI * 2)) * S) % S;
    if (near[i] < round[k]) round[k] = near[i];
    if (near[i] < 0.007) {
      hold++;
      hx += x;
      if (x > 0.03) { rx += x; ry += y; rn++; }
      if (x < -0.03) { lx += x; ly += y; ln++; }
    }
  }
  const sectors = slot === 'hat' ? [...round.keys()] : slot === 'face' ? [...round.keys()].filter((k) => Math.abs(((k + 0.5) / S) * 2 - 1) > 0.72) : [];
  const gap = slot === 'back' ? near.reduce((a, b) => Math.min(a, b), 1) : Math.max(...sectors.map((k) => round[k]));

  let poke = 0;
  for (const [az, el] of AROUND) {
    const di = depth([p], az, el, c);
    const dh = depth([host], az, el, c);
    let q = 0;
    for (let k = 0; k < di.d.length; k++) if (di.d[k] < 1e8 && di.d[k] > dh.d[k] + 0.0015 && di.d[k] - dh.d[k] < 0.03) q++;
    poke = Math.max(poke, px(q));
  }

  return {
    loose: loose * 1e4,
    gap: gap * 1000,
    sink: sink * 1000,
    poke,
    off: hold ? Math.abs((hx / hold) * 1000) : 99,
    tilt: ln > 5 && rn > 5 ? Math.abs((Math.atan2(ry / rn - ly / ln, rx / rn - lx / ln) * 180) / Math.PI) : 0,
    eyes: slot === 'back' ? 0 : eyeCover(robot, p),
    ends: 0,
    top: maxY(p),
    tris: item.reduce((k, s) => k + s.pos.length / 9, 0),
  };
}

const maxY = (p: Float32Array) => {
  let m = -1e9;
  for (let i = 1; i < p.length; i += 3) m = Math.max(m, p[i]);
  return m;
};

// `posed`, brought back to where the head stands in `rest` (the same robot and hat).
export function levelHead(posed: Soup[], rest: Soup): Soup[] {
  const at: number[] = [];
  for (let i = 0; i < rest.bone.length; i++) if (rest.bone[i] === B.head) at.push(i * 3);
  const far = (from: number) => at.reduce((a, b) => (Math.hypot(...[0, 1, 2].map((k) => rest.pos[b + k] - rest.pos[from + k])) > Math.hypot(...[0, 1, 2].map((k) => rest.pos[a + k] - rest.pos[from + k])) ? b : a), from);
  const o = at[0];
  const u = far(o);
  const w = at.find((i) => { // well off the line through the other two
    _a.fromArray(rest.pos, u).sub(_b.fromArray(rest.pos, o));
    return _a.normalize().cross(_c.fromArray(rest.pos, i).sub(_b)).length() > 0.08;
  })!;
  const frame = (p: Float32Array) => {
    const x = new THREE.Vector3().fromArray(p, u).sub(_b.fromArray(p, o)).normalize();
    const z = new THREE.Vector3().fromArray(p, w).sub(_b).cross(x).normalize();
    return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(_b);
  };
  const m = frame(rest.pos).multiply(frame(posed[0].pos).invert());
  return posed.map((s) => {
    const pos = new Float32Array(s.pos.length);
    for (let i = 0; i < pos.length; i += 3) _a.fromArray(s.pos, i).applyMatrix4(m).toArray(pos, i);
    return { ...s, pos };
  });
}

// Without glass that lets the light of the eyes through.
export function solidOf(s: Soup): Float32Array {
  const out: number[] = [];
  for (let i = 0; i < s.pos.length; i += 9) if (s.mat[(i / 3) * 4] < 2.5) for (let k = 0; k < 9; k++) out.push(s.pos[i + k]);
  return new Float32Array(out);
}

// How near a thing comes to the robot, in mm: a hat every 30° round the head, a face item
// left and right, a back item anywhere. A coarse, quick version of what fit() measures.
export function held(body: BodyId, slot: GearSlot, id: string): number[] {
  const all = dressed({ body, [slot]: id });
  const host = bonesOf(all[0], slot === 'back' ? [...TRUNK, B.hips] : HEAD);
  const box = boxes(host);
  const pts = spread(join(...all.filter((s) => s.tag === slot || s.tag === 'cape').map((s) => s.pos)), 0.012);
  const near = new Float32Array(12).fill(0.08);
  for (let i = 0; i < pts.length; i += 4) {
    const a = Math.atan2(pts[i], -pts[i + 2]);
    // Hats: by direction. Faces: left, middle, right. Backs: all of it together.
    const k = slot === 'hat' ? Math.floor(((a + Math.PI) / (Math.PI * 2)) * 12) % 12 : slot === 'face' ? (pts[i] < -0.03 ? 0 : pts[i] > 0.03 ? 1 : 2) : 0;
    if (near[k] > 0.003) near[k] = Math.min(near[k], distance(pts[i], pts[i + 1], pts[i + 2], host, box, near[k]));
  }
  return [...near.subarray(0, slot === 'hat' ? 12 : slot === 'face' ? 2 : 1)].map((m) => m * 1000);
}

// Something slung across the back: how close it comes to the metal (mm), over how much
// of its height it stays within 2 cm of it (cm), and how much further out its upper
// end leans than its lower one (m per m). Its strap and buckle are its last two parts.
export function slung(body: BodyId, id: string): { touch: number; near: number; lean: number } {
  const all = dressed({ body, back: id });
  const host = bonesOf(all[0], [...TRUNK, B.hips]);
  const box = boxes(host);
  const item = all.find((s) => s.tag === 'back')!;
  const last = Math.max(...item.piece);
  const own: number[] = [];
  for (let i = 0; i < item.piece.length; i += 3) if (item.piece[i] < last - 1) for (let k = 0; k < 9; k++) own.push(item.pos[i * 3 + k]);
  const pts = spread(new Float32Array(own), 0.008);
  const ROW = 0.02;
  const rows = new Map<number, [number, number]>(); // height → closest to the back, z of its near side
  for (let i = 0; i < pts.length; i += 4) {
    const y = Math.floor(pts[i + 1] / ROW);
    if (pts[i + 1] < 1.1 || pts[i + 1] > 1.44) continue;
    const r = rows.get(y) ?? [1, 1];
    rows.set(y, [Math.min(r[0], distance(pts[i], pts[i + 1], pts[i + 2], host, box)), Math.min(r[1], pts[i + 2])]);
  }
  const at = [...rows].sort((a, b) => a[0] - b[0]);
  const close = at.map(([, r]) => r[0]);
  const [lo, hi] = [at[1], at[at.length - 2]];
  return { touch: Math.min(...close) * 1000, near: close.filter((d) => d < 0.02).length * ROW * 100, lean: (hi[1][1] - lo[1][1]) / ((hi[0] - lo[0]) * ROW) };
}

// The lit part of the face, from straight ahead.
export function eyesOf(robot: Soup): Float32Array {
  const out: number[] = [];
  for (let i = 0; i < robot.bone.length; i += 3) if (robot.bone[i] === B.head && robot.mat[i * 4 + 3] > 0.8) for (let k = 0; k < 9; k++) out.push(robot.pos[i * 3 + k]);
  return new Float32Array(out);
}
export function eyeCover(robot: Soup, p: Float32Array): number {
  const eyes = eyesOf(robot);
  const rest = bonesOf(robot, HEAD);
  let seen = 0;
  let left = 0;
  for (const az of [-0.35, 0, 0.35]) {
    const a = depth([rest, eyes], az, 0, HEAD_AT);
    const b = depth([p], az, 0, HEAD_AT);
    const f = depth([eyes], az, 0, HEAD_AT);
    for (let k = 0; k < a.d.length; k++) {
      if (f.d[k] > 1e8 || f.d[k] > a.d[k] + 1e-4) continue;
      seen++;
      if (b.d[k] > f.d[k]) left++;
    }
  }
  return seen ? 100 * (1 - left / seen) : 0;
}

// ── Two things that must not cut through each other ──────────────────────────
// Length (mm) of the line where two soups cut each other, where it can be seen.
export function seam(a: Float32Array, b: Float32Array, scene: readonly Float32Array[], c: readonly [number, number, number]): number {
  const A = boxes(a);
  const Bx = boxes(b);
  const segs: number[] = [];
  // Only triangles in the shared box can meet.
  const lo = [1e9, 1e9, 1e9];
  const hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < Bx.length; i += 6) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], Bx[i + k]); hi[k] = Math.max(hi[k], Bx[i + 3 + k]); }
  for (let i = 0; i < A.length; i += 6) {
    if (A[i] > hi[0] || A[i + 3] < lo[0] || A[i + 1] > hi[1] || A[i + 4] < lo[1] || A[i + 2] > hi[2] || A[i + 5] < lo[2]) continue;
    for (let j = 0; j < Bx.length; j += 6) {
      if (A[i] > Bx[j + 3] || A[i + 3] < Bx[j] || A[i + 1] > Bx[j + 4] || A[i + 4] < Bx[j + 1] || A[i + 2] > Bx[j + 5] || A[i + 5] < Bx[j + 2]) continue;
      cut(a, (i / 6) * 9, b, (j / 6) * 9, segs);
    }
  }
  if (!segs.length) return 0;
  const views = AROUND.map(([az, el]) => depth(scene, az, el, c));
  let len = 0;
  for (let s = 0; s < segs.length; s += 6) {
    const l = Math.hypot(segs[s + 3] - segs[s], segs[s + 4] - segs[s + 1], segs[s + 5] - segs[s + 2]);
    const parts = Math.max(1, Math.ceil(l / 0.004));
    for (let q = 0; q < parts; q++) {
      const f = (q + 0.5) / parts;
      const x = segs[s] + (segs[s + 3] - segs[s]) * f;
      const y = segs[s + 1] + (segs[s + 4] - segs[s + 1]) * f;
      const z = segs[s + 2] + (segs[s + 5] - segs[s + 2]) * f;
      const seen = views.some((v) => {
        _p.set(x, y, z).applyMatrix4(v.m);
        const u = Math.floor(_p.x / CELL + N / 2);
        const w = Math.floor(_p.y / CELL + N / 2);
        return u >= 0 && w >= 0 && u < N && w < N && -_p.z < v.d[w * N + u] + 0.002;
      });
      if (seen) len += l / parts;
    }
  }
  return len * 1000;
}

const na = new THREE.Vector3();
const nb = new THREE.Vector3();
function cut(a: Float32Array, i: number, b: Float32Array, j: number, out: number[]): void {
  _a.fromArray(a, i); _b.fromArray(a, i + 3).sub(_a); _c.fromArray(a, i + 6).sub(_a);
  na.crossVectors(_b, _c);
  const da = na.dot(_a);
  const sb = [0, 3, 6].map((k) => na.x * b[j + k] + na.y * b[j + k + 1] + na.z * b[j + k + 2] - da);
  if ((sb[0] > 0 && sb[1] > 0 && sb[2] > 0) || (sb[0] < 0 && sb[1] < 0 && sb[2] < 0)) return;
  _a.fromArray(b, j); _b.fromArray(b, j + 3).sub(_a); _c.fromArray(b, j + 6).sub(_a);
  nb.crossVectors(_b, _c);
  const db = nb.dot(_a);
  const sa = [0, 3, 6].map((k) => nb.x * a[i + k] + nb.y * a[i + k + 1] + nb.z * a[i + k + 2] - db);
  if ((sa[0] > 0 && sa[1] > 0 && sa[2] > 0) || (sa[0] < 0 && sa[1] < 0 && sa[2] < 0)) return;
  const dir = _p.crossVectors(na, nb);
  if (dir.lengthSq() < 1e-24) return;
  const span = (p: Float32Array, o: number, s: number[]): THREE.Vector3[] => {
    const r: THREE.Vector3[] = [];
    for (let k = 0; k < 3; k++) {
      const l = (k + 1) % 3;
      if (s[k] > 0 === s[l] > 0) continue;
      const f = s[k] / (s[k] - s[l]);
      r.push(new THREE.Vector3(p[o + k * 3] + (p[o + l * 3] - p[o + k * 3]) * f, p[o + k * 3 + 1] + (p[o + l * 3 + 1] - p[o + k * 3 + 1]) * f, p[o + k * 3 + 2] + (p[o + l * 3 + 2] - p[o + k * 3 + 2]) * f));
    }
    return r;
  };
  const x = span(a, i, sa);
  const y = span(b, j, sb);
  if (x.length < 2 || y.length < 2) return;
  const t = (v: THREE.Vector3) => v.dot(dir);
  if (t(x[0]) > t(x[1])) x.reverse();
  if (t(y[0]) > t(y[1])) y.reverse();
  const from = t(x[0]) > t(y[0]) ? x[0] : y[0];
  const to = t(x[1]) < t(y[1]) ? x[1] : y[1];
  if (t(from) >= t(to)) return;
  out.push(from.x, from.y, from.z, to.x, to.y, to.z);
}

// How much of `a` (cm²) can be seen on the outer side of `b`: lying on its brim, or
// further from the middle of the head than its wall. What goes in under a rim and
// stays there counts nothing, however long the line is where they meet.
export function through(a: Float32Array, b: Float32Array, scene: readonly Float32Array[], c: readonly [number, number, number]): number {
  const pts = spread(a, 0.004);
  const low = b.reduce((m, y, i) => (i % 3 === 1 ? Math.min(m, y) : m), 1e9);
  const per = new Map<number, number>();
  for (let i = 3; i < pts.length; i += 4) per.set(pts[i], (per.get(pts[i]) ?? 0) + 1);
  const box = boxes(b);
  // (Inwards only a wall counts, not the slanting underside of a brim it stands under.)
  const hit = (x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number): boolean => {
    const ex = x + dx * max, ey = y + dy * max, ez = z + dz * max;
    for (let t = 0, i = 0; t < b.length; t += 9, i += 6) {
      if (Math.min(x, ex) > box[i + 3] || Math.max(x, ex) < box[i] || Math.min(y, ey) > box[i + 4] || Math.max(y, ey) < box[i + 1] || Math.min(z, ez) > box[i + 5] || Math.max(z, ez) < box[i + 2]) continue;
      const ax = b[t + 3] - b[t], ay = b[t + 4] - b[t + 1], az = b[t + 5] - b[t + 2];
      const bx = b[t + 6] - b[t], by = b[t + 7] - b[t + 1], bz = b[t + 8] - b[t + 2];
      const px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx;
      const det = ax * px + ay * py + az * pz;
      if (Math.abs(det) < 1e-12) continue;
      const sx = x - b[t], sy = y - b[t + 1], sz = z - b[t + 2];
      const u = (sx * px + sy * py + sz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax;
      const v = (dx * qx + dy * qy + dz * qz) / det;
      if (v < 0 || u + v > 1) continue;
      const s = (bx * qx + by * qy + bz * qz) / det;
      if (s < 0.0005 || s > max) continue;
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      if (dy || Math.abs(ny) < 0.8 * Math.hypot(nx, ny, nz)) return true;
    }
    return false;
  };
  let views: Depth[] | null = null;
  let area = 0;
  for (let i = 0; i < pts.length; i += 4) {
    const [x, y, z] = [pts[i], pts[i + 1], pts[i + 2]];
    if (y < low) continue;
    const r = Math.hypot(x, z - 0.006);
    if (!hit(x, y, z, 0, -1, 0, 0.03) && !hit(x, y, z, -x / r, 0, -(z - 0.006) / r, Math.min(0.03, r))) continue;
    views ??= AROUND.map(([az, el]) => depth(scene, az, el, c));
    const seen = views.some((v) => {
      _p.set(x, y, z).applyMatrix4(v.m);
      const k = Math.floor(_p.y / CELL + N / 2) * N + Math.floor(_p.x / CELL + N / 2);
      return -_p.z < v.d[k] + 0.0015;
    });
    if (!seen) continue;
    const t = pts[i + 3] * 9;
    area += _a.fromArray(a, t + 3).sub(_b.fromArray(a, t)).cross(_c.fromArray(a, t + 6).sub(_b)).length() / 2 / per.get(pts[i + 3])!;
  }
  return area * 1e4;
}

export type Pair = {
  seam: number; // mm where the two visibly cut through each other
  out: number; // cm² of the face item that comes out through the hat
  hides: number; // % of the face item the hat hides, seen from in front
};
export function hatFace(body: BodyId, hat: string, face: string): Pair {
  const s = dressed({ body, hat, face });
  const h = join(...s.filter((x) => x.tag === 'hat').map((x) => x.pos));
  const f = join(...s.filter((x) => x.tag === 'face').map((x) => x.pos));
  const r = bonesOf(s[0], HEAD);
  let bare = 0;
  let left = 0;
  for (const az of [-0.4, 0, 0.4]) {
    const a = depth([r, f], az, 0, HEAD_AT);
    const b = depth([r, f, h], az, 0, HEAD_AT);
    for (let k = 0; k < a.id.length; k++) {
      if (a.id[k] === 1) bare++;
      if (b.id[k] === 1) left++;
    }
  }
  return { seam: seam(h, f, [r, h, f], HEAD_AT), out: through(f, h, [r, h, f], HEAD_AT), hides: bare ? 100 * (1 - left / bare) : 0 };
}

// A back item against everything that moves near it: shoulders, arms, head, hat.
export function backMoves(body: BodyId, back: string, d: Dress): { limbs: number; head: number; hat: number } {
  const s = dressed({ ...d, body, back });
  const item = join(...s.filter((x) => x.tag === 'back' || x.tag === 'cape').map((x) => x.pos));
  const limbs = bonesOf(s[0], SHOULDERS);
  const head = bonesOf(s[0], HEAD);
  const hat = join(...s.filter((x) => x.tag === 'hat').map((x) => x.pos));
  const top = Math.max(0, maxY(head) - 1.8);
  const at: [number, number, number] = [0, 1.45 + top, 0.1];
  for (let i = 0; i < 3; i++) at[i] = 0;
  // The scene has moved with the player: look at the chest, wherever it is now.
  const chest = bonesOf(s[0], [B.chest]);
  for (let i = 0; i < chest.length; i++) at[i % 3] += (chest[i] * 3) / chest.length;
  at[1] += 0.12;
  const scene = [bonesOf(s[0], [...TRUNK, ...SHOULDERS, ...HEAD]), item, hat];
  return { limbs: seam(item, limbs, scene, at), head: seam(item, head, scene, at), hat: hat.length ? seam(item, hat, scene, at) : 0 };
}
