import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Part, Surface } from '../body';
import { B } from '../rig';

// Building blocks for the robots in robots/index.ts. Rounder than the
// stock body's hulls: superellipse lofts with smooth normals, so a form reads
// as one moulded shape and not as a set of panels.

export type V3 = readonly [number, number, number];

const s = (color: number, tint: number, rough: number, metal: number, emit = 0, edges = false): Surface => ({ color, tint, rough, metal, emit, edges });
// Brightness is part of the size rule (tests/robots.test.ts): neutral parts stay
// dark enough that the player's colour does the work, as on Classic.
export const R = {
  paint: s(0xe2e2e2, 1, 0.36, 0.26, 0, true), // the player's colour
  paintDark: s(0x565656, 1, 0.42, 0.3, 0, true), // the same, deeper
  steel: s(0x5f6976, 0, 0.36, 0.55, 0, true), // bare metal, and the worn edge of every plate
  iron: s(0x272d36, 0, 0.42, 0.5, 0, true), // chassis
  hose: s(0x434b56, 0, 0.42, 0.4), // flexible steel conduit
  rubber: s(0x15181d, 0, 0.72, 0.04), // joints, soles
  bone: s(0xa39e92, 0, 0.5, 0.02), // moulded light parts: small ones only
  glove: s(0x7d8690, 0, 0.6, 0.08), // hands: a step lighter than the gun they hold
  glass: s(0x07090d, 0, 0.12, 0.1), // face screens
  toast: s(0x9c6630, 0, 0.9, 0),
  crust: s(0x5c3417, 0, 0.9, 0),
  light: s(0x0c0c0c, 0, 0.3, 0, 0.7), // player-colour lamp
  eye: s(0x0c0c0c, 0, 0.15, 0, 1), // hot core → coloured rim (needs aEye)
} satisfies Record<string, Surface>;

// ── Shapes ───────────────────────────────────────────────────────────────────

// [y, half width, half depth, squareness, cx, cz]. Squareness 2 = ellipse,
// 4 = squircle, 8 = nearly a box.
export type Ring = readonly [y: number, hx: number, hz: number, e?: number, cx?: number, cz?: number];

function onRing(r: Ring, a: number, off = 0): [number, number, number] {
  const p = 2 / (r[3] ?? 2);
  const c = Math.cos(a);
  const si = Math.sin(a);
  const f = (v: number) => Math.sign(v) * Math.abs(v) ** p;
  return [(r[4] ?? 0) + (r[1] + off) * f(si), r[0], (r[5] ?? 0) + (r[2] + off) * f(c)];
}

function finish(pos: number[], idx: number[], crease: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = mergeVertices(g, 1e-5);
  g.dispose();
  const out = toCreasedNormals(m, crease);
  m.dispose();
  return out;
}

// A closed solid through rings listed bottom → top.
export function loft(rings: readonly Ring[], seg = 14, crease = 0.7): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (const r of rings) for (let i = 0; i < seg; i++) pos.push(...onRing(r, ((i + 0.5) / seg) * Math.PI * 2));
  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * seg + i;
      const b = j * seg + ((i + 1) % seg);
      idx.push(a, b, b + seg, a, b + seg, a + seg);
    }
  }
  const cap = (j: number, up: boolean) => {
    const r = rings[j];
    const c = pos.length / 3;
    pos.push(r[4] ?? 0, r[0], r[5] ?? 0);
    for (let i = 0; i < seg; i++) {
      const a = j * seg + i;
      const b = j * seg + ((i + 1) % seg);
      if (up) idx.push(c, a, b);
      else idx.push(c, b, a);
    }
  };
  cap(0, false);
  cap(rings.length - 1, true);
  return finish(pos, idx, crease);
}

// The surface through `rings` at height y and angle a, pushed out by `off`.
function surfaceAt(rings: readonly Ring[], y: number, a: number, off: number): [number, number, number] {
  let j = 0;
  while (j < rings.length - 2 && rings[j + 1][0] < y) j++;
  const p = rings[j];
  const q = rings[j + 1];
  const t = Math.min(1, Math.max(0, (y - p[0]) / (q[0] - p[0])));
  const mix = (i: number, d: number) => (p[i] ?? d) + ((q[i] ?? d) - (p[i] ?? d)) * t;
  return onRing([y, mix(1, 0), mix(2, 0), mix(3, 2), mix(4, 0), mix(5, 0)], a, off);
}

// The z of that surface at (x, y), seen from the front: where a face part sits.
export function frontOf(rings: readonly Ring[], x: number, y: number): number {
  let j = 0;
  while (j < rings.length - 2 && rings[j + 1][0] < y) j++;
  const p = rings[j];
  const q = rings[j + 1];
  const t = Math.min(1, Math.max(0, (y - p[0]) / (q[0] - p[0])));
  const mix = (i: number, d: number) => (p[i] ?? d) + ((q[i] ?? d) - (p[i] ?? d)) * t;
  const e = mix(3, 2);
  return mix(5, 0) - mix(2, 0) * Math.max(0, 1 - Math.min(1, Math.abs(x) / mix(1, 0)) ** e) ** (1 / e);
}

// An armour plate lying on that surface between angles a0 and a1 (0 = back,
// π/2 = right side, π = front) and heights lo and hi (numbers, or functions of
// t = 0…1 across the plate, for cut corners). Returns the painted face and the
// bare-metal bevel round it: worn edges, and a shadow gap to the next plate.
type Edge = number | ((t: number) => number);
export function panel(rings: readonly Ring[], a0: number, a1: number, lo: Edge, hi: Edge, o: { off?: number; bevel?: number; seg?: number; rows?: number } = {}): [face: THREE.BufferGeometry, rim: THREE.BufferGeometry] {
  const off = o.off ?? 0.014;
  const bev = o.bevel ?? 0.007;
  const seg = o.seg ?? 6;
  const rows = o.rows ?? 3;
  const at = (e: Edge, t: number) => (typeof e === 'number' ? e : e(t));
  const r = (rings[0][1] + rings[rings.length - 1][1]) / 2 + 0.02;
  const P = (i: number, j: number, push: number, out: number) => {
    const t = i / seg;
    const y0 = at(lo, t);
    const y1 = at(hi, t);
    const a = a0 + (a1 - a0) * t + (i === 0 ? -out / r : i === seg ? out / r : 0);
    const y = y0 + ((y1 - y0) * j) / rows + (j === 0 ? -out : j === rows ? out : 0);
    return surfaceAt(rings, y, a, push);
  };
  const face: number[] = [];
  const quad = (to: number[], A: number[], Bq: number[], C: number[], D: number[]) => to.push(...A, ...Bq, ...C, ...A, ...C, ...D);
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) quad(face, P(i, j, off, 0), P(i + 1, j, off, 0), P(i + 1, j + 1, off, 0), P(i, j + 1, off, 0));
  // Walk the border once, counter-clockwise from outside.
  const loop: [number, number][] = [];
  for (let i = 0; i < seg; i++) loop.push([i, 0]);
  for (let j = 0; j < rows; j++) loop.push([seg, j]);
  for (let i = seg; i > 0; i--) loop.push([i, rows]);
  for (let j = rows; j > 0; j--) loop.push([0, j]);
  const rim: number[] = [];
  for (let n = 0; n < loop.length; n++) {
    const [i, j] = loop[n];
    const [k, l] = loop[(n + 1) % loop.length];
    quad(rim, P(i, j, 0, bev), P(k, l, 0, bev), P(k, l, off, 0), P(i, j, off, 0));
  }
  const geo = (v: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    return toCreased(g);
  };
  return [geo(face), geo(rim)];
}

// A strip of the same surface, pushed out by `off`, from angle a0 to a1
// (0 = back, π = front). `y` bends the strip: it returns the height at (t, v).
export function wrap(rings: readonly Ring[], a0: number, a1: number, off: number, seg = 12, y?: (a: number, v: number) => number, eye = false): THREE.BufferGeometry {
  const at = (yy: number, a: number) => surfaceAt(rings, yy, a, off);
  const pos: number[] = [];
  const ev: number[] = [];
  const y0 = rings[0][0];
  const y1 = rings[rings.length - 1][0];
  // One row per ring, so the strip bends where the surface under it does.
  const rows = y ? [0, 0.5, 1] : rings.map((r) => (r[0] - y0) / (y1 - y0));
  for (const v of rows) {
    for (let i = 0; i <= seg; i++) {
      const a = a0 + ((a1 - a0) * i) / seg;
      pos.push(...at(y ? y(a, v) : y0 + (y1 - y0) * v, a));
      ev.push(Math.abs(v * 2 - 1));
    }
  }
  const idx: number[] = [];
  const n = seg + 1;
  for (let j = 0; j < rows.length - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * n + i;
      idx.push(a, a + 1, a + n + 1, a, a + n + 1, a + n);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (eye) g.setAttribute('aEye', new THREE.Float32BufferAttribute(ev, 1));
  g.setIndex(idx);
  const f = g.toNonIndexed();
  g.dispose();
  f.computeVertexNormals();
  return f;
}

// The same solid lying along Z: rings run back → front.
export function pod(rings: readonly Ring[], x: number, y: number, z: number, seg = 14, pitch = 0, yaw = 0, crease = 0.7): THREE.BufferGeometry {
  const g = loft(rings, seg, crease);
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.PI / 2 + pitch, yaw, 0, 'YXZ')));
  g.translate(x, y, z);
  return g;
}

// Box with a chamfer all round.
export function pill(x: number, y: number, z: number, w: number, h: number, d: number, r: number, seg = 12, e = 5): THREE.BufferGeometry {
  const hx = w / 2;
  const hy = h / 2;
  const hz = d / 2;
  const c = Math.min(r, hy);
  return loft(
    [
      [y - hy, hx - c, hz - c, e, x, z],
      [y - hy + c, hx, hz, e, x, z],
      [y + hy - c, hx, hz, e, x, z],
      [y + hy, hx - c, hz - c, e, x, z],
    ],
    seg,
    0.6,
  );
}

export function ball(x: number, y: number, z: number, r: number, sx = 1, sy = 1, sz = 1, seg = 12): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.66));
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

// A ribbed hose hanging along Y. `cap`: its lower end is closed by a dome that deep,
// for a joint that can bend all the way (no open end sticks out).
export function hose(x: number, z: number, y0: number, y1: number, r: number, ribs: number, depth = 0.16, seg = 9, cap = 0): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const end = r * (1 - depth);
  if (cap) pts.push(new THREE.Vector2(0.001, y0 - cap), new THREE.Vector2(end * 0.72, y0 - cap * 0.55));
  for (let i = 0; i <= ribs * 2; i++) pts.push(new THREE.Vector2(i % 2 ? r : end, y0 + ((y1 - y0) * i) / (ribs * 2)));
  const g = new THREE.LatheGeometry(pts, seg);
  g.translate(x, 0, z);
  return g;
}

// A disc or drum whose axis is X (ears, knobs) or Z (dials, turbines).
export function drum(axis: 'x' | 'z', x: number, y: number, z: number, r0: number, r1: number, len: number, seg = 14, open = false): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, open);
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  else g.rotateX(-Math.PI / 2); // r1 end faces −Z (the front)
  g.translate(x, y, z);
  return toCreased(g);
}
function toCreased(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const f = toCreasedNormals(g, 0.7);
  if (f !== g) g.dispose();
  return f;
}

// Side profile (z, y) extruded across x: fins, blades, toast from the side.
export function slab(shape: readonly (readonly [number, number])[], x: number, thick: number, bevel = 0.006): THREE.BufferGeometry {
  const sh = new THREE.Shape(shape.map(([z, y]) => new THREE.Vector2(-z, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.001, thick - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -(thick - bevel * 2) / 2);
  g.rotateY(Math.PI / 2);
  g.translate(x, 0, 0);
  return toCreased(g);
}

export function move(g: THREE.BufferGeometry, rx: number, ry: number, rz: number, p: V3 = [0, 0, 0]): THREE.BufferGeometry {
  g.translate(-p[0], -p[1], -p[2]);
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  g.translate(p[0], p[1], p[2]);
  return g;
}

// A lit eye on the face: a superellipse, white-hot in the middle, the player's
// colour at the rim. `lid(x)` cuts the top edge (x = −1 inner … 1 outer), which
// is where the expression comes from. zAt gives the face surface's z.
export function eye(cx: number, cy: number, w: number, h: number, e: number, zAt: (x: number, y: number) => number, lid?: (x: number) => number, seg = 18): THREE.BufferGeometry {
  const p = 2 / e;
  const f = (v: number) => Math.sign(v) * Math.abs(v) ** p;
  const levels = [0, 0.55, 0.8, 1];
  const vals = [0, 0.22, 0.62, 1];
  const pos: number[] = [];
  const ev: number[] = [];
  const side = Math.sign(cx) || 1;
  const pt = (a: number, k: number) => {
    const u = f(Math.cos(a)) * k;
    let v = f(Math.sin(a)) * k;
    if (lid) {
      const top = lid(u * side);
      const mid = (top - 1) / 2; // recentre, so the hot core stays inside the cut eye
      v = mid + v * ((top + 1) / 2);
    }
    const x = cx + (u * w) / 2;
    const y = cy + (v * h) / 2;
    return [x, y, zAt(x, y) - 0.004 * (1 - k * k)];
  };
  for (let l = 0; l < levels.length - 1; l++) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2;
      const a1 = ((i + 1) / seg) * Math.PI * 2;
      const A = pt(a0, levels[l]);
      const Bp = pt(a1, levels[l]);
      const C = pt(a1, levels[l + 1]);
      const D = pt(a0, levels[l + 1]);
      // Seen from −Z, so counter-clockwise runs the other way round.
      pos.push(...A, ...C, ...D);
      ev.push(vals[l], vals[l + 1], vals[l + 1]);
      if (l > 0) {
        pos.push(...A, ...Bp, ...C);
        ev.push(vals[l], vals[l], vals[l + 1]);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aEye', new THREE.Float32BufferAttribute(ev, 1));
  g.computeVertexNormals();
  return g;
}

// ── Assembly ─────────────────────────────────────────────────────────────────

const FLIP = new THREE.Matrix4().makeScale(-1, 1, 1);
export function mirror(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const m = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(FLIP);
  for (const name of Object.keys(m.attributes)) {
    const at = m.getAttribute(name) as THREE.BufferAttribute;
    const n = at.itemSize;
    const a = at.array as Float32Array;
    for (let i = 0; i < at.count; i += 3) {
      for (let k = 0; k < n; k++) {
        const o = (i + 1) * n + k;
        const t = a[o];
        a[o] = a[o + n];
        a[o + n] = t;
      }
    }
  }
  return m;
}

const LEFT: Record<number, number> = {
  [B.clavicleR]: B.clavicleL,
  [B.upperArmR]: B.upperArmL,
  [B.foreArmR]: B.foreArmL,
  [B.handR]: B.handL,
  [B.thighR]: B.thighL,
  [B.shinR]: B.shinL,
  [B.footR]: B.footL,
};

export class Build {
  readonly parts: Part[] = [];
  add(bone: number, geo: THREE.BufferGeometry, surface: Surface): this {
    this.parts.push({ bone, geo, s: surface });
    return this;
  }
  // A painted plate with its bare edge.
  plate(bone: number, p: [THREE.BufferGeometry, THREE.BufferGeometry], surface: Surface = R.paint, edge: Surface = R.steel): this {
    return this.add(bone, p[0], surface).add(bone, p[1], edge);
  }
  plateLR(bone: number, p: [THREE.BufferGeometry, THREE.BufferGeometry], surface: Surface = R.paint, edge: Surface = R.steel): this {
    return this.lr(bone, p[0], surface).lr(bone, p[1], edge);
  }
  // Authored on the right, copied to the left (limb bones switch sides).
  lr(bone: number, geo: THREE.BufferGeometry, surface: Surface): this {
    this.add(bone, geo, surface);
    return this.add(LEFT[bone] ?? bone, mirror(geo), surface);
  }
}

// Scale the finished parts of some bones about a point (right side; the left side
// mirrors it): how a design is brought to the common size.
export function resize(parts: Part[], by: Partial<Record<number, { s: number | V3; at: V3; up?: number }>>): Part[] {
  for (const p of parts) {
    const right = Object.keys(LEFT).map(Number).find((r) => LEFT[r] === p.bone);
    const r = by[right ?? p.bone];
    if (!r) continue;
    const v = typeof r.s === 'number' ? ([r.s, r.s, r.s] as const) : r.s;
    const x = right === undefined ? r.at[0] : -r.at[0];
    p.geo.applyMatrix4(new THREE.Matrix4().makeTranslation(x, r.at[1] + (r.up ?? 0), r.at[2]).scale(new THREE.Vector3(v[0], v[1], v[2])).multiply(new THREE.Matrix4().makeTranslation(-x, -r.at[1], -r.at[2])));
  }
  return parts;
}

export type RobotDef = {
  // Yields between shapes, so a robot can be built over several frames (body.ts
  // prepareBody).
  parts(): Generator<void, Part[]>;
};
