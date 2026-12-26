import * as THREE from 'three';
import { AXIS_Z, type Form } from './form';
import { deform, sweep, type Kit, type Surf, type V3 } from './kit';

// ── Things that hold an item on ──────────────────────────────────────────────
// Straps lie on the robot's own metal (form.ts) and always end somewhere: in the
// item, or in each other at the back.

// A way over a surface: points with the direction that faces off it.
export type Way = { p: THREE.Vector3; n: THREE.Vector3 }[];

const PI = Math.PI;
const ease = (t: number) => t * t * (3 - 2 * t);
const at01 = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)));

// Leave out the points a straight run makes unnecessary (`tol` metres).
export function simplify(w: Way, tol: number): Way {
  const keep = new Set([0, w.length - 1]);
  const d = new THREE.Vector3();
  const e = new THREE.Vector3();
  const walk = (a: number, b: number) => {
    let worst = tol;
    let at = -1;
    d.subVectors(w[b].p, w[a].p);
    const l2 = d.lengthSq() || 1;
    for (let i = a + 1; i < b; i++) {
      e.subVectors(w[i].p, w[a].p);
      const t = Math.min(1, Math.max(0, e.dot(d) / l2));
      const off = e.addScaledVector(d, -t).length();
      if (off > worst) {
        worst = off;
        at = i;
      }
    }
    if (at < 0) return;
    keep.add(at);
    walk(a, at);
    walk(at, b);
  };
  walk(0, w.length - 1);
  return w.filter((_, i) => keep.has(i));
}

// A flat strap along a way: outside and both edges (nobody sees the inside).
export function ribbon(way: Way, width: number | ((t: number) => number), thick: number, lift = 0): THREE.BufferGeometry {
  const t = new THREE.Vector3();
  const side = new THREE.Vector3();
  const rows: THREE.Vector3[][] = [];
  way.forEach(({ p, n }, i) => {
    t.subVectors(way[Math.min(way.length - 1, i + 1)].p, way[Math.max(0, i - 1)].p).normalize();
    side.crossVectors(t, n).normalize();
    const w = (typeof width === 'number' ? width : width(i / (way.length - 1))) / 2;
    const at = (s: number, up: number) => p.clone().addScaledVector(side, s * w).addScaledVector(n, lift + up);
    rows.push([at(-1, -0.001), at(-1, thick), at(1, thick), at(1, -0.001)]);
  });
  const pos: number[] = [];
  const push = (v: THREE.Vector3) => pos.push(v.x, v.y, v.z);
  for (let i = 0; i + 1 < rows.length; i++) {
    for (let k = 0; k < 3; k++) {
      const [a, b, c, d] = [rows[i][k], rows[i + 1][k], rows[i + 1][k + 1], rows[i][k + 1]];
      for (const v of [a, b, c, a, c, d]) push(v);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

// Tilt every point's facing square to the way itself.
function face(w: Way, out: (p: THREE.Vector3, t: THREE.Vector3, i: number) => THREE.Vector3): Way {
  const t = new THREE.Vector3();
  w.forEach((q, i) => {
    t.subVectors(w[Math.min(w.length - 1, i + 1)].p, w[Math.max(0, i - 1)].p).normalize();
    q.n.copy(out(q.p, t, i)).addScaledVector(t, -q.n.dot(t)).normalize();
  });
  return w;
}

// ── On the head ──
// From the edge of a mask (s metres from the nose, height y0) round the back of the
// head and to the other edge, at height `y` over the ears.
export function roundHead(f: Form, s: number, y0: number, y: number, lift = 0.0012): Way {
  const from = f.onFace(s, y0, 0);
  const a0 = Math.atan2(from[0], from[2] - AXIS_Z);
  const out = Math.hypot(from[0], from[2] - AXIS_Z) - f.wrap(a0, y0);
  const w: Way = [];
  const N = 44;
  for (let i = -N; i <= N; i++) {
    const u = 1 - Math.abs(i) / N; // 0 at the mask, 1 at the back
    const a = (i < 0 ? 1 : -1) * a0 * (1 - u);
    const up = ease(at01(u, 0, 0.3));
    const h = y0 + (y - y0) * up;
    // Starts on the mask's sheet, then lies on the head.
    const r = f.wrap(a, h) + Math.max(0, out) * (1 - ease(at01(u, 0, 0.09))) + lift;
    w.push({ p: new THREE.Vector3(r * Math.sin(a), h, AXIS_Z + r * Math.cos(a)), n: new THREE.Vector3() });
  }
  const up = new THREE.Vector3(0, 1, 0);
  const n = new THREE.Vector3();
  return face(w, (p, t) => {
    n.crossVectors(up, t);
    return n.dot(p) < 0 ? n.negate() : n;
  });
}

// Where the hat's edge lies lower than something `half` tall that runs round the head,
// it climbs under that edge and lies down flat inside. Returns what is left to see.
function underHat(k: Kit, way: Way, half: number): Way[] {
  if (!k.rim) return [way];
  const turn = way.map(({ p }) => Math.atan2(p.x, p.z - AXIS_Z));
  const rim = turn.map((a) => k.brimAt(PI - Math.abs(a)));
  const over = way.map(({ p }, i) => p.y + half > rim[i] - 0.001);
  if (!over.includes(true)) return [way];
  // Not at once but over some 15° of the way; down on the head first, then up.
  const M = Math.max(1, Math.round((0.13 / Math.abs(turn[way.length - 1] - turn[0])) * way.length));
  const near = (i: number) => over.slice(Math.max(0, i - M), i + M + 1);
  const deep = over.map((_, i) => (near(i).includes(true) ? 1 : 0));
  const up = way.map(({ p }, i) => (over[i] && p.y > rim[i] - 0.03 ? Math.max(0, rim[i] + half + 0.002 - p.y) : 0));
  const even = (l: readonly number[], i: number) => {
    let sum = 0;
    for (let j = i - M; j <= i + M; j++) sum += l[Math.min(l.length - 1, Math.max(0, j))];
    return sum / (2 * M + 1);
  };
  const f = k.form;
  const out: Way[] = [];
  let run: Way = [];
  way.forEach(({ p, n }, i) => {
    const a = turn[i];
    const d = even(deep, i);
    const y = p.y + even(up, i);
    const r = Math.hypot(p.x, p.z - AXIS_Z) + f.wrap(a, y) - f.wrap(a, p.y);
    const s = r + (Math.min(r - 0.009, f.reach(a, y) - 0.004) - r) * d;
    const q = { p: new THREE.Vector3(s * Math.sin(a), y, AXIS_Z + s * Math.cos(a)), n };
    if (d < 0.99) return void run.push(q);
    if (run.length > 1) out.push([...run, q]);
    run = [q];
  });
  if (run.length > 1) out.push(run);
  return out;
}

// A strap round the head with a slide where it is tightened.
export function headStrap(k: Kit, s: number, y0: number, y: number, o: { w: number; t?: number; surf: Surf; slide?: Surf }): void {
  const t = o.t ?? 0.0028;
  const way = roundHead(k.form, s, y0, y);
  for (const run of underHat(k, way, o.w / 2)) k.add(ribbon(simplify(run, k.fine ? 0.0011 : 0.0025), o.w, t), o.surf);
  if (!o.slide) return;
  for (const i of [Math.round(way.length * 0.27), Math.round(way.length * 0.73)]) {
    const { p } = way[i];
    if (p.y + o.w / 2 + 0.003 < k.brimAt(Math.atan2(p.x, AXIS_Z - p.z))) k.add(ribbon(way.slice(i - 1, i + 2), o.w + 0.006, t + 0.0016), o.slide);
  }
}

// ── On the face ──
// Lay a flat drawing (x, y = metres from the nose at height `cy`, z = towards the
// viewer) on the face, `lift` off it.
export function onFace(k: Kit, g: THREE.BufferGeometry, cy: number, lift: number | ((x: number, y: number) => number) = 0): THREE.BufferGeometry {
  const out = [0, 0, 0];
  return deform(g, (v) => {
    const l = (typeof lift === 'number' ? lift : lift(v.x, v.y)) + v.z;
    k.form.onFace(v.x, cy + v.y, l, out);
    v.set(out[0], out[1], out[2]);
  });
}

// A moulded mask with two open eyes. `half` is its outline on the robot's left, from
// the middle of the brow round to the chin (x, y from the point between the eyes);
// `lift` says how far it stands off the face. Drawn as rays out of each eye, so
// the surface stays even.
export type Mask = {
  half: [number, number][];
  eye: readonly [number, number, number]; // x, half width, half height
  tilt?: number;
  lift: (x: number, y: number) => number;
  thick: number;
  rays?: number;
  rows?: number;
};
export function maskShell(k: Kit, cy: number, m: Mask): THREE.BufferGeometry {
  const [ex, rx, ry] = m.eye;
  const rays = k.seg(m.rays ?? 26, 16);
  const rows = m.rows ?? [2, 3, 4][k.detail];
  const corners = [m.half[0], m.half[m.half.length - 1]].map(([x, y]) => (Math.atan2(x - ex, y) + PI * 2) % (PI * 2));
  const turns = Array.from({ length: rays }, (_, i) => (i / rays) * PI * 2);
  for (const c of corners) {
    let near = 0;
    turns.forEach((a, i) => void (Math.abs(a - c) < Math.abs(turns[near] - c) && (near = i)));
    turns[near] = c;
  }
  const loop = [...m.half, m.half[0]]; // the last side is the middle line
  const tilt = m.tilt ?? 0;
  const spokes = turns.map((a) => {
    const dx = Math.sin(a);
    const dy = Math.cos(a);
    const u = dx * Math.cos(tilt) + dy * Math.sin(tilt);
    const w = -dx * Math.sin(tilt) + dy * Math.cos(tilt);
    const near = 1 / Math.hypot(u / rx, w / ry);
    let far = Infinity;
    let mid = false;
    for (let i = 0; i + 1 < loop.length; i++) {
      const [ax, ay] = [loop[i][0] - ex, loop[i][1]];
      const [bx, by] = [loop[i + 1][0] - ex, loop[i + 1][1]];
      const det = dx * (ay - by) - dy * (ax - bx);
      if (Math.abs(det) < 1e-9) continue;
      const t = (ax * (ay - by) - ay * (ax - bx)) / det;
      const v = (dx * ay - dy * ax) / det;
      if (t > 1e-6 && v > -1e-6 && v < 1 + 1e-6 && t < far) {
        far = t;
        mid = i === loop.length - 2;
      }
    }
    return { dx, dy, near, far, mid: mid || Math.abs(ex + dx * far) < 1e-4 };
  });
  const pos: number[] = [];
  const out = [0, 0, 0];
  for (const side of [1, -1]) {
    // One ray from the inside of the eye hole over the face to the outer edge.
    const ray = (s: (typeof spokes)[number]) => {
      const row: number[][] = [];
      const at = (r: number, up: number) => {
        const x = ex + s.dx * r;
        const y = s.dy * r;
        k.form.onFace(side * x, cy + y, up < 0 ? 0 : m.lift(x, y) + up, out);
        row.push([...out]);
      };
      at(s.near, 0);
      at(s.near, m.thick * 0.7);
      for (let j = 0; j <= rows; j++) at(s.near + 0.0022 + (s.far - (s.mid ? 0 : 0.0024) - s.near - 0.0022) * (j / rows), m.thick);
      if (!s.mid) {
        at(s.far, m.thick * 0.6);
        at(s.far, -1);
      }
      return row;
    };
    const all = spokes.map(ray);
    for (let i = 0; i < all.length; i++) {
      const a = all[i];
      const b = all[(i + 1) % all.length];
      for (let j = 0; j + 1 < Math.min(a.length, b.length); j++) pos.push(...a[j], ...b[j], ...b[j + 1], ...a[j], ...b[j + 1], ...a[j + 1]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

// A painted patch on a mask: four corners (left side; `nx` × `ny` pieces).
export function patch(k: Kit, cy: number, q: [number, number][], nx: number, ny: number, lift: (x: number, y: number) => number): THREE.BufferGeometry {
  const out = [0, 0, 0];
  const at = (u: number, v: number) => {
    const x = (q[0][0] * (1 - u) + q[1][0] * u) * (1 - v) + (q[3][0] * (1 - u) + q[2][0] * u) * v;
    const y = (q[0][1] * (1 - u) + q[1][1] * u) * (1 - v) + (q[3][1] * (1 - u) + q[2][1] * u) * v;
    return [...k.form.onFace(x, cy + y, lift(Math.abs(x), y), out)];
  };
  const pos: number[] = [];
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      const [a, b, c, d] = [at(i / nx, j / ny), at((i + 1) / nx, j / ny), at((i + 1) / nx, (j + 1) / ny), at(i / nx, (j + 1) / ny)];
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

// A moulded plate on the face: `at` gives metres from the nose, height and how far
// off the face for u, v in 0–1. Its four edges turn in, `thick` deep.
export function panel(k: Kit, at: (u: number, v: number) => readonly [number, number, number], nu: number, nv: number, thick: number): THREE.BufferGeometry {
  const f = k.form;
  const p = (u: number, v: number, back: boolean): number[] => {
    const [s, y, l] = at(u, v);
    return [...f.onFace(s, y, back ? Math.max(-0.001, l - thick) : l)];
  };
  const pos: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < nu; i++) {
    const [u0, u1] = [i / nu, (i + 1) / nu];
    for (let j = 0; j < nv; j++) quad(p(u0, j / nv, false), p(u1, j / nv, false), p(u1, (j + 1) / nv, false), p(u0, (j + 1) / nv, false));
    quad(p(u0, 0, true), p(u1, 0, true), p(u1, 0, false), p(u0, 0, false));
    quad(p(u1, 1, true), p(u0, 1, true), p(u0, 1, false), p(u1, 1, false));
  }
  for (let j = 0; j < nv; j++) {
    const [v0, v1] = [j / nv, (j + 1) / nv];
    quad(p(0, v1, true), p(0, v0, true), p(0, v0, false), p(0, v1, false));
    quad(p(1, v0, true), p(1, v1, true), p(1, v1, false), p(1, v0, false));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

// A line over the face through (metres from the nose, height), for ribbons.
export function faceWay(f: Form, pts: readonly (readonly [number, number])[], steps = 1): Way {
  const c = new THREE.CatmullRomCurve3(pts.map(([s, y]) => new THREE.Vector3(s, y, 0)), false, 'centripetal');
  const line = steps > 1 ? c.getPoints((pts.length - 1) * steps) : pts.map(([s, y]) => new THREE.Vector3(s, y, 0));
  return line.map((q) => {
    const p = f.onFace(q.x, q.y, 0);
    const n = f.onFace(q.x, q.y, 1);
    return { p: new THREE.Vector3(p[0], p[1], p[2]), n: new THREE.Vector3(n[0] - p[0], n[1] - p[1], n[2] - p[2]).normalize() };
  });
}

// The arm of a pair of glasses (left side): from the frame's corner (`from`), over
// the ear and down behind it.
export function temple(k: Kit, from: V3, o: { r: number; surf: Surf; sides?: number; sy?: number }): Way | null {
  const f = k.form;
  const a0 = Math.atan2(from[0], from[2] - AXIS_Z);
  const [, ey, ez, er] = f.face.ear;
  const behind = Math.atan2(f.wrap(PI / 2, ey), ez + er * 0.8 + 0.012 - AXIS_Z);
  const way: Way = [{ p: new THREE.Vector3(...from), n: new THREE.Vector3() }];
  const N = 40;
  for (let i = 1; i <= N; i++) {
    const t = i / N;
    const a = a0 + (behind - a0) * t;
    const h = from[1] + (f.face.strap - from[1]) * ease(at01(t, 0, 0.6));
    const p = f.at(a, h, o.r * 0.5);
    // From the frame's corner in to the side of the head.
    const out = Math.max(0, Math.hypot(from[0], from[2] - AXIS_Z) - f.wrap(a0, from[1])) * (1 - ease(at01(t, 0, 0.2)));
    way.push({ p: new THREE.Vector3(p[0] + Math.sin(a) * out, h, p[2] + Math.cos(a) * out), n: new THREE.Vector3() });
  }
  const [seen] = underHat(k, way, o.r);
  if (!seen) return null;
  const pts = simplify(seen, k.fine ? 0.0008 : 0.003).map(({ p }) => p.toArray() as V3);
  if (seen === way) for (const [d, down] of [[0.09, 0.01], [0.15, 0.03]] as const) pts.push([...f.at(behind - d, f.face.strap - down, o.r * 0.5)] as unknown as V3);
  k.add(sweep(pts, (t) => o.r * (t > 0.8 ? 1.25 : 1), o.sides ?? (k.fine ? 6 : 4), { up: [0, 1, 0], sy: o.sy ?? 0.6 }), o.surf);
  return seen;
}

// A small flat thing on the face: a frame whose x runs along it, y up it and z out
// of it, at `s`, `y`. `ahead` (0–1) turns it to look straight on.
const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
export function spot(f: Form, s: number, y: number, lift: number, ahead = 0): THREE.Matrix4 {
  const p = f.onFace(s, y, 0);
  const q = f.onFace(s, y, 1);
  Z.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
  Z.multiplyScalar(1 - ahead);
  Z.z -= ahead;
  Z.normalize();
  X.crossVectors(Z, Y.set(0, 1, 0)).normalize();
  Y.crossVectors(X, Z).negate();
  if (Y.y < 0) Y.negate();
  return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(p[0] + Z.x * lift, p[1] + Z.y * lift, p[2] + Z.z * lift);
}

// ── On the trunk ──
// Up the back beside the neck, over the shoulder and down the chest.
export function overShoulder(f: Form, x: number, yBack: number, yFront: number, lift = 0.0015): Way {
  const loop = f.trunk(0, x); // (z, y)
  const n = loop.length;
  // Walk the loop from the lowest point at the back over the top.
  let low = 0;
  loop.forEach(([, y], i) => void (y < loop[low][1] && (low = i)));
  const dense: [number, number][] = [];
  const turn = loop[(low + 1) % n][0] > loop[(low + n - 1) % n][0] ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = loop[(low + turn * i + n * 2) % n];
    const b = loop[(low + turn * (i + 1) + n * 2) % n];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.008));
    for (let j = 0; j < steps; j++) dense.push([a[0] + ((b[0] - a[0]) * j) / steps, a[1] + ((b[1] - a[1]) * j) / steps]);
  }
  const top = dense.reduce((m, q, i) => (q[1] > dense[m][1] ? i : m), 0);
  const w: Way = [];
  dense.forEach(([z, y], i) => {
    if (i < top ? y < yBack : y < yFront) return;
    w.push({ p: new THREE.Vector3(x, y, z), n: new THREE.Vector3() });
  });
  const c = new THREE.Vector3(x, 1.25, 0);
  const n0 = new THREE.Vector3();
  face(w, (p, t) => {
    n0.set(0, t.z, -t.y);
    return n0.dot(Z.subVectors(p, c)) < 0 ? n0.negate() : n0;
  });
  for (const q of w) q.p.addScaledVector(q.n, lift);
  return w;
}

// Round the ribs, from angle a0 (0 = back, ±π = front) at height y0 to a1 at y1.
export function roundTrunk(f: Form, a0: number, y0: number, a1: number, y1: number, lift = 0.0015): Way {
  const w: Way = [];
  const N = 28;
  for (let i = 0; i <= N; i++) {
    const a = a0 + ((a1 - a0) * i) / N;
    const y = y0 + (y1 - y0) * ease(i / N);
    const r = f.girth(a, y) + lift;
    w.push({ p: new THREE.Vector3(r * Math.sin(a), y, r * Math.cos(a)), n: new THREE.Vector3() });
  }
  const up = new THREE.Vector3(0, 1, 0);
  const n = new THREE.Vector3();
  return face(w, (p, t) => {
    n.crossVectors(up, t);
    return n.dot(p) < 0 ? n.negate() : n;
  });
}

// Two shoulder straps that run down the chest and back under the arms, to whatever
// is carried between them.
export function harness(k: Kit, o: { x?: number; top: number; foot: number; w: number; t?: number; surf: Surf; clip?: Surf }): void {
  const f = k.form;
  const x = o.x ?? 0.092;
  const t = o.t ?? 0.004;
  const tol = k.fine ? 0.002 : k.low ? 0.014 : 0.008;
  const yF = 1.36;
  const over = overShoulder(f, x, o.top, yF);
  const last = over[over.length - 1].p;
  const under = roundTrunk(f, Math.atan2(last.x, last.z), last.y, 0.35, o.foot);
  const way = [...over, ...under.slice(1)];
  const m = k.mark();
  k.add(ribbon(simplify(way, tol), o.w, t), o.surf);
  if (o.clip) k.add(ribbon(over.slice(-4, -1), o.w + 0.008, t + 0.0025), o.clip);
  k.mirrorFrom(m);
}

// A plate that lies on the back (its near side follows the metal) with a flat far
// side at depth `z`, for things to be bolted to.
export function backPlate(f: Form, x: number, y0: number, y1: number, z: number, taper = 0.85): THREE.BufferGeometry {
  const nx = 6;
  const ny = 4;
  const grid = (far: boolean): THREE.Vector3[][] =>
    Array.from({ length: ny + 1 }, (_, j) => {
      const y = y0 + ((y1 - y0) * j) / ny;
      return Array.from({ length: nx + 1 }, (_, i) => {
        const e = far ? 0.94 : 1;
        const px = x * (1 - (1 - taper) * (j / ny)) * (i / nx) * 2 * e - x * (1 - (1 - taper) * (j / ny)) * e;
        return new THREE.Vector3(px, far ? (y - (y0 + y1) / 2) * 0.96 + (y0 + y1) / 2 : y, far ? z : Math.min(z - 0.002, Math.max(f.back(px, y), f.back(px * 0.9, y)) - 0.001));
      });
    });
  const near = grid(false);
  const far = grid(true);
  const pos: number[] = [];
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
    for (const v of [a, b, c, a, c, d]) pos.push(v.x, v.y, v.z);
  };
  quad(far[0][0], far[0][nx], far[ny][nx], far[ny][0]);
  for (let i = 0; i < nx; i++) {
    quad(near[0][i], near[0][i + 1], far[0][i + 1], far[0][i]);
    quad(near[ny][i], near[ny][i + 1], far[ny][i + 1], far[ny][i]);
  }
  for (let j = 0; j < ny; j++) {
    quad(near[j][0], near[j + 1][0], far[j + 1][0], far[j][0]);
    quad(near[j][nx], near[j + 1][nx], far[j + 1][nx], far[j][nx]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

// Lays something long against the back: its axis starts at (x, y) and runs up, turned
// by `turn` towards the robot's left. `pts` are places on it (x across, y along) with
// how far its near side is from the axis there. It touches, and leans the way that
// leaves the least air behind it — its upper end in to the shoulder, never further
// out than `out`.
export function lean(f: Form, x: number, y: number, turn: number, pts: readonly (readonly [number, number, number])[], s = 1, out = 0): THREE.Matrix4 {
  const [sn, cs] = [Math.sin(turn), Math.cos(turn)];
  const on: [number, number][] = [];
  for (const [lx, ly, under] of pts) {
    const wy = y + s * (ly * cs - lx * sn);
    if (wy < 0.93 || wy > 1.47) continue;
    const z = f.back(x + s * (lx * cs + ly * sn), wy);
    if (z > -0.9) on.push([ly * s, z + under * s]);
  }
  let best = [Infinity, 0, 0];
  for (let m = -0.08; m <= out + 1e-6; m += 0.01) {
    let c = -Infinity;
    for (const [t, h] of on) c = Math.max(c, h - m * t);
    let air = 0;
    for (const [t, h] of on) air += Math.min(0.05, m * t + c - h);
    if (air < best[0]) best = [air, m, c];
  }
  Y.set(sn, cs, best[1]).normalize();
  X.set(cs, -sn, 0);
  return new THREE.Matrix4().makeBasis(X, Y, Z.crossVectors(X, Y)).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, best[2] - 0.0015);
}

// One strap for what is slung across the back: from its upper end (`to[0]`) over the
// shoulder on side `x`, down across the chest, round under the other arm and up to
// its lower end (`to[1]`).
export function sling(k: Kit, o: { x: number; to: readonly [THREE.Vector3, THREE.Vector3]; w: number; t?: number; surf: Surf; clip?: Surf }): void {
  const f = k.form;
  const s = Math.sign(o.x);
  const [up, low] = o.to;
  const over = overShoulder(f, o.x, up.y + 0.012, 1.452);
  const last = over[over.length - 1].p;
  const a0 = Math.atan2(last.x, last.z);
  const a1 = s * (PI * 2 - Math.atan2(Math.abs(low.x), f.back(low.x, low.y)));
  const pts: Way = [];
  const N = 34;
  for (let i = 1; i <= N; i++) {
    const u = i / N;
    const a = a0 + (a1 - a0) * u;
    const y = last.y + (low.y - last.y) * Math.sin(Math.min(1, u / 0.86) * PI * 0.5) ** 1.1;
    const r = Math.max(f.girth(a, y), f.girth(a, y - 0.012), f.girth(a, y + 0.012)) + 0.0015;
    pts.push({ p: new THREE.Vector3(r * Math.sin(a), y, r * Math.cos(a)), n: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)) });
  }
  const end = (p: THREE.Vector3) => ({ p, n: new THREE.Vector3(0, 0, 1) });
  const t = o.t ?? 0.004;
  k.add(ribbon(simplify([end(up), ...over, ...pts, end(low)], k.fine ? 0.002 : k.low ? 0.014 : 0.008), o.w, t), o.surf);
  if (o.clip) k.add(ribbon(pts.slice(2, 5), o.w + 0.008, t + 0.0025), o.clip);
}

// How far the back reaches behind something this wide, between two heights.
export function behind(f: Form, x: number, y0: number, y1: number): number {
  let z = 0;
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 5; j++) z = Math.max(z, f.back((x * i) / 4, y0 + ((y1 - y0) * j) / 5));
  return z;
}
