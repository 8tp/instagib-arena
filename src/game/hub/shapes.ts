// Free shapes in the light of the map: everything in the Plaza that is no box. The bake only
// knows boxes, so a corner of a shape takes the light of the box face it lies nearest to: a car
// is drawn as a car and lit like the three boxes one bumps into. All of it is one mesh.
import * as THREE from 'three';
import type { MapBox } from '../maps/kit';
import type { AABB } from '../types';
import { faceUv, type LmFace, type Lightmap, type V3 } from '../world/lightmap';

// What the map hands over (map.ts): its baked light, its boxes, and a paint that shows that light.
export type Lit = { lm: Lightmap; boxes: readonly MapBox[]; paint: () => THREE.Material };
export type P3 = readonly [x: number, y: number, z: number];
export type Tint = number | readonly number[]; // one color, or one for each corner

const colors = new Map<number, THREE.Color>();
export const linear = (hex: number): THREE.Color => {
  let c = colors.get(hex);
  if (!c) colors.set(hex, (c = new THREE.Color(hex)));
  return c;
};

const turn = (by: boolean | number): readonly [cos: number, sin: number] => (typeof by === 'number' ? [Math.cos(by), Math.sin(by)] : [by ? -1 : 1, 0]);

// Which way a flat piece looks: away from `f`. `turn`: its corners go round the other way.
export function normal(p: readonly V3[], f: V3): { nx: number; ny: number; nz: number; turn: boolean } | null {
  let [nx, ny, nz] = [0, 0, 0];
  for (let i = 0; i < p.length; i++) { // Newell: also right when two corners fall together
    const a = p[i], b = p[(i + 1) % p.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return null;
  const turn = nx * (p[0][0] - f[0]) + ny * (p[0][1] - f[1]) + nz * (p[0][2] - f[2]) < 0;
  const k = turn ? -1 / l : 1 / l;
  return { nx: nx * k, ny: ny * k, nz: nz * k, turn };
}

// Shapes out of flat pieces, whoever draws them: in the light of the map (Shapes), or in the
// paint of a robot (car-bodies.ts).
export abstract class Solid {
  private x = 0;
  private y = 0;
  private z = 0;
  private c = 1; // how it is turned
  private s = 0;

  // A flat piece with its corners in a row. It looks away from `from`.
  abstract flat(pts: readonly P3[], tint: Tint, from: P3): this;
  // Where its middle is, and whether it is turned round (or how far: its front, +z, looks to
  // `yaw` + PI). Everything after this counts from there.
  at(x = 0, y = 0, z = 0, turned: boolean | number = false): this {
    [this.x, this.y, this.z, this.c, this.s] = [x, y, z, ...turn(turned)];
    return this;
  }
  protected put(p: P3): V3 {
    return [this.x + this.c * p[0] + this.s * p[2], this.y + p[1], this.z - this.s * p[0] + this.c * p[2]];
  }
  // A closed skin through rings with the same number of corners, each a slice further on.
  // `tint`: one color, or one for each strip between two corners of a ring.
  loft(rings: readonly (readonly P3[])[], tint: number | ((strip: number, ring: number) => number), o: { ends?: boolean; from?: P3 } = {}): this {
    const n = rings[0].length;
    const all = rings.flat();
    const mid = o.from ?? (all.reduce<number[]>((a, p) => [a[0] + p[0] / all.length, a[1] + p[1] / all.length, a[2] + p[2] / all.length], [0, 0, 0]) as unknown as P3);
    const color = (s: number, r: number) => (typeof tint === 'number' ? tint : tint(s, r));
    for (let r = 0; r + 1 < rings.length; r++) {
      const [a, b] = [rings[r], rings[r + 1]];
      for (let i = 0; i < n; i++) this.flat([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]], color(i, r), mid);
    }
    if (o.ends ?? true) for (const r of [0, rings.length - 1]) this.flat(rings[r], color(-1, r), mid);
    return this;
  }
  block(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tint: number): this {
    const end = (z: number): P3[] => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
    return this.loft([end(z0), end(z1)], tint);
  }
  // Four walls in two colors by turns, `n` strips each, from one ring of four corners up to another.
  stripes(lo: readonly P3[], hi: readonly P3[], n: number, tints: readonly [number, number], from: P3): this {
    for (let q = 0; q < 4; q++) for (let i = 0; i < n; i++) {
      const on = (r: readonly P3[], t: number): P3 => [0, 1, 2].map((k) => r[q][k] + (r[(q + 1) % 4][k] - r[q][k]) * t) as unknown as P3;
      this.flat([on(lo, i / n), on(lo, (i + 1) / n), on(hi, (i + 1) / n), on(hi, i / n)], tints[(i + q * n) % 2], from);
    }
    return this;
  }
  // Round, along x, y or z. `r1`: its other end, if it is another size.
  round(axis: 'x' | 'y' | 'z', c: P3, r: number, half: number, sides: number, tint: number, r1 = r, ends = true): this {
    const ring = (at: number, q: number): P3[] => Array.from({ length: sides }, (_, i) => {
      const a = ((i + 0.5) / sides) * Math.PI * 2;
      const [u, v] = [Math.cos(a) * q, Math.sin(a) * q];
      return axis === 'x' ? [c[0] + at, c[1] + u, c[2] + v] : axis === 'y' ? [c[0] + u, c[1] + at, c[2] + v] : [c[0] + u, c[1] + v, c[2] + at];
    });
    return this.loft([ring(-half, r), ring(half, r1)], tint, { ends });
  }
  // A square rod from a to b.
  rod(a: P3, b: P3, w: number, tint: number): this {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const side = Math.hypot(d[0], d[2]) < 1e-6 ? [1, 0] : [-d[2] / Math.hypot(d[0], d[2]), d[0] / Math.hypot(d[0], d[2])];
    const l = Math.hypot(d[0], d[1], d[2]);
    const up = [(-d[1] / l) * side[1], (d[0] * side[1] - d[2] * side[0]) / l, (d[1] / l) * side[0]]; // across both
    const ring = (p: P3): P3[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [p[0] + (w / 2) * (u * side[0] + v * up[0]), p[1] + (w / 2) * v * up[1], p[2] + (w / 2) * (u * side[1] + v * up[2])]);
    return this.loft([ring(a), ring(b)], tint);
  }
}

type Store = { pos: number[]; nrm: number[]; col: number[]; uv: number[] };
const store = (): Store => ({ pos: [], nrm: [], col: [], uv: [] });
type Casts = 'yes' | 'no' | 'only';
export class Shapes extends Solid {
  private readonly in: Record<Casts, Store> = { yes: store(), no: store(), only: store() };
  private to = this.in.yes;
  private readonly index: Map<AABB, number>;
  private readonly floor: LmFace[];
  private faces: readonly LmFace[] = [];
  private there: V3 | null = null;

  constructor(private readonly lit: Lit) {
    super();
    this.index = new Map(lit.boxes.map((b, i) => [b, i]));
    this.floor = this.facesOf([lit.boxes[0]]);
  }
  // Whether what follows casts a shadow: small parts needn't, and `only` is a shadow and nothing
  // else. The sun's pass is half of what a picture of the market costs.
  casts(as: Casts): this {
    this.to = this.in[as];
    return this;
  }
  private facesOf(boxes: readonly AABB[]): LmFace[] {
    return boxes.flatMap((b) => this.lit.lm.byBox.get(this.index.get(b) ?? -1) ?? []);
  }
  // Whose light: these boxes', or the floor's.
  on(boxes?: readonly AABB[] | null): this {
    const own = boxes ? this.facesOf(boxes) : [];
    this.faces = own.length ? own : this.floor;
    this.there = null;
    return this;
  }
  // Lit like this place on the ground, wherever it stands: for what is beyond the fence, where nothing is baked.
  as(x: number, z: number): this {
    this.on(null);
    this.there = [x, 0, z];
    return this;
  }
  // A flat piece with its corners in a row. It looks away from `from`.
  flat(pts: readonly P3[], tint: Tint, from: P3): this {
    const p = pts.map((q) => this.put(q));
    const n = normal(p, this.put(from));
    if (!n) return this;
    const { nx, ny, nz, turn } = n;
    const face = this.light(p.reduce<V3>((m, q) => [m[0] + q[0] / p.length, m[1] + q[1] / p.length, m[2] + q[2] / p.length], [0, 0, 0]), nx, ny, nz);
    const uv = p.map((q) => faceUv(this.lit.lm, face, this.there ?? q));
    for (let i = 1; i < p.length - 1; i++) {
      for (const j of turn ? [0, i + 1, i] : [0, i, i + 1]) {
        const c = linear(typeof tint === 'number' ? tint : tint[j]);
        this.to.pos.push(...p[j]);
        this.to.nrm.push(nx, ny, nz);
        this.to.col.push(c.r, c.g, c.b);
        this.to.uv.push(...uv[j]);
      }
    }
    return this;
  }
  // One face for a whole piece: between the corners of two there is somebody else's light.
  private light(p: V3, nx: number, ny: number, nz: number): LmFace {
    let best = this.faces[0];
    let most = -Infinity;
    for (const f of this.faces) {
      const toward = (f.axis === 0 ? nx : f.axis === 1 ? ny : nz) * f.sign;
      const du = Math.max(f.u0 - p[f.ua], 0, p[f.ua] - f.u1);
      const dv = Math.max(f.v0 - p[f.va], 0, p[f.va] - f.v1);
      const score = toward - 0.3 * (du + dv + Math.abs(p[f.axis] - f.plane));
      if (score > most) [most, best] = [score, f];
    }
    return best;
  }

  get triangles(): number {
    return (this.in.yes.pos.length + this.in.no.pos.length) / 9;
  }
  mesh(shadow: boolean): THREE.Mesh {
    const g = new THREE.BufferGeometry(), { no, yes, only } = this.in;
    const all = (k: keyof Store, n: number) => new THREE.Float32BufferAttribute([no, yes, only].flatMap((s) => s[k]), n);
    g.setAttribute('position', all('pos', 3));
    g.setAttribute('normal', all('nrm', 3));
    g.setAttribute('color', all('col', 3));
    g.setAttribute('uv1', all('uv', 2));
    const [quiet, seen, end] = [no.pos.length / 3, (no.pos.length + yes.pos.length) / 3, (no.pos.length + yes.pos.length + only.pos.length) / 3];
    g.setDrawRange(0, seen);
    const m = new THREE.Mesh(g, this.lit.paint());
    m.name = 'plaza:shapes';
    m.userData.map = true; // shots leave their paint on it
    m.userData.surface = 'cover';
    m.castShadow = shadow;
    m.receiveShadow = true;
    // Rounded edges in a sun this low: their dark side would speckle the lit one.
    if (shadow) m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 8 });
    m.onBeforeShadow = () => g.setDrawRange(quiet, end - quiet);
    m.onAfterShadow = () => g.setDrawRange(0, seen);
    return m;
  }
}

// Whatever glows: lamps, tubes, lit glass. Brighter than white where the bloom should take it.
export class Glows {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  private x = 0;
  private y = 0;
  private z = 0;
  private c = 1;
  private s = 0;

  at(x = 0, y = 0, z = 0, turned: boolean | number = false): this { // as Shapes.at
    [this.x, this.y, this.z, this.c, this.s] = [x, y, z, ...turn(turned)];
    return this;
  }
  flat(pts: readonly P3[], hex: Tint, level: number): this {
    for (let i = 1; i < pts.length - 1; i++) for (const j of [0, i, i + 1]) {
      const p = pts[j];
      const c = linear(typeof hex === 'number' ? hex : hex[j]);
      this.pos.push(this.x + this.c * p[0] + this.s * p[2], this.y + p[1], this.z - this.s * p[0] + this.c * p[2]);
      this.col.push(c.r * level, c.g * level, c.b * level);
    }
    return this;
  }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: number, level: number): this {
    const v = (i: number): P3 => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
    for (const q of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) this.flat(q.map(v), hex, level);
    return this;
  }
  // A small lamp, round enough at this size.
  bulb(c: P3, r: number, hex: number, level: number): this {
    const [top, low]: P3[] = [[c[0], c[1] + r, c[2]], [c[0], c[1] - r * 1.25, c[2]]];
    const n = r > 0.09 ? 8 : 5;
    const ring = (y: number, w: number): P3[] => Array.from({ length: n }, (_, i) => [c[0] + Math.cos((i * Math.PI * 2) / n) * w * r, c[1] + y * r, c[2] + Math.sin((i * Math.PI * 2) / n) * w * r]);
    const [a, b] = [ring(0.5, 0.86), ring(-0.5, 0.86)];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.flat([top, a[j], a[i]], hex, level).flat([a[i], a[j], b[j], b[i]], hex, level).flat([low, b[i], b[j]], hex, level);
    }
    return this;
  }
  // A round lamp on a wall, looking along z (`k`: which way) or x.
  disc(axis: 'x' | 'z', c: P3, r: number, hex: number, level: number, sides = 8): this {
    return this.flat(Array.from({ length: sides }, (_, i): P3 => {
      const a = ((i + 0.5) / sides) * Math.PI * 2;
      const [u, v] = [Math.cos(a) * r, Math.sin(a) * r];
      return axis === 'x' ? [c[0], c[1] + v, c[2] + u] : [c[0] + u, c[1] + v, c[2]];
    }), hex, level);
  }
  // A bent tube of light on a wall that looks along +z: `path` in its order, `r` thick, the middle brightest.
  tube(path: readonly P3[], r: number, hex: number, level: number): this {
    const n = path.length;
    const side = path.map((p, i): [number, number] => {
      const [a, b] = [path[Math.max(0, i - 1)], path[Math.min(n - 1, i + 1)]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    });
    const at = (i: number, u: number, out: number): P3 => [path[i][0] + side[i][0] * u * r, path[i][1] + side[i][1] * u * r, path[i][2] + out * r];
    for (let i = 0; i + 1 < n; i++) for (const [u, o, v, q, k] of [[-1, 0, -0.4, 0.8, 0.75], [-0.4, 0.8, 0.4, 0.8, 1.25], [0.4, 0.8, 1, 0, 0.75]]) this.flat([at(i, u, o), at(i + 1, u, o), at(i + 1, v, q), at(i, v, q)], hex, level * k);
    return this;
  }
  get triangles(): number {
    return this.pos.length / 9;
  }
  // `bloom`: something takes what is brighter than white and lets it shine. Without it the color would only burn out.
  mesh(bloom: boolean): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, color: new THREE.Color().setScalar(bloom ? 1 : 0.42) }));
    m.name = 'plaza:glows';
    return m;
  }
}
